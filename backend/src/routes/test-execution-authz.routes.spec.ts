// Regression guard for the test-execution side doors (IDOR): every route that starts a test run must
// reject a user who is neither owner nor member of the target repository, before any controller runs.

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { errorHandler } from '../middleware/errorHandler.js';

const OWNER_ID = '507f1f77bcf86cd799439011';
const STRANGER_ID = '507f1f77bcf86cd799439099';
const REPO_ID = '507f1f77bcf86cd799439012';
const GROUP_ID = '507f1f77bcf86cd799439013';
const STORY_ID = '507f1f77bcf86cd799439014';

const mocks = vi.hoisted(() => ({
	user: { _id: '507f1f77bcf86cd799439099', email: 'stranger@seed.de' },
	controller: vi.fn((_req: unknown, res: { json: (b: unknown) => void }) => res.json({ ran: true })),
	getOneRepositoryById: vi.fn(),
	getRepoByStoryId: vi.fn(),
	getWorkgroup: vi.fn()
}));

// Passport: authentication always succeeds as the stranger, so only the authorization step is under test
vi.mock('passport', () => {
	const authenticate = (_strategy: string, a: unknown, b?: unknown) => {
		const callback = (typeof a === 'function' ? a : b) as (e: unknown, u: unknown) => void;
		return () => callback(null, mocks.user);
	};
	return { default: { authenticate } };
});
vi.mock('../passport-config.js', () => ({ default: vi.fn() }));
vi.mock('../services/user.service.js', () => ({ getUserByEmail: vi.fn(), getUserById: vi.fn() }));
vi.mock('../services/repository.service.js', () => ({
	getOneRepositoryById: mocks.getOneRepositoryById,
	getRepoByStoryId: mocks.getRepoByStoryId
}));
vi.mock('../services/workgroup.service.js', () => ({ getWorkgroup: mocks.getWorkgroup }));
vi.mock('../services/report.service.js', () => ({}));
vi.mock('../services/story.service.js', () => ({}));
vi.mock('../logging.js', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../controllers/script.controller.js', () => ({ runGroupViaScript: mocks.controller, runFeatureViaScript: mocks.controller }));
vi.mock('../controllers/sanity.controller.js', () => ({ runSanityTest: mocks.controller }));
vi.mock('../controllers/testExecution.controller.js', () => ({
	runFeature: mocks.controller,
	runScenario: mocks.controller,
	runGroup: mocks.controller,
	runTempGroup: mocks.controller
}));

import scriptRouter from './script.routes.js';
import sanityRouter from './sanity.routes.js';
import testExecutionRouter from './testExecution.routes.js';

let server: Server;
let base: string;

beforeAll(async () => {
	const app = express();
	app.use(express.json());
	// Stand-ins for the session machinery the script router uses after login
	app.use((req, _res, next) => {
		(req as unknown as Record<string, unknown>).session = { regenerate: (cb: () => void) => cb(), cookie: {} };
		(req as unknown as Record<string, unknown>).logIn = (_u: unknown, cb: () => void) => cb();
		(req as unknown as Record<string, unknown>).user = mocks.user;
		next();
	});
	app.use('/script', scriptRouter);
	app.use('/sanity', sanityRouter);
	app.use('/execute', testExecutionRouter);
	app.use(errorHandler);
	server = app.listen(0);
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => { server.close(); });

beforeEach(() => {
	mocks.controller.mockClear();
	mocks.user = { _id: STRANGER_ID, email: 'stranger@seed.de' };
	mocks.getOneRepositoryById.mockResolvedValue({ _id: REPO_ID, owner: OWNER_ID });
	mocks.getRepoByStoryId.mockResolvedValue({ _id: REPO_ID, owner: OWNER_ID });
	// No workgroup: the stranger is neither owner nor member
	mocks.getWorkgroup.mockResolvedValue(null);
});

const credentials = { email: 'stranger@seed.de', password: 'pw' };
const runBody = { repositoryId: REPO_ID };

const routes: Array<[string, string, Record<string, unknown>]> = [
	['/script/Group', 'POST /script/Group', { ...credentials, repoID: REPO_ID, groupID: GROUP_ID }],
	[`/script/Feature/${STORY_ID}`, 'POST /script/Feature/:issueID', { ...credentials, repositoryId: REPO_ID }],
	[`/sanity/test/${REPO_ID}/${GROUP_ID}`, 'POST /sanity/test/:repoID/:groupID', credentials],
	[`/execute/Feature/${STORY_ID}`, 'POST /execute/Feature/:issueID', runBody],
	[`/execute/Scenario/${STORY_ID}/1`, 'POST /execute/Scenario/:issueID/:scenarioId', runBody],
	[`/execute/Group/${REPO_ID}/${GROUP_ID}`, 'POST /execute/Group/:repoID/:groupID', {}],
	['/execute/TempGroup', 'POST /execute/TempGroup', { repositoryId: REPO_ID, group: { storyIds: [STORY_ID] } }]
];

describe('test-execution routes reject non-members', () => {
	it.each(routes)('%s -> 403 and no controller call (%s)', async (path, _label, body) => {
		const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
		expect(res.status).toBe(403);
		expect(mocks.controller).not.toHaveBeenCalled();
	});

	it.each(routes)('%s -> controller runs for the repository owner (%s)', async (path, _label, body) => {
		mocks.user = { _id: OWNER_ID, email: 'owner@seed.de' };
		const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
		expect(res.status).toBe(200);
		expect(mocks.controller).toHaveBeenCalledTimes(1);
	});
});

// Regression: script and sanity check a password from the body and had no login limiter
describe('credential routes are rate limited', () => {
	it.each(routes.slice(0, 3))('%s answers 429 after repeated attempts (%s)', async (path, _label, body) => {
		const statuses: number[] = [];
		for (let i = 0; i < 25; i++) {
			const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
			statuses.push(res.status);
		}
		expect(statuses).toContain(429);
	});
});
