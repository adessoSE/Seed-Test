import express from 'express';
import * as repositoryController from '../controllers/repository.controller.js';
import { authorizeRepo } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { createRepositorySchema, updateSettingsSchema, transferOwnerSchema } from '@seed-test/shared/schemas/repository.schemas.js';

const router = express.Router();

// CORS, body parsing, and authentication are handled globally in server.ts.

// Authorization: repo-level access checked via authorizeRepo middleware.
const canRead = authorizeRepo('repo_id');
const canEdit = authorizeRepo('repo_id', { requireEdit: true });
const ownerOnly = authorizeRepo('repo_id', { ownerOnly: true });

// --- Repository Management Routes ---

/**
 * @route   GET /api/v1/repository/
 * @desc    Get all repositories for the logged-in user
 * @access  Private
 */
router.get('/', repositoryController.getRepositories);

/**
 * @route   POST /api/v1/repository/
 * @desc    Create a new repository
 * @access  Private
 */
router.post('/', validate(createRepositorySchema), repositoryController.createRepository);

/**
 * @route   GET /api/v1/repository/settings/:repo_id
 * @desc    Get global settings for a repository
 * @access  Private (repo member)
 */
router.get('/settings/:repo_id', canRead, repositoryController.getRepositorySettings);

/**
 * @route   GET /api/v1/repository/aiconfig/:repo_id
 * @desc    Get AI config for a repository
 * @access  Private (repo member)
 */
router.get('/aiconfig/:repo_id', canRead, repositoryController.getRepositoryAiConfig);

/**
 * @route   PUT /api/v1/repository/settings/:repo_id
 * @desc    Update repository settings (name, global, ai)
 * @access  Private (repo editor)
 */
router.put('/settings/:repo_id', canEdit, validate(updateSettingsSchema), repositoryController.updateRepositorySettings);

/**
 * @route   PUT /api/v1/repository/owner/:repo_id
 * @desc    Transfer ownership of a repository
 * @access  Private (owner only)
 */
router.put('/owner/:repo_id', ownerOnly, validate(transferOwnerSchema), repositoryController.updateRepositoryOwner);

/**
 * @route   DELETE /api/v1/repository/:repo_id
 * @desc    Delete a repository
 * @access  Private (owner only)
 */
router.delete('/:repo_id', ownerOnly, repositoryController.deleteRepository);


export default router;