import rateLimit from 'express-rate-limit';

/**
 * Builds a limiter with the same window and budget for every call. Each call creates its own store,
 * so limiters built here do not share a counter.
 * Every route that checks credentials (login, script and sanity runs, password reset) must use one.
 */
export function createAuthLimiter() {
	return rateLimit({
		windowMs: 15 * 60 * 1000, // 15 minutes
		max: 20, // max 20 attempts per window
		standardHeaders: true,
		legacyHeaders: false,
		message: { error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' },
		// Express 5 can yield undefined req.ip on destroyed connections
		validate: { ip: false }
	});
}
