import { type z } from '@seed-test/shared';
import { type Request, type Response, type NextFunction } from 'express';
import { logger } from '../logging.js';
import { AppError } from '../helpers/AppError.js';

/**
 * Creates Express middleware that validates req.body against a Zod schema.
 * Returns 400 with field-level errors on failure; replaces req.body with parsed data on success.
 */
export function validate<T extends z.ZodType>(schema: T) {
	return (req: Request, _res: Response, next: NextFunction): void => {
		const result = schema.safeParse(req.body);
		if (!result.success) {
			const issues = result.error.issues.map((i) => ({
				path: i.path.join('.'),
				message: i.message
			}));
			logger.warn(`Validation failed for ${req.method} ${req.originalUrl}: ${JSON.stringify(issues)}`);
			next(AppError.badRequest('Validation failed', 'VALIDATION_FAILED', { details: issues }));
			return;
		}
		// Replace body with parsed output (strips unknown keys, applies defaults/transforms)
		req.body = result.data;
		next();
	};
}
