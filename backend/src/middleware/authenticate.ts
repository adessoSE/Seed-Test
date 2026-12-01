import { type Request, type Response, type NextFunction } from 'express';
import { logger } from '../logging.js';
import { AppError } from '../helpers/AppError.js';

/**
 * Middleware to check if the user is authenticated via Passport.
 * Returns 401 Unauthorized if no valid session exists.
 */
export const isAuthenticated = (req: Request, _res: Response, next: NextFunction) => {
	if (req.isAuthenticated())
		return next();

	logger.warn(`Authentication check failed for: ${req.method} ${req.originalUrl}`);
	next(AppError.unauthorized('Unauthorized: Please log in.'));
};
