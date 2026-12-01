import express from 'express';
import * as workgroupController from '../controllers/workgroup.controller.js';
import { authorizeRepo } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { addMemberSchema, updateMemberSchema } from '@seed-test/shared/schemas/workgroup.schemas.js';

// mergeParams exposes :repositoryId from the /repositories/:repositoryId/members mount
const router = express.Router({ mergeParams: true });

// CORS, body parsing, and authentication are handled globally in server.ts.

// Authorization: viewing members requires repo access, managing members requires ownership
const canRead = authorizeRepo('repositoryId');
const ownerOnly = authorizeRepo('repositoryId', { ownerOnly: true });

// --- Workgroup Member Routes ---

/**
 * @route   GET /api/v1/repositories/:repositoryId/members
 * @desc    Get all members (including owner) for a repository's workgroup
 * @access  Private (repo member)
 */
router.get('/', canRead, workgroupController.getMembers);

/**
 * @route   POST /api/v1/repositories/:repositoryId/members
 * @desc    Add a member to a repository's workgroup
 * @access  Private (owner only)
 */
router.post('/', ownerOnly, validate(addMemberSchema), workgroupController.addMember);

/**
 * @route   PUT /api/v1/repositories/:repositoryId/members/:email
 * @desc    Update a member's status (canEdit) in a workgroup; the email is the URL-encoded path param
 * @access  Private (owner only)
 */
router.put('/:email', ownerOnly, validate(updateMemberSchema), workgroupController.updateMemberStatus);

/**
 * @route   DELETE /api/v1/repositories/:repositoryId/members/:email
 * @desc    Remove a member from a workgroup; the email is the URL-encoded path param
 * @access  Private (owner only)
 */
router.delete('/:email', ownerOnly, workgroupController.removeMember);


export default router;
