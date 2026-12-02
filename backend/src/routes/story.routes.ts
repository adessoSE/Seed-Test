import express from 'express';
import * as storyController from '../controllers/story.controller.js';
import { authorizeRepo, authorizeByStory, authorizeByIssueKey } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { createStorySchema, createScenarioSchema, setOneDriverSchema, resolveCommandSchema, scenarioSchema, updateScenarioListSchema, updateStorySchema } from '@seed-test/shared/schemas/story.schemas.js';
import { generateAiScenariosSchema } from '@seed-test/shared/schemas/repository.schemas.js';

const router = express.Router();

// CORS, body parsing, and authentication are handled globally in server.ts.
// Import, export and feature-file download for whole repositories live in repository.routes.ts.

// Authorization helpers — URL-param-based
const canReadByStory = authorizeByStory('storyId');
const canEditByStory = authorizeByStory('storyId', { requireEdit: true });
// Query/body-based authorization for routes without a repository ID in the URL
const canReadRepoByQuery = authorizeRepo('repositoryId', { source: 'query' });
const canEditRepoByBody = authorizeRepo('repositoryId', { requireEdit: true, source: 'body' });
const canEditRepoByQuery = authorizeRepo('repositoryId', { requireEdit: true, source: 'query' });
// Issue key route — read-only access via external issue key lookup
const canReadByIssueKey = authorizeByIssueKey('issueKey');

// Static and specific routes MUST be defined before dynamic routes.

// --- Other Specific Action Routes ---
router.get('/by-issue-key/:issueKey', canReadByIssueKey, storyController.getStoryByIssueKey);
router.post('/special-command-resolutions', validate(resolveCommandSchema), storyController.resolveSpecialCommands);

// --- AI Routes (Specific prefixes) ---
router.post('/:storyId/scenario-generations', canEditByStory, validate(generateAiScenariosSchema), storyController.generateAiScenarios);
router.get('/:storyId/scenario-generations/status', canEditByStory, storyController.getAiGenerationStatus);

// --- Story Action Routes ---
router.get('/:storyId/feature-file', canEditByStory, storyController.downloadSingleFeature);
router.put('/:storyId/one-driver', canEditByStory, validate(setOneDriverSchema), storyController.setOneDriver);

// --- Scenario Routes (More specific than base Story routes) ---
router.post('/:storyId/scenarios', canEditByStory, validate(createScenarioSchema), storyController.createScenario);
router.patch('/:storyId/scenarios', canEditByStory, validate(updateScenarioListSchema), storyController.updateScenarioList);
router.get('/:storyId/scenarios/:scenarioId', canEditByStory, storyController.getScenario);
router.put('/:storyId/scenarios/:scenarioId', canEditByStory, validate(scenarioSchema), storyController.updateScenario);
router.delete('/:storyId/scenarios/:scenarioId', canEditByStory, storyController.deleteScenario);

// --- Base Story Routes (Most general routes last) ---
/**
 * @route   GET /api/v1/stories?source=&repositoryId=
 * @desc    Get all stories for a specific repository (from DB, GitHub, or Jira)
 * @access  Private (repo access checked in middleware via query param)
 */
router.get('/', canReadRepoByQuery, storyController.getStories);
/**
 * @route   POST /api/v1/stories
 * @desc    Create a story in the repository named by the body field `repositoryId`
 * @access  Private (repo edit access checked in middleware via body field)
 */
router.post('/', canEditRepoByBody, validate(createStorySchema), storyController.createStory);
router.get('/:storyId', canReadByStory, storyController.getStoryById);
router.put('/:storyId', canEditByStory, validate(updateStorySchema), storyController.updateStory);
/**
 * @route   DELETE /api/v1/stories/:storyId?repositoryId=
 * @desc    Delete a story; the owning repository is named by the query param `repositoryId`
 * @access  Private (repo edit access checked in middleware via query param)
 */
router.delete('/:storyId', canEditRepoByQuery, storyController.deleteStory);

export default router;
