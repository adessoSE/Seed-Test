import express from 'express';
import * as backgroundController from '../controllers/background.controller.js';
import { authorizeByStory } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { updateBackgroundSchema } from '@seed-test/shared/schemas/background.schemas.js';

// mergeParams exposes the mount path's :storyId (/stories/:storyId/background) to the handlers and middleware.
const router = express.Router({ mergeParams: true });

// CORS, body parsing, and authentication are handled globally in server.ts.

// Authorization: background modifications require edit access to the story's repository
const canEdit = authorizeByStory('storyId', { requireEdit: true });

// --- Route Definitions ---

/**
 * @route   PUT /api/v1/stories/:storyId/background
 * @desc    Update the background of a story
 * @access  Private (repo editor)
 */
router.put('/', canEdit, validate(updateBackgroundSchema), backgroundController.updateBackground);

/**
 * @route   DELETE /api/v1/stories/:storyId/background
 * @desc    Delete/Reset the background of a story
 * @access  Private (repo editor)
 */
router.delete('/', canEdit, backgroundController.deleteBackground);

export default router;
