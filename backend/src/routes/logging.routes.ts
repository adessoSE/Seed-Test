import express from 'express';
import * as loggingController from '../controllers/logging.controller.js';
import { validate } from '../middleware/validate.js';
import { logMessageSchema } from '@seed-test/shared/schemas/logging.schemas.js';

const router = express.Router();

// CORS, body parsing, and authentication are handled globally in server.ts.

/**
 * @route   POST /api/v1/logs
 * @desc    Logs a message from the frontend to the server's file system
 * @access  Public (or Private if auth middleware is added)
 */
router.post('/', validate(logMessageSchema), loggingController.logFrontendMessage);

export default router;