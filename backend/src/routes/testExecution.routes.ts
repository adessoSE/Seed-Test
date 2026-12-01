import express from 'express';
import * as testExecutionController from '../controllers/testExecution.controller.js';
import { isAuthenticated } from '../middleware/authenticate.js';
import { authorizeRepo, authorizeByStory } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { runTempGroupSchema, runTestSchema } from '@seed-test/shared/schemas/testExecution.schemas.js';

const router = express.Router();

// CORS and body parsing are handled globally in server.ts.
// This router is mounted at the root, so the global guard no longer covers it: every route checks authentication itself.

// Authorization: test execution requires edit access to the target story/repo
const canRunByStory = authorizeByStory('storyId', { requireEdit: true });
const canRunGroup = authorizeRepo('repositoryId', { requireEdit: true });
const canRunTempGroup = authorizeRepo('repositoryId', { requireEdit: true, source: 'body' });

// --- Test Execution Routes ---

/**
 * @route   POST /api/v1/stories/:storyId/runs
 * @desc    Run all scenarios in a single feature/story
 * @access  Private (repo edit access)
 */
router.post('/stories/:storyId/runs', isAuthenticated, canRunByStory, validate(runTestSchema), testExecutionController.runFeature);

/**
 * @route   POST /api/v1/stories/:storyId/scenarios/:scenarioId/runs
 * @desc    Run a single scenario within a feature/story
 * @access  Private (repo edit access)
 */
router.post('/stories/:storyId/scenarios/:scenarioId/runs', isAuthenticated, canRunByStory, validate(runTestSchema), testExecutionController.runScenario);

/**
 * @route   POST /api/v1/repositories/:repositoryId/groups/:groupId/runs
 * @desc    Run all stories in a predefined group
 * @access  Private (repo edit access)
 */
router.post('/repositories/:repositoryId/groups/:groupId/runs', isAuthenticated, canRunGroup, testExecutionController.runGroup);

/**
 * @route   POST /api/v1/temporary-group-runs
 * @desc    Run stories from a dynamically provided temporary group
 * @access  Private (repo edit access)
 */
router.post('/temporary-group-runs', isAuthenticated, validate(runTempGroupSchema), canRunTempGroup, testExecutionController.runTempGroup);

export default router;
