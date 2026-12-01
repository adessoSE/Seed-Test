import { describe, it, expect, vi } from 'vitest';
import { allowedFileMimes, forceDownload } from './file.routes.js';

describe('file routes upload hardening', () => {
	it('does not allow SVG uploads (active content)', () => {
		expect(allowedFileMimes).not.toContain('image/svg+xml');
		expect(allowedFileMimes).toContain('image/png');
	});

	it('serves files as attachments with nosniff', () => {
		const res = { setHeader: vi.fn() };
		const next = vi.fn();
		forceDownload({} as never, res as never, next);
		expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', 'attachment');
		expect(res.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
		expect(next).toHaveBeenCalled();
	});
});
