import { describe, it, expect, vi } from 'vitest';
import { originGuard } from './originGuard.js';

function run(method: string, origin: string | undefined, url?: string) {
	const next = vi.fn();
	originGuard(url)({ method, headers: { origin } } as never, {} as never, next);
	return next;
}

describe('originGuard', () => {
	it('rejects a write from a foreign origin with 403', () => {
		const next = run('POST', 'https://evil.example');
		expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 403 });
	});

	it('passes a write from the configured origin, ignoring a trailing slash in the config', () => {
		expect(run('POST', 'https://app.example', 'https://app.example/')).toHaveBeenCalledWith();
	});

	it('passes writes without an Origin header', () => {
		expect(run('DELETE', undefined)).toHaveBeenCalledWith();
	});

	it('passes safe methods from any origin', () => {
		expect(run('GET', 'https://evil.example')).toHaveBeenCalledWith();
		expect(run('OPTIONS', 'https://evil.example')).toHaveBeenCalledWith();
	});

	it('defaults to the Angular dev origin when FRONTEND_URL is unset', () => {
		expect(run('PUT', 'http://localhost:4200')).toHaveBeenCalledWith();
		expect(run('PUT', 'http://localhost:4201').mock.calls[0][0]).toBeDefined();
	});
});
