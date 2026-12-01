import express, { type Request, type Response, type NextFunction } from 'express';
import passport from 'passport';
import initializePassport from '../passport-config.js';
import * as userService from '../services/user.service.js';
import * as scriptController from '../controllers/script.controller.js';
import { validate } from '../middleware/validate.js';
import { scriptGroupSchema, scriptFeatureSchema } from '@seed-test/shared/schemas/script.schemas.js';
import { AppError } from '../helpers/AppError.js';
import { createAuthLimiter } from '../middleware/authLimiter.js';
import { authorizeRepo, authorizeByStory } from '../middleware/authorize.js';

const router = express.Router();

// These routes check a password from the body, so they need the same brute-force protection as login
const authLimiter = createAuthLimiter();

// CORS, body parsing, and authentication are handled globally in server.ts.

// Initialize Passport for this router's specific needs (session-based)
initializePassport(
	passport,
	userService.getUserByEmail,
	userService.getUserById
);

// --- Custom Authentication Middleware for Script Routes ---
// This middleware handles the specific passport login flow for these routes.
// The authorization middleware runs after login (req.user only exists then) and before the controller:
// without it any registered user could execute any repository's tests by posting a foreign ID.
const authenticateAndProceed = (
	authorize: (req: Request, res: Response, next: NextFunction) => Promise<void>,
	controllerFunction: (req: Request, res: Response, next: NextFunction) => Promise<void>
) => {
	return (req: Request, res: Response, next: NextFunction) => {
		const reqBody = req.body as Record<string, unknown>;
		if (reqBody.email)
			reqBody.email = (reqBody.email as string).toLowerCase();

		// Authenticate using passport.authenticate with a custom callback
		(passport.authenticate as (strategy: string, callback: (error: unknown, user: Express.User | false, info: { message?: string } | undefined) => void) => (req: Request, res: Response, next: NextFunction) => void)('normal-local', (error: unknown, user: Express.User | false, info: { message?: string } | undefined) => {
			if (error)
				return next(error); // Pass errors to central handler

			if (!user)
				return next(AppError.unauthorized(info?.message ?? 'Authentication failed'));

			// Session fixation prevention — regenerate before establishing new identity
			req.session.regenerate((regenerateErr) => {
				if (regenerateErr) return next(regenerateErr);

				// Set extended session lifetime after regeneration so the new session inherits it
				if ((req.body as Record<string, unknown>).stayLoggedIn)
					req.session.cookie.maxAge = 86400000; // 10 days

				req.logIn(user, (loginErr) => {
					if (loginErr)
						return next(loginErr);

					// Authentication successful — void the async call to satisfy no-misused-promises
					void authorize(req, res, (authError?: unknown) => {
						if (authError) return next(authError);
						controllerFunction(req, res, next).catch((controllerError) => next(controllerError));
					});
				});
			});
		})(req, res, next); // Don't forget to invoke the middleware function returned by passport.authenticate
	};
};


// --- Route Definitions ---

/**
 * @route   POST /api/script/Group
 * @desc    Authenticates and runs tests for a specific group
 * @access  Private (Requires valid credentials in body)
 */
router.post('/Group', authLimiter, validate(scriptGroupSchema), authenticateAndProceed(authorizeRepo('repoID', { requireEdit: true, source: 'body' }), scriptController.runGroupViaScript));

/**
 * @route   POST /api/script/Feature/:issueID
 * @desc    Authenticates and runs tests for a specific feature
 * @access  Private (Requires valid credentials in body)
 */
router.post('/Feature/:issueID', authLimiter, validate(scriptFeatureSchema), authenticateAndProceed(authorizeByStory('issueID', { requireEdit: true }), scriptController.runFeatureViaScript));

export default router;