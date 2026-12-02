import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import path from 'node:path';
import * as repositoryController from '../controllers/repository.controller.js';
import * as storyController from '../controllers/story.controller.js';
import { authorizeRepo } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../helpers/AppError.js';
import { createRepositorySchema, updateSettingsSchema, transferOwnerSchema } from '@seed-test/shared/schemas/repository.schemas.js';
import { updateStoryOrderSchema } from '@seed-test/shared/schemas/story.schemas.js';

const router = express.Router();

// CORS, body parsing, and authentication are handled globally in server.ts.

// Setup multer for archive imports in memory with file type restriction
const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB limit
	fileFilter: (_req, file, cb) => {
		const allowedMimes = ['application/zip', 'application/x-zip-compressed'];
		const ext = path.extname(file.originalname).toLowerCase();
		// Allow .zip by MIME type, or .seed by extension (transmitted as application/octet-stream)
		if (allowedMimes.includes(file.mimetype) || (ext === '.seed' && file.mimetype === 'application/octet-stream'))
			cb(null, true);
		else
			cb(new AppError('Only .zip and .seed files are allowed for import.', 400));
	}
});

// Authorization: repo-level access checked via authorizeRepo middleware.
const canRead = authorizeRepo('repositoryId');
const canEdit = authorizeRepo('repositoryId', { requireEdit: true });
const ownerOnly = authorizeRepo('repositoryId', { ownerOnly: true });
/** Import without a repositoryId query creates a new repository; with one it overwrites that repository, so it needs edit rights. */
const canEditImportQuery = authorizeRepo('repositoryId', { requireEdit: true, source: 'query' });
/** Conditional auth for archive import — only enforces repo auth when overwriting an existing repository. */
const canImport = async (req: Request, res: Response, next: NextFunction) => {
	if (req.query.repositoryId)
		return canEditImportQuery(req, res, next);
	next();
};

// Static routes MUST be defined before dynamic /:repositoryId routes.

// --- Repository Management Routes ---

/**
 * @route   GET /api/v1/repositories
 * @desc    Get all repositories for the logged-in user
 * @access  Private
 */
router.get('/', repositoryController.getRepositories);

/**
 * @route   POST /api/v1/repositories
 * @desc    Create a new repository
 * @access  Private
 */
router.post('/', validate(createRepositorySchema), repositoryController.createRepository);

/**
 * @route   POST /api/v1/repositories/imports
 * @desc    Import a project archive; with ?repositoryId= it overwrites that repository
 * @access  Private (repo editor when repositoryId is given)
 */
router.post('/imports', canImport, upload.single('file'), storyController.importProjectArchive);

/**
 * @route   GET /api/v1/repositories/:repositoryId/settings
 * @desc    Get global settings for a repository
 * @access  Private (repo member)
 */
router.get('/:repositoryId/settings', canRead, repositoryController.getRepositorySettings);

/**
 * @route   GET /api/v1/repositories/:repositoryId/ai-config
 * @desc    Get AI config for a repository
 * @access  Private (repo member)
 */
router.get('/:repositoryId/ai-config', canRead, repositoryController.getRepositoryAiConfig);

/**
 * @route   PUT /api/v1/repositories/:repositoryId/settings
 * @desc    Update repository settings (name, global, ai)
 * @access  Private (repo editor)
 */
router.put('/:repositoryId/settings', canEdit, validate(updateSettingsSchema), repositoryController.updateRepositorySettings);

/**
 * @route   PUT /api/v1/repositories/:repositoryId/owner
 * @desc    Transfer ownership of a repository
 * @access  Private (owner only)
 */
router.put('/:repositoryId/owner', ownerOnly, validate(transferOwnerSchema), repositoryController.updateRepositoryOwner);

/**
 * @route   DELETE /api/v1/repositories/:repositoryId
 * @desc    Delete a repository
 * @access  Private (owner only)
 */
router.delete('/:repositoryId', ownerOnly, repositoryController.deleteRepository);

/**
 * @route   GET /api/v1/repositories/:repositoryId/feature-files
 * @desc    Download all feature files of a repository (optionally a version via ?version_id=)
 * @access  Private (repo member)
 */
router.get('/:repositoryId/feature-files', canRead, storyController.downloadProjectFeatures);

/**
 * @route   GET /api/v1/repositories/:repositoryId/export
 * @desc    Export a repository as a project archive
 * @access  Private (repo member)
 */
router.get('/:repositoryId/export', canRead, storyController.exportProjectArchive);

/**
 * @route   PUT /api/v1/repositories/:repositoryId/story-order
 * @desc    Update the story order of a repository
 * @access  Private (repo editor)
 */
router.put('/:repositoryId/story-order', canEdit, validate(updateStoryOrderSchema), storyController.updateStoryOrder);


export default router;
