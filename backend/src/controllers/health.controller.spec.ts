import { describe, it, expect, vi, beforeEach } from 'vitest';
import { type Request, type Response } from 'express';

const { command, getConnection } = vi.hoisted(() => {
	const command = vi.fn();
	return { command, getConnection: vi.fn(() => ({ command })) };
});

vi.mock('../database/DbConnector', () => ({ getConnection }));
vi.mock('../logging', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { health } from './health.controller.js';

function createRes() {
	const res = { status: vi.fn(), json: vi.fn() };
	res.status.mockReturnValue(res);
	return res;
}

describe('health', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('returns 200 {status:ok} when MongoDB answers the ping', async () => {
		command.mockResolvedValue({ ok: 1 });
		const res = createRes();
		await health({} as Request, res as unknown as Response);
		expect(command).toHaveBeenCalledWith({ ping: 1 }, expect.objectContaining({ timeoutMS: expect.any(Number) }));
		expect(res.status).toHaveBeenCalledWith(200);
		expect(res.json).toHaveBeenCalledWith({ status: 'ok' });
	});

	it('returns 503 {status:error} when the ping fails', async () => {
		command.mockRejectedValue(new Error('timeout'));
		const res = createRes();
		await health({} as Request, res as unknown as Response);
		expect(res.status).toHaveBeenCalledWith(503);
		expect(res.json).toHaveBeenCalledWith({ status: 'error' });
	});

	it('returns 503 when no connection exists yet', async () => {
		getConnection.mockImplementationOnce(() => { throw new Error('not established'); });
		const res = createRes();
		await health({} as Request, res as unknown as Response);
		expect(res.status).toHaveBeenCalledWith(503);
	});
});
