import express from 'express';
import * as jiraController from '../controllers/jira.controller.js';
import { validate } from '../middleware/validate.js';
import { linkJiraSchema, jiraLoginSchema, updateXrayStatusSchema } from '@seed-test/shared/schemas/jira.schemas.js';

const router = express.Router();

// CORS, body parsing, and authentication are handled globally in server.ts.

// --- Jira Routes ---

/**
 * @route   POST /api/v1/jira/connection
 * @desc    Links or updates Jira credentials for the logged-in user
 * @access  Private
 */
router.post('/connection', validate(linkJiraSchema), jiraController.linkJiraCredentials);

/**
 * @route   DELETE /api/v1/jira/connection
 * @desc    Disconnects the Jira account for the logged-in user
 * @access  Private
 */
router.delete('/connection', jiraController.disconnectJira);

/**
 * @route   POST /api/v1/jira/sessions
 * @desc    Performs a Jira login test (legacy route)
 * @access  Private
 */
router.post('/sessions', validate(jiraLoginSchema), jiraController.jiraLogin);

/**
 * @route   PUT /api/v1/jira/xray-status
 * @desc    Updates the status of an XRay test step
 * @access  Private
 */
router.put('/xray-status', validate(updateXrayStatusSchema), jiraController.updateXrayStatus);

export default router;