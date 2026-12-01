/** Options for preserving the original cause when wrapping errors. */
interface AppErrorOptions {
	cause?: unknown;
	details?: unknown;
}

/** Default machine-readable code for an HTTP status, used when an error carries none. */
export function defaultCodeForStatus(status: number): string {
	switch (status) {
		case 400: return 'BAD_REQUEST';
		case 401: return 'UNAUTHORIZED';
		case 403: return 'FORBIDDEN';
		case 404: return 'NOT_FOUND';
		case 409: return 'CONFLICT';
		case 413: return 'PAYLOAD_TOO_LARGE';
		case 429: return 'RATE_LIMITED';
		case 501: return 'NOT_IMPLEMENTED';
		case 502: return 'BAD_GATEWAY';
		default: return status >= 500 ? 'INTERNAL_ERROR' : 'ERROR';
	}
}

/**
 * Custom error class for operational errors with HTTP status codes.
 * Operational errors (validation failures, not-found, auth failures) are expected
 * and should return meaningful status codes. Programming errors remain generic 500s.
 */
export class AppError extends Error {
	readonly statusCode: number;
	readonly isOperational: boolean;
	readonly code: string;
	readonly details?: unknown;

	constructor(message: string, statusCode: number, code?: string, options?: AppErrorOptions) {
		super(message, { cause: options?.cause });
		this.statusCode = statusCode;
		this.isOperational = true;
		this.code = code ?? defaultCodeForStatus(statusCode);
		this.details = options?.details;
		Object.setPrototypeOf(this, AppError.prototype);
	}

	static badRequest(message: string, code?: string, options?: AppErrorOptions): AppError {
		return new AppError(message, 400, code, options);
	}

	static unauthorized(message: string, options?: AppErrorOptions & { code?: string }): AppError {
		return new AppError(message, 401, options?.code ?? 'UNAUTHORIZED', options);
	}

	static forbidden(message: string, options?: AppErrorOptions): AppError {
		return new AppError(message, 403, 'FORBIDDEN', options);
	}

	static notFound(message: string, options?: AppErrorOptions): AppError {
		return new AppError(message, 404, 'NOT_FOUND', options);
	}

	static conflict(message: string, options?: AppErrorOptions): AppError {
		return new AppError(message, 409, 'CONFLICT', options);
	}

	static badGateway(message: string, options?: AppErrorOptions): AppError {
		return new AppError(message, 502, 'BAD_GATEWAY', options);
	}

	static notImplemented(message: string, options?: AppErrorOptions): AppError {
		return new AppError(message, 501, 'NOT_IMPLEMENTED', options);
	}
}
