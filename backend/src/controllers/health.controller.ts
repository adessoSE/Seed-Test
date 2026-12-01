import { type Request, type Response } from 'express';
import { getConnection } from '../database/DbConnector.js';
import { logger } from '../logging.js';

// Short enough that container probes (curl -f, 5s timeout) get an answer instead of timing out
const PING_TIMEOUT_MS = 2000;

/**
 * Liveness plus database reachability probe for container healthchecks.
 * Side effects: one MongoDB ping per call.
 * @returns 200 `{status:'ok'}` when MongoDB answers, 503 `{status:'error'}` otherwise.
 */
export async function health(_req: Request, res: Response): Promise<void> {
	try {
		// CASE 1: the ping must answer within the timeout, otherwise the stack is not usable
		await getConnection().command({ ping: 1 }, { timeoutMS: PING_TIMEOUT_MS });
		res.status(200).json({ status: 'ok' });
	} catch (error) {
		// CASE 2: no connection, driver error or timeout
		logger.warn(`Health check failed: ${error instanceof Error ? error.message : String(error)}`);
		res.status(503).json({ status: 'error' });
	}
}
