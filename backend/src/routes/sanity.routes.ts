import express, { type Request, type Response, type NextFunction } from 'express';
import passport from 'passport';
import initializePassport from '../passport-config.js';
import * as userService from '../services/user.service.js';
import * as sanityController from '../controllers/sanity.controller.js';
import { AppError } from '../helpers/AppError.js';
import { validate } from '../middleware/validate.js';
import { createAuthLimiter } from '../middleware/authLimiter.js';
import { authorizeRepo } from '../middleware/authorize.js';
import { sanityTestSchema } from '@seed-test/shared/schemas/sanity.schemas.js';

const router = express.Router();

// This route checks a password from the body, so it needs the same brute-force protection as login
const authLimiter = createAuthLimiter();

// CORS, body parsing, and authentication are handled globally in server.ts.

// Initialize Passport for this route's session-less strategy
initializePassport(
	passport,
	userService.getUserByEmail,
	userService.getUserById
);

// --- Route Definition with Specific Authentication ---

/**
 * @route   POST /api/v1/sanity/repositories/:repositoryId/groups/:groupId/runs
 * @desc    Run a sanity test for a specific group (requires authentication)
 * @access  Private (Machine-to-Machine via specific passport strategy)
 */
router.post(
	'/repositories/:repositoryId/groups/:groupId/runs',
	authLimiter,
	validate(sanityTestSchema),
	// Apply the 'normal-local' strategy *without* session support for this route
	(req: Request, res: Response, next: NextFunction) => {
		(passport.authenticate as (strategy: string, options: Record<string, unknown>, callback: (err: unknown, user: Express.User | false, info: { message?: string } | undefined) => void) => (req: Request, res: Response, next: NextFunction) => void)('normal-local', { session: false }, (err: unknown, user: Express.User | false, info: { message?: string } | undefined) => {
			if (err)  return next(err); 
			if (!user) 
			// Authentication failed
				return next(AppError.unauthorized(info?.message ?? 'Authentication failed'));
            
			// Manually attach user to request if needed by the controller
			req.user = user;
			next(); // Proceed to the controller
		})(req, res, next);
	},
	// The CI account must own the repository or be an editing member; otherwise any registered user could run foreign groups
	authorizeRepo('repositoryId', { requireEdit: true }),
	// If authorization passes, proceed to the controller
	sanityController.runSanityTest
);

export default router;