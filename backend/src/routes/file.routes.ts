import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import * as fileController from '../controllers/file.controller.js';
import { authorizeRepo } from '../middleware/authorize.js';
import { AppError } from '../helpers/AppError.js';

// mergeParams exposes :repositoryId from the /repositories/:repositoryId/files mount
const router = express.Router({ mergeParams: true });

// CORS, body parsing, and authentication are handled globally in server.ts.

/**
 * Forces browsers to download file responses instead of rendering them, and disables MIME sniffing,
 * so an uploaded file can never execute as active content on the app's origin.
 */
export function forceDownload(_req: Request, res: Response, next: NextFunction): void {
	res.setHeader('Content-Disposition', 'attachment');
	res.setHeader('X-Content-Type-Options', 'nosniff');
	next();
}
router.use(forceDownload);

// SVG is deliberately excluded: it can carry script and would run as same-origin active content when opened
/** Allowed MIME types for file uploads — common document and image formats. */
export const allowedFileMimes = [
	'image/png', 'image/jpeg', 'image/gif', 'image/webp',
	'application/pdf', 'text/plain', 'text/csv', 'application/json',
	// Office formats (xlsx, docx)
	'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
];

// Setup multer for file uploads in memory with MIME type restriction
const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB limit
	fileFilter: (_req, file, cb) => {
		if (allowedFileMimes.includes(file.mimetype))
			cb(null, true);
		else
			cb(new AppError('File type not allowed', 400));
	}
});

// Authorization: all file operations require repo-level access
const canRead = authorizeRepo('repositoryId');
const canEdit = authorizeRepo('repositoryId', { requireEdit: true });

// --- File Routes ---

/**
 * @route   POST /api/v1/repositories/:repositoryId/files
 * @desc    Upload a new file to a repository
 * @access  Private (repo editor)
 */
router.post('/', canEdit, upload.single('file'), fileController.fileUpload);

/**
 * @route   GET /api/v1/repositories/:repositoryId/files
 * @desc    Get a list of all files for a repository
 * @access  Private (repo member)
 */
router.get('/', canRead, fileController.getFileList);

/**
 * @route   DELETE /api/v1/repositories/:repositoryId/files/:fileId
 * @desc    Delete a specific file from a repository
 * @access  Private (repo editor)
 */
router.delete('/:fileId', canEdit, fileController.deleteFile);


export default router;
