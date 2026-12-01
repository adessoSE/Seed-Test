import express from 'express';
import * as groupController from '../controllers/group.controller.js';
import { authorizeRepo } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { createGroupSchema, updateGroupSchema, updateGroupsArraySchema } from '@seed-test/shared/schemas/group.schemas.js';

// mergeParams exposes :repositoryId from the /repositories/:repositoryId/groups mount
const router = express.Router({ mergeParams: true });

// CORS, body parsing, and authentication are handled globally in server.ts.

// Authorization: all group routes require repo-level access
const canRead = authorizeRepo('repositoryId');
const canEdit = authorizeRepo('repositoryId', { requireEdit: true });

// --- Route Definitions ---

/**
 * @route   GET /api/v1/repositories/:repositoryId/groups
 * @desc    Get all story groups for a repository
 * @access  Private (repo member)
 */
router.get('/', canRead, groupController.getAllGroups);

/**
 * @route   POST /api/v1/repositories/:repositoryId/groups
 * @desc    Create a new story group
 * @access  Private (repo editor)
 */
router.post('/', canEdit, validate(createGroupSchema), groupController.createGroup);

/**
 * @route   PUT /api/v1/repositories/:repositoryId/groups
 * @desc    Update the entire array of groups (e.g., reorder)
 * @access  Private (repo editor)
 */
router.put('/', canEdit, validate(updateGroupsArraySchema), groupController.updateGroupsArray);

/**
 * @route   PUT /api/v1/repositories/:repositoryId/groups/:groupId
 * @desc    Update an existing story group
 * @access  Private (repo editor)
 */
router.put('/:groupId', canEdit, validate(updateGroupSchema), groupController.updateGroup);

/**
 * @route   DELETE /api/v1/repositories/:repositoryId/groups/:groupId
 * @desc    Delete a story group
 * @access  Private (repo editor)
 */
router.delete('/:groupId', canEdit, groupController.deleteGroup);

/**
 * @route   PUT /api/v1/repositories/:repositoryId/groups/:groupId/stories/:storyId
 * @desc    Add a story to a group
 * @access  Private (repo editor)
 */
router.put('/:groupId/stories/:storyId', canEdit, groupController.addStoryToGroup);

/**
 * @route   DELETE /api/v1/repositories/:repositoryId/groups/:groupId/stories/:storyId
 * @desc    Remove a story from a group
 * @access  Private (repo editor)
 */
router.delete('/:groupId/stories/:storyId', canEdit, groupController.removeStoryFromGroup);

export default router;
