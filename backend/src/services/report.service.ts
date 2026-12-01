import { ObjectId, GridFSBucket, MongoRuntimeError, type DeleteResult, type UpdateResult } from 'mongodb';
import { logger } from '../logging.js';
import * as dbConnection from '../database/DbConnector.js';
import { Readable } from 'node:stream';
import { text as streamToText } from 'node:stream/consumers';
import fs from 'node:fs';
import pfs from 'node:fs/promises';
import path from 'node:path';
import { generate as generateHtml, type CucumberHtmlReporterOptions } from 'tolkira/compat/cucumber-html-reporter'; // Import the reporter
import { type ReportContainer } from '@seed-test/shared/models/ReportContainer.js';
import * as storyService from './story.service.js';
import { type Story } from '@seed-test/shared/models/Story.js';
import { type Scenario } from '@seed-test/shared/models/Scenario.js';
import {
	type GenericReport, StoryReport, ScenarioReport, GroupReport, PassedCount, StepStatus, ExecutionMode, type ScenarioStatus
} from '../models/models.js';
import { oid } from '../types/mongo.types.js';
import { AppError } from '../helpers/AppError.js';
import {
	type BigReportPayload, type CucumberElement, type CucumberFeatureReport, type FullReport, type GroupExecutionParams, type ReportDoc, type ReportExecutionResult
} from '../types/report.types.js';
import { COLLECTIONS } from '../database/collections.js';

const reportPathBase = path.join(process.cwd(), 'features'); // Base path for reports

// --- Report CRUD Functions ---

/**
 * Fetches all report metadata for a specific story, excluding the large JSON report data.
 * @param storyId The ObjectId of the story.
 * @returns A promise that resolves to an array of report metadata objects.
 */
export async function getTestReports(storyId: string): Promise<ReportDoc[]> {
	const db = dbConnection.getConnection();
	const oid = new ObjectId(storyId);
	// StoryReports use 'featureId', ScenarioReports use 'storyId' — query both
	return db.collection<ReportDoc>(COLLECTIONS.ReportData)
		.find({ $or: [{ storyId: oid }, { featureId: oid as unknown as string }] }, { projection: { jsonReport: 0, reportOptions: 0, json: 0 } })
		.toArray();
}

/**
 * Fetches all group report metadata that include a specific story.
 * @param storyId The ObjectId of the story.
 * @returns A promise that resolves to an array of group report metadata objects.
 */
async function getGroupTestReports(storyId: string): Promise<ReportDoc[]> {
	const db = dbConnection.getConnection();
	const query = { storyStatuses: { $elemMatch: { storyId: new ObjectId(storyId) as unknown as string } } };
	return db.collection<ReportDoc>(COLLECTIONS.ReportData)
		.find(query, { projection: { jsonReport: 0, reportOptions: 0, json: 0 } })
		.toArray();
}

/**
 * Retrieves a full report, including the JSON data from either a collection or GridFS.
 * @param reportId The ObjectId of the report metadata document.
 * @returns The full report object with jsonReport data.
 */
export async function getReportById(reportId: string): Promise<FullReport> {
	const db = dbConnection.getConnection();
	const reportData = await db.collection<ReportDoc>(COLLECTIONS.ReportData).findOne({ _id: new ObjectId(reportId) });
	if (!reportData)
		throw AppError.notFound('Report data not found');

	return getReportFromDB(reportData);
}

/**
 * Retrieves a full report by its unique report name.
 * @param reportName The name of the report.
 * @returns The full report object with jsonReport data.
 */
export async function getReportByName(reportName: string): Promise<FullReport> {
	const db = dbConnection.getConnection();
	const reportData = await db.collection<ReportDoc>(COLLECTIONS.ReportData).findOne({ reportName });
	if (!reportData)
		throw AppError.notFound('Report data not found');

	return getReportFromDB(reportData);
}


/**
 * Fetches the report metadata document by its ID.
 * @param reportId The ObjectId of the report.
 * @returns The report metadata object.
 */
export async function getReportDataById(reportId: string): Promise<ReportDoc | null> {
	const db = dbConnection.getConnection();
	return db.collection<ReportDoc>(COLLECTIONS.ReportData).findOne({ _id: new ObjectId(reportId.toString()) });
}

/**
 * Uploads a report. Stores large reports in GridFS and smaller ones in a dedicated collection.
 * @param reportResults The report object to be stored.
 * @returns The original report object, augmented with database IDs.
 */
export async function uploadReport(reportResults: ReportDoc): Promise<ReportDoc> {
	const db = dbConnection.getConnection();
	const reportData = { ...reportResults }; // Create a mutable copy

	const jsonFilePath = reportResults.reportOptions?.jsonFile;
	if (!jsonFilePath || !fs.existsSync(jsonFilePath)) {
		// No readable JSON report (generation failed or file missing) — store metadata only
		logger.warn(`Report JSON not available at ${jsonFilePath}, storing metadata only`);
		await db.collection(COLLECTIONS.ReportData).insertOne(reportData);
		return reportData;
	}

	const data = await fs.promises.readFile(jsonFilePath, 'utf8');
	const jReport = { jsonReport: data, created: new Date() };
	const len = Buffer.byteLength(JSON.stringify(data));

	if (len >= 16000000) { // Threshold for GridFS
		// storyId may be an ObjectId or a number depending on report mode — GridFS just stores it as the filename
		const bigReportId = await uploadBigJsonData(jReport, String(reportResults.storyId));
		reportData.bigReport = bigReportId;
	} else {
		const smallReportResult = await db.collection(COLLECTIONS.Reports).insertOne(jReport);
		reportData.smallReport = smallReportResult.insertedId;
	}

	await db.collection(COLLECTIONS.ReportData).insertOne(reportData);
	return reportData;
}

/**
 * Deletes a report's metadata and its associated data from either GridFS or the reports collection.
 * @param reportId The ObjectId of the report to delete.
 */
export async function deleteReport(reportId: string): Promise<DeleteResult> {
	const db = dbConnection.getConnection();
	const collection = db.collection<ReportDoc>(COLLECTIONS.ReportData);
	const reportData = await collection.findOne({ _id: new ObjectId(reportId) });
	if (!reportData)
		throw AppError.notFound('Report to delete not found');


	// Child blobs are deleted first and the ReportData metadata last. The metadata is the only
	// handle left to retry from, so deleting it first would orphan the blob with no way to clean it up.
	if (reportData.smallReport)
		await db.collection(COLLECTIONS.Reports).deleteOne({ _id: new ObjectId(reportData.smallReport) });
	else if (reportData.bigReport) {
		const bucket = new GridFSBucket(db, { bucketName: 'GridFS' });
		try {
			await bucket.delete(new ObjectId(reportData.bigReport));
		} catch (error) {
			// CASE 1: the blob is already gone because an earlier attempt deleted it and then failed on the metadata.
			// The driver reports a missing file as a MongoRuntimeError (no dedicated class), so only that message is tolerated;
			// any other GridFS error must still abort before the metadata is removed.
			const isMissingFile = error instanceof MongoRuntimeError && error.message.startsWith('File not found');
			if (!isMissingFile) throw error;
		}
	}

	return collection.deleteOne({ _id: new ObjectId(reportId) });
}

/**
 * Sets the 'isSaved' flag for a report.
 * @param testReportId The ObjectId of the report.
 * @param isSaved The boolean value to set.
 */
export async function setIsSavedTestReport(testReportId: string, isSaved: boolean): Promise<UpdateResult> {
	const db = dbConnection.getConnection();
	return db.collection<ReportDoc>(COLLECTIONS.ReportData).updateOne(
		{ _id: new ObjectId(testReportId) },
		{ $set: { isSaved } }
	);
}

// --- Report History & Status Updates (Moved from serverHelper) ---

/**
 * Fetches and prunes the report history for a given story.
 * @param storyId The ID of the story to get the history for.
 * @returns An object containing arrays of different report types.
 */
export async function getReportHistory(storyId: string): Promise<ReportContainer> {
	const groupReports = await getGroupTestReports(storyId);
	const nonGroupReports = await getTestReports(storyId);

	const storyReports = nonGroupReports.filter(r => r.mode === ExecutionMode.STORY);
	const scenarioReports = nonGroupReports.filter(r => r.mode === ExecutionMode.SCENARIO);
    
	const prunedStoryReports = await deleteOldReports(storyReports);
	const prunedScenarioReports = await deleteOldReports(scenarioReports);
	const prunedGroupReports = await deleteOldReports(groupReports);

	// Cast to the shared-model report container at the service boundary — ReportDoc models the
	// MongoDB persistence shape, while ReportContainer models the API contract used by the frontend.
	return { storyReports: prunedStoryReports, scenarioReports: prunedScenarioReports, groupReports: prunedGroupReports } as unknown as ReportContainer;
}

/**
 * Updates the last test status for stories and scenarios based on a test run.
 * @param uploadedReport The report object from the completed test run.
 * @param mode The mode in which the test was run.
 */
export async function updateLatestTestStatus(uploadedReport: ReportDoc, mode: ExecutionMode): Promise<void> {
	switch (mode) {
		case ExecutionMode.SCENARIO:
			await updateScenarioTestStatus(uploadedReport);
			break;
		case ExecutionMode.STORY:
			{
				// Prepare all update promises for the feature and its scenarios
				const updatePromises: Promise<unknown>[] = [];

				// Promise to update the overall story status — featureId is always set for StoryReport documents
				updatePromises.push(storyService.updateStoryStatus(uploadedReport.featureId!, uploadedReport.status));

				// Promises to update each scenario's status within the story
				for (const scenarioStatus of uploadedReport.scenarioStatuses!)
					updatePromises.push(
						storyService.updateScenarioStatus(uploadedReport.featureId!, scenarioStatus.scenarioId, scenarioStatus.status)
					);


				// Execute all updates concurrently and wait for them to finish
				await Promise.all(updatePromises);
			}
			break;
		case ExecutionMode.GROUP:
			{
				// Prepare all update promises for all stories and their scenarios in the group
				const updatePromises: Promise<unknown>[] = [];

				for (const storyStatus of uploadedReport.storyStatuses!) {
					// Promise to update the overall status of each story in the group
					updatePromises.push(storyService.updateStoryStatus(storyStatus.storyId, storyStatus.status));

					// Promises to update the status of each scenario within each story
					for (const scenarioStatus of storyStatus.scenarioStatuses) 
						updatePromises.push(
							storyService.updateScenarioStatus(storyStatus.storyId, scenarioStatus.scenarioId, scenarioStatus.status)
						);
                    
				}

				// Execute all updates concurrently and wait for them to finish
				await Promise.all(updatePromises);
			}
			break;
	}
}

/**
 * Persists the latest test status without letting a failed write fail the caller.
 * Controllers call this before sending the report response: the frontend reloads the story list
 * on response and would otherwise show the previous lastTestPassed. A failed write is logged
 * instead of thrown, so the already generated report is still delivered to the user.
 * @param report The report object from the completed test run.
 * @param mode The mode in which the test was run.
 */
export async function persistLatestTestStatusSafely(report: ReportDoc, mode: ExecutionMode): Promise<void> {
	try {
		await updateLatestTestStatus(report, mode);
	} catch (statusErr: unknown) {
		logger.error(`Error updating latest test status: ${statusErr instanceof Error ? statusErr.message : String(statusErr)}`);
	}
}


// --- Helper Functions ---

async function getReportFromDB(reportData: ReportDoc): Promise<FullReport> {
	const db = dbConnection.getConnection();
	let result: FullReport;

	if (reportData.smallReport) {
		const reportJson = await db.collection(COLLECTIONS.Reports).findOne({ _id: oid(reportData.smallReport) });
		result = { _id: reportData._id!, jsonReport: reportJson?.jsonReport as string | undefined };
	} else if (reportData.bigReport) {
		const bucket = new GridFSBucket(db, { bucketName: 'GridFS' });
		const reportString = await streamToText(bucket.openDownloadStream(new ObjectId(reportData.bigReport.toString())));
		const reportJson = JSON.parse(reportString) as FullReport;
		result = { _id: reportData._id!, jsonReport: reportJson.jsonReport };
	} else
		throw new Error(`Report ${String(reportData._id)} has neither a smallReport nor a bigReport reference.`);

	return result;
}

async function uploadBigJsonData(data: BigReportPayload, fileName: string): Promise<ObjectId> {
	const db = dbConnection.getConnection();
	const bucket = new GridFSBucket(db, { bucketName: 'GridFS' });
	const id = new ObjectId();

	return new Promise((resolve, reject) => {
		Readable.from(JSON.stringify(data))
			.pipe(bucket.openUploadStreamWithId(id, fileName))
			.on('error', (error: Error) => reject(error))
			.on('finish', () => resolve(id));
	});
}

/**
 * Prunes old, unsaved reports, keeping a configured amount of the latest ones.
 * @param reports An array of report documents.
 * @returns The pruned array of reports.
 */
async function deleteOldReports(reports: ReportDoc[]): Promise<ReportDoc[]> {
	const keepReportAmount = parseInt(process.env.MAX_SAVED_REPORTS ?? '10', 10);
    
	// Sort reports by time, newest first
	reports.sort((a, b) => b.reportTime - a.reportTime);

	// Step 1: What to delete.
	const reportsToDelete = reports.filter(r => !r.isSaved).slice(keepReportAmount);

	// Step 2: What to keep.
	const reportsToKeep = reports.filter(r => r.isSaved === true || reports.indexOf(r) < keepReportAmount);

	// Step 3: Delete on parallel.
	const deletionPromises = reportsToDelete.map(report => deleteReport(report._id!.toString()));
	await Promise.all(deletionPromises);
        
	return reportsToKeep;
}

async function updateScenarioTestStatus(uploadedReport: ReportDoc): Promise<void> {
	let storyStatus = uploadedReport.status;
	// storyId holds a Mongo ObjectId at runtime for ScenarioReport documents (see analyzeScenarioReport)
	const storyId = String(uploadedReport.storyId);
	// If the scenario passed, we need to check if this makes the whole story pass.
	if (uploadedReport.status === true) {
		const story = await storyService.getOneStory(storyId);
		if (story) {
			const scenarioIndex = story.scenarios.findIndex(scen => scen.scenario_id === uploadedReport.scenarioId);
			if (scenarioIndex > -1) story.scenarios[scenarioIndex].lastTestPassed = true;
			// The whole story is considered passed only if ALL its scenarios have passed.
			storyStatus = story.scenarios.every(scen => scen.lastTestPassed === true);
		}
	}
	await storyService.updateStoryStatus(storyId, storyStatus);
	await storyService.updateScenarioStatus(storyId, uploadedReport.scenarioId!, uploadedReport.status);
}


// ####### --- Migrated from reporting.ts --- ########

// --- Report Generation Options (from reporting.ts) ---
const baseHtmlReporterOptions = {
	// jsonFile/jsonDir will be set dynamically
	output: '', // Will be set dynamically
	launchReport: false,
	storeScreenshots: false,
	screenshotsDirectory: path.join(reportPathBase, 'screenshots/'), // Use path.join
	metadata: {
		'App Version': '1.8.1', // Consider reading from package.json
		'Test Environment': 'STAGING', // Make configurable?
		Parallel: 'Scenarios',
		Executed: 'Remote'
	}
};

function setHtmlOptions(reportName: string, jsonPath: string, isGroup: boolean = false): CucumberHtmlReporterOptions {
	const myOptions = JSON.parse(JSON.stringify(baseHtmlReporterOptions)) as CucumberHtmlReporterOptions;
	(myOptions.metadata as Record<string, unknown>).Platform = process.platform;
	// brandTitle (not name): the compat layer prefers it and warns when both differ. Logo is not supported by the compat API.
	myOptions.brandTitle = `Seed-Test Report: ${reportName}`;
	const outputPath = path.join(path.dirname(jsonPath), `${reportName}.html`); // Place HTML next to JSON

	if (isGroup) {
		myOptions.jsonDir = path.dirname(jsonPath); // Directory containing multiple JSONs
		myOptions.jsonFile = undefined; // Important for jsonDir mode
	} else {
		myOptions.jsonFile = jsonPath; // Path to the single JSON file
		myOptions.jsonDir = undefined;
	}
	myOptions.output = outputPath;
	return myOptions;
}

/**
 * Validates JSON report files in a directory. Replaces corrupt/truncated files with
 * a minimal valid Cucumber JSON so the reporter still shows them as "undefined"
 * instead of crashing. Returns the count of files (valid + repaired).
 */
function validateReportJsonFiles(dirPath: string): number {
	const jsonFiles = fs.readdirSync(dirPath).filter(f => f.endsWith('.json'));
	for (const file of jsonFiles) {
		const filePath = path.join(dirPath, file);
		try {
			JSON.parse(fs.readFileSync(filePath, 'utf8'));
		} catch {
			logger.warn(`Repairing corrupt report JSON (truncated test output): ${file}`);
			// Replace with minimal valid Cucumber JSON — shows as "undefined" in the HTML report
			const placeholder = JSON.stringify([{
				keyword: 'Feature',
				name: `Unknown (corrupt report: ${file})`,
				uri: file.replace('.json', '.feature'),
				elements: [{
					keyword: 'Scenario',
					name: 'Unknown (report data truncated)',
					type: 'scenario',
					steps: [{
						keyword: 'Given ',
						name: 'scenario report was truncated',
						result: { status: 'undefined', duration: 0 }
					}]
				}]
			}]);
			fs.writeFileSync(filePath, placeholder, 'utf8');
		}
	}
	return jsonFiles.length;
}

// ######## Analysis Functions ##########

/**
 * Generates the HTML report from a JSON report file. Resolves once the HTML file is written.
 * Tolkira rejects on failure, so a failed generation is caught here and resolves to null.
 * @param reportName - The base name for the report.
 * @param jsonPath - The full path to the cucumber JSON report file.
 * @param isGroup - Indicates if this is a group report (jsonDir mode).
 * @returns The options used for generation, or null if generation failed.
 */
export async function generateHtmlReport(reportName: string, jsonPath: string, isGroup: boolean = false): Promise<CucumberHtmlReporterOptions | null> {
	const reportOptions = setHtmlOptions(reportName, jsonPath, isGroup);
	try {
		if (isGroup) {
			// Validate JSON files before generation — removes truncated files that would crash the reporter
			const groupDir = reportOptions.jsonDir ?? path.dirname(jsonPath);
			const validCount = validateReportJsonFiles(groupDir);
			if (validCount === 0) {
				logger.error(`No valid JSON report files found for group ${reportName}`);
				return null;
			}
		} else 
			// Validate single JSON file before generation
			JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
		
		await generateHtml(reportOptions);
		logger.info(`Generated HTML report at: ${reportOptions.output}`);
		return reportOptions;
	} catch (e) {
		logger.error(`Could not generate HTML Report for ${reportName}. Error: ${String(e)}`);
		return null;
	}

}

/**
 * Analyzes the cucumber JSON report, generates HTML, saves to DB.
 * @param reportResult - Basic result object from test execution (reportName, reportTime, story?, success?).
 * @param mode - The mode the test was run in.
 * @param stories - Array of stories involved in the test run.
 * @param executionParams - Parameters used for the test run (e.g., group name).
 * @returns The final ReportDoc after analysis and DB insertion. The returned object is both a
 * ReportDoc (with _id, reportName, etc.) and a class instance matching the ExecutionMode
 * (GroupReport, StoryReport, or ScenarioReport) — callers cast accordingly.
 */
export async function resolveAndSaveReport(reportResult: ReportExecutionResult, mode: ExecutionMode, stories: Story[], executionParams: GroupExecutionParams): Promise<ReportDoc> {
	let reportName = reportResult.reportName;
	let jsonPath: string;
	let isGroupReport = false;
	let analysisResult: GenericReport | StoryReport | ScenarioReport | GroupReport;

	if (mode === ExecutionMode.GROUP) {
		const groupDirName = executionParams.name; // The directory name created in controller
		jsonPath = path.join(reportPathBase, groupDirName, `${groupDirName}.html.json`); // Path for combined group JSON
		isGroupReport = true;
		// Generate HTML report — pass jsonPath so setHtmlOptions derives the correct group directory
		await generateHtmlReport(groupDirName, jsonPath, true);
		analysisResult = await analyzeGroupReport(groupDirName, stories, jsonPath);
		reportName = groupDirName; // Use the group name as the final report name
	} else {
		jsonPath = path.join(reportPathBase, `${reportName}.json`);
		await generateHtmlReport(reportName, jsonPath, false);
		if (mode === ExecutionMode.SCENARIO)
			analysisResult = await analyzeScenarioReport(stories, reportName, parseInt(String(reportResult.scenarioId), 10), jsonPath);
		else  // ExecutionMode.STORY
			analysisResult = await analyzeStoryReport(stories, reportName, jsonPath);

	}

	// Add common fields
	analysisResult.reportTime = reportResult.reportTime;
	analysisResult.mode = mode;
	analysisResult.reportOptions = setHtmlOptions(reportName, jsonPath, isGroupReport);
	// For group reports, jsonFile is null in reportOptions (jsonDir mode) — set it explicitly
	// so uploadReport knows which JSON to read
	if (isGroupReport)
		analysisResult.reportOptions.jsonFile = jsonPath;

	// Upload the final analysis result to DB
	const uploadedReport = await uploadReport(analysisResult);
	return uploadedReport;
}

/**
 * Schedules the deletion of report files (JSON, HTML) after a specified delay.
 * Also handles deletion of group directories.
 * @param reportName - The base name of the report or the group directory name.
 * @param isGroup - True if it's a group report (delete directory), false otherwise (delete files).
 * @param delayMs - Delay in milliseconds before deletion.
 */
export function scheduleReportDeletion(reportName: string, isGroup: boolean, delayMs: number): void {
	if (isGroup) {
		// Schedule deletion of the entire group directory
		const dirPath = path.join(reportPathBase, reportName);
		setTimeout(() => {
			fs.rm(dirPath, { recursive: true, force: true }, (err) => {
				if (err) logger.error(`Error deleting group report directory ${dirPath}: ${err}`);
				else logger.info(`Group report directory ${dirPath} deleted after timeout.`);
			});
		}, delayMs);
	} else {
		// Schedule deletion of individual JSON and HTML files
		const jsonPath = path.join(reportPathBase, `${reportName}.json`);
		const htmlPath = path.join(reportPathBase, `${reportName}.html`);
		setTimeout(() => deleteReportFile(jsonPath), delayMs);
		setTimeout(() => deleteReportFile(htmlPath), delayMs);
	}
}

// --- Analysis Helper Functions (Migrated from reporting.ts) ---

async function analyzeStoryReport(stories: Story[], reportName: string, jsonPath: string): Promise<StoryReport> {
	const reportResults = new StoryReport(); // Use interface/class from shared models
	reportResults.reportName = reportName;
	reportResults.featureId = stories[0]._id!; // Assuming only one story

	try {
		const data = await pfs.readFile(jsonPath, 'utf8');
		const cucumberReport = JSON.parse(data) as CucumberFeatureReport[];
		if (cucumberReport.length === 0) throw AppError.badRequest('Cucumber JSON report is empty.');

		const storyReport = cucumberReport[0]; // Assuming one feature per file
		const story = stories[0];
		const result = featureResult(storyReport, story);

		reportResults.status = result.status;
		reportResults.scenariosTested = result.scenariosTested;
		reportResults.featureTestResults = result.featureTestResults;
		reportResults.scenarioStatuses = result.scenarioStatuses;
		return reportResults;

	} catch (error: unknown) {
		if (error instanceof AppError) throw error; // Propagate known errors (parse failures, missing files)
		const message = error instanceof Error ? error.message : String(error);
		logger.error(`Error analyzing story report ${reportName}: ${message}`);
		reportResults.status = false;
		return reportResults; // Return default error state for unknown errors
	}
}

async function analyzeScenarioReport(stories: Story[], reportName: string, scenarioId: number, jsonPath: string): Promise<ScenarioReport> {
	const reportResults = new ScenarioReport(); // Use interface/class from shared models
	reportResults.reportName = reportName;
	// ScenarioReport.storyId is typed as number but stores an ObjectId at runtime
	reportResults.storyId = oid(stories[0]._id!) as unknown as number;
	reportResults.scenarioId = scenarioId;

	try {
		const data = await pfs.readFile(jsonPath, 'utf8');
		const cucumberReport = JSON.parse(data) as CucumberFeatureReport[];
		if (cucumberReport.length === 0) throw AppError.badRequest('Cucumber JSON report is empty.');

		const storyReport = cucumberReport[0];
		const story = stories[0];

		// Find the specific scenario report element (Cucumber might add hooks as elements)
		const scenarioReportElement = storyReport.elements.find((el) => el.type === 'scenario' && el.name === story.scenarios.find(s=> s.scenario_id === scenarioId)?.name);
		if (!scenarioReportElement) throw AppError.notFound(`Scenario element not found in report for scenario ID ${scenarioId}`);

		const scenario = story.scenarios.find(scen => scen.scenario_id === scenarioId);
		if (!scenario) throw AppError.notFound(`Scenario data not found for ID ${scenarioId}`);

		const result = scenarioResult(scenarioReportElement, scenario);

		reportResults.status = result.status;
		reportResults.scenariosTested = { passed: +result.status, failed: +!result.status };
		reportResults.featureTestResults = result.stepResults; // Use stepResults as overall feature result for single scenario
		reportResults.scenarioStatuses = [result]; // Array with one element

		return reportResults;

	} catch (error: unknown) {
		if (error instanceof AppError) throw error; // Propagate known errors (parse failures, missing files)
		const message = error instanceof Error ? error.message : String(error);
		logger.error(`Error analyzing scenario report ${reportName}: ${message}`);
		reportResults.status = false;
		return reportResults; // Return default error state for unknown errors
	}
}

export async function analyzeGroupReport(groupName: string, stories: Story[], jsonPath: string): Promise<GroupReport> {
	const reportResults = new GroupReport(); // Use interface/class from shared models
	reportResults.reportName = groupName;

	try {
		const data = await pfs.readFile(jsonPath, 'utf8');
		const cucumberReport = JSON.parse(data) as CucumberFeatureReport[]; // Array of feature reports

		const scenariosTested = new PassedCount();
		let overallPassedSteps = 0;
		let overallFailedSteps = 0;
		let overallSkippedSteps = 0;

		reportResults.storyStatuses = [];

		// Map stories by ID for easier lookup
		const storyMap = new Map(stories.map(s => [s._id!.toString(), s]));

		for (const storyReport of cucumberReport) {
			// Find the corresponding story data using feature tags or names
			// Cucumber JSON might store feature ID/name differently, adjust matching logic if needed
			const storyIdMatch = storyReport.uri.match(/_([a-f0-9]{24})\.feature$/)?.[1]; // Extract ID from URI if possible
			const story = storyIdMatch ? storyMap.get(storyIdMatch) : stories.find(s => s.title === storyReport.name); // Fallback to name match

			if (!story) {
				logger.warn(`Could not find matching story data for report feature: ${storyReport.name}`);
				continue; // Skip if no matching story data
			}

			const result = featureResult(storyReport, story);
			reportResults.storyStatuses.push(result);

			overallPassedSteps += result.featureTestResults.passedSteps;
			overallFailedSteps += result.featureTestResults.failedSteps;
			overallSkippedSteps += result.featureTestResults.skippedSteps;
			scenariosTested.passed += result.scenariosTested.passed;
			scenariosTested.failed += result.scenariosTested.failed;
		}

		reportResults.status = testPassed(overallFailedSteps, overallPassedSteps);
		reportResults.groupTestResults = { passedSteps: overallPassedSteps, failedSteps: overallFailedSteps, skippedSteps: overallSkippedSteps };
		reportResults.scenariosTested = scenariosTested;
		// reportResults.storiesTested = stories; // Maybe don't store full stories in DB report

		return reportResults;
	} catch (error: unknown) {
		if (error instanceof AppError) throw error; // Propagate known errors (parse failures, missing files)
		const message = error instanceof Error ? error.message : String(error);
		logger.error(`Error analyzing group report ${groupName}: ${message}`);
		reportResults.status = false;
		return reportResults; // Return default error state for unknown errors
	}
}

function featureResult(featureReport: CucumberFeatureReport, feature: Story): GroupReport['storyStatuses'][number] {
	const storyId = feature._id!;
	const featureStatus = {
		storyId,
		status: false,
		scenarioStatuses: [] as ScenarioStatus[],
		featureTestResults: new StepStatus(),
		scenariosTested: new PassedCount()
	};

	let featurePassedSteps = 0;
	let featureFailedSteps = 0;
	let featureSkippedSteps = 0;

	// Filter out potential hook results ('before all' / 'after all')
	const scenarioElements = featureReport.elements.filter((el) => el.type === 'scenario');

	for (const scenReport of scenarioElements) {
		// Match scenario report element to scenario data
		// Using tags is more robust if available: @storyId_scenarioId
		const tagMatch = scenReport.tags?.map((t) => t.name).find((n: string) => n.startsWith(`@${storyId}_`));
		const scenarioId = tagMatch ? parseInt(tagMatch.split('_').pop()!, 10) : null;
		const scenario = scenarioId ? feature.scenarios.find(s => s.scenario_id === scenarioId) : feature.scenarios.find(s => s.name === scenReport.name); // Fallback to name

		if (!scenario) {
			logger.warn(`Could not find matching scenario data for report element: ${scenReport.name}`);
			continue;
		}

		const result = scenarioResult(scenReport, scenario);

		featurePassedSteps += result.stepResults.passedSteps;
		featureFailedSteps += result.stepResults.failedSteps;
		featureSkippedSteps += result.stepResults.skippedSteps;
		featureStatus.scenarioStatuses.push(result);

		if (result.status) featureStatus.scenariosTested.passed++;
		else featureStatus.scenariosTested.failed++;
	}

	featureStatus.featureTestResults = { passedSteps: featurePassedSteps, failedSteps: featureFailedSteps, skippedSteps: featureSkippedSteps };
	featureStatus.status = testPassed(featureFailedSteps, featurePassedSteps);
	return featureStatus;
}

function scenarioResult(scenarioReport: CucumberElement, scenario: Scenario): ScenarioStatus {
	const scenarioId = scenario.scenario_id;
	let scenarioPassedSteps = 0;
	let scenarioFailedSteps = 0;
	let scenarioSkippedSteps = 0;

	for (const step of scenarioReport.steps) 
		switch (step.result?.status) { // Add safe navigation ?.
			case 'passed': scenarioPassedSteps++; break;
			case 'failed': scenarioFailedSteps++; break;
			case 'skipped': scenarioSkippedSteps++; break;
			case 'undefined': // Handle undefined steps if necessary
				scenarioFailedSteps++; // Treat undefined as failure?
				logger.warn(`Undefined step found: ${step.keyword}${step.name}`);
				break;
			case 'ambiguous': // Handle ambiguous steps if necessary
				scenarioFailedSteps++; // Treat ambiguous as failure?
				logger.warn(`Ambiguous step found: ${step.keyword}${step.name}`);
				break;
			case 'pending': // Handle pending steps if necessary
				scenarioSkippedSteps++; // Treat pending as skipped?
				logger.warn(`Pending step found: ${step.keyword}${step.name}`);
				break;
			case undefined:
				// step.result is undefined — step was not executed (e.g., before a failure)
				scenarioSkippedSteps++;
				break;
			default:
				logger.warn(`Unknown step status: ${step.result?.status} for step: ${step.keyword}${step.name}`);
				// Decide how to count unknown status, maybe skipped or failed?
				scenarioSkippedSteps++;
		}
    

	const scenStatus = testPassed(scenarioFailedSteps, scenarioPassedSteps);
	return {
		scenarioId,
		status: scenStatus,
		stepResults: { passedSteps: scenarioPassedSteps, failedSteps: scenarioFailedSteps, skippedSteps: scenarioSkippedSteps }
	};
}

function testPassed(failed: number, passed: number): boolean {
	// A test run passes if there are 0 failures AND at least one step passed.
	// Scenarios/features with only skipped/pending steps should not be marked as passed.
	return failed === 0 && passed > 0;
}

// --- File System Helpers ---

// Helper function to delete a single file
function deleteReportFile(filePath: string): void {
	fs.unlink(filePath, (err) => {
		if (err && err.code !== 'ENOENT')  // Ignore 'file not found' errors
			logger.error(`Error deleting report file ${filePath}: ${err}`);
		else if (!err)
			logger.info(`Report file ${filePath} deleted.`);
        
	});
}