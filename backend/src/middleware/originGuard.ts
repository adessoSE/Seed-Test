import { type Request, type Response, type NextFunction } from 'express';
import { AppError } from '../helpers/AppError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Default frontend origin when FRONTEND_URL is unset (Angular dev server). */
export const DEFAULT_FRONTEND_ORIGIN = 'http://localhost:4200';

/**
 * CSRF defence in depth on top of SameSite cookies: rejects state-changing requests that carry an
 * Origin header other than the configured frontend. Requests without Origin (server-to-server,
 * CI curl) pass, because browsers always send Origin on cross-origin writes.
 * @param frontendUrl configured frontend origin; a trailing slash is ignored.
 * @returns Express middleware; forwards a 403 AppError on a foreign origin.
 */
export function originGuard(frontendUrl: string | undefined) {
	const allowed = (frontendUrl ?? DEFAULT_FRONTEND_ORIGIN).replace(/\/+$/, '');
	return (req: Request, _res: Response, next: NextFunction): void => {
		const origin = req.headers.origin;
		if (SAFE_METHODS.has(req.method) || origin === undefined || origin === allowed)
			return next();
		next(new AppError('Origin not allowed', 403));
	};
}
