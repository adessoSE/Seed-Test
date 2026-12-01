import express from 'express';
import * as blockController from '../controllers/block.controller.js';
import { authorizeRepo } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { saveBlockSchema, updateBlockSchema } from '@seed-test/shared/schemas/block.schemas.js';

const router = express.Router();

// CORS, body parsing, and authentication are handled globally in server.ts.

// Authorization: GET checks repo access via query param; POST checks via body; PUT/DELETE enforce block ownership in service layer
const canRead = authorizeRepo('repositoryId', { source: 'query' });
const canCreateBlock = authorizeRepo('repositoryId', { requireEdit: true, source: 'body' });

// --- Route Definitions ---

/**
 * @route   POST /api/v1/blocks
 * @desc    Save a new custom block
 * @access  Private (Authenticated users)
 */
router.post('/', validate(saveBlockSchema), canCreateBlock, blockController.saveBlock);

/**
 * @route   GET /api/v1/blocks?repositoryId=
 * @desc    Get all blocks for a repository
 * @access  Private (repo member)
 */
router.get('/', canRead, blockController.getBlocks);

/**
 * @route   PUT /api/v1/blocks/:blockId
 * @desc    Update an existing block by its ID
 * @access  Private (block ownership checked in service layer)
 */
router.put('/:blockId', validate(updateBlockSchema), blockController.updateBlock);

/**
 * @route   DELETE /api/v1/blocks/:blockId
 * @desc    Delete a block by its ID
 * @access  Private (block ownership checked in service layer)
 */
router.delete('/:blockId', blockController.deleteBlock);


export default router;
