import express from 'express';
import * as reportController from '../controllers/report.controller.js';
import { authorizeByStory, authorizeByReport } from '../middleware/authorize.js';

const router = express.Router();

// CORS, body parsing, and authentication are handled globally in server.ts.

// Authorization: report history is story-scoped; individual reports resolve to stories via the report document
const canReadStory = authorizeByStory('storyId', { source: 'query' });
const canReadReport = authorizeByReport('reportId');
const canEditReport = authorizeByReport('reportId', { requireEdit: true });
const canReadReportByName = authorizeByReport('reportName', { lookupBy: 'name' });

// --- Report Management Routes ---

// Static/specific routes MUST come before dynamic :reportId
/**
 * @route   POST /api/v1/reports/by-name/:reportName/regeneration
 * @desc    Generate/Regenerate an older HTML report by name and send it back
 * @access  Private (report ownership checked in controller)
 */
router.post('/by-name/:reportName/regeneration', canReadReportByName, reportController.regenerateReport);

/**
 * @route   GET /api/v1/reports?storyId=
 * @desc    Get report history (metadata list) for a specific story
 * @access  Private (repo member)
 */
router.get('/', canReadStory, reportController.getReportHistory);

/**
 * @route   PUT /api/v1/reports/:reportId/saved
 * @desc    Mark a report as saved
 * @access  Private (report ownership checked in controller)
 */
router.put('/:reportId/saved', canEditReport, reportController.saveReport);

/**
 * @route   DELETE /api/v1/reports/:reportId/saved
 * @desc    Mark a report as not saved (unsaved); responds 204
 * @access  Private (report ownership checked in controller)
 */
router.delete('/:reportId/saved', canEditReport, reportController.unsaveReport);

/**
 * @route   GET /api/v1/reports/:reportId
 * @desc    Get specific report metadata by ID
 * @access  Private (report ownership checked in controller)
 */
router.get('/:reportId', canReadReport, reportController.getReportData);

/**
 * @route   DELETE /api/v1/reports/:reportId
 * @desc    Delete a report by its ID
 * @access  Private (report ownership checked in controller)
 */
router.delete('/:reportId', canEditReport, reportController.deleteReport);


export default router;
