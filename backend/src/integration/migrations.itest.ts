/**
 * Integration tests for the startup migrator — runs runMigrations against a real MongoDB (Testcontainers).
 *
 * The unit tests use an in-memory fake Db, so they never exercise:
 *   - Whether a 1.x-shaped story is cleaned by migration 001 on the real driver
 *   - Whether the `_meta` schema stamp and history are written with real upserts and $push
 *   - Whether two instances starting at the same time apply each migration only once
 *
 * DbConnector is mocked for the same reason as cascade-delete.itest.ts: any service this file reaches resolves to
 * the Testcontainers database.
 */
import type { Db, MongoClient, ObjectId } from 'mongodb';
import type { StartedMongoDBContainer } from '@testcontainers/mongodb';
import {
	tryCreateClient,
	closeClient,
	clearCollections,
	COLLECTIONS,
	SKIP_MESSAGE
} from './setup.js';
import { runMigrations } from '../database/migrate.js';
import { CURRENT_SCHEMA_VERSION, MIGRATIONS } from '../database/migrations/index.js';

let container: StartedMongoDBContainer | null = null;
let client: MongoClient | null = null;
let db: Db | null = null;
let _testDb: Db | null = null; // Module-level — DbConnector mock reads from this
let skipTests = false;

// Mock DbConnector so that service calls resolve to the Testcontainers database
vi.mock('../database/DbConnector.js', () => ({
	getConnection: () => {
		if (!_testDb) throw new Error('Test DB not initialised');
		return _testDb;
	},
	establishConnection: vi.fn(async () => {
		if (!client) throw new Error('Test client not initialised');
		return client;
	}),
	closeConnection: vi.fn()
}));

beforeAll(async () => {
	const setup = await tryCreateClient();
	if (!setup) {
		skipTests = true;
		return;
	}
	container = setup.container;
	client = setup.client;
	db = setup.db;
	_testDb = db;
});

beforeEach(async () => {
	if (skipTests || !db)
		return;

	await clearCollections(db, [
		COLLECTIONS.Stories,
		COLLECTIONS.Meta
	]);
});

afterAll(async () => {
	await closeClient(client, container);
});

function checkSkipped(): void {
	if (skipTests)
		throw new Error(SKIP_MESSAGE);
}

/** Inserts a story in the 1.x shape: legacy `example` rows plus null entries in `multipleScenarios`. */
async function seedLegacyStory(database: Db): Promise<ObjectId> {
	const result = await database.collection(COLLECTIONS.Stories).insertOne({
		name: 'Legacy story',
		scenarios: [
			{
				scenario_id: 1,
				name: 'Migrated',
				stepDefinitions: { given: [], when: [], then: [], example: [{ name: 'ex1' }] },
				multipleScenarios: []
			},
			{
				scenario_id: 2,
				name: 'With nulls',
				stepDefinitions: { given: [], when: [], then: [] },
				multipleScenarios: [null, { name: 'kept' }]
			}
		]
	});
	return result.insertedId;
}

// ──────────────────────────────────────────────
// Migration 001 on real data
// ──────────────────────────────────────────────

it('runMigrations cleans a 1.x-shaped story and stamps the schema version', async () => {
	checkSkipped();
	const storyId = await seedLegacyStory(db!);

	const version = await runMigrations(db!);

	expect(version).toBe(CURRENT_SCHEMA_VERSION);
	const story = await db!.collection(COLLECTIONS.Stories).findOne({ _id: storyId });
	const [migrated, withNulls] = story!.scenarios;
	expect(migrated.multipleScenarios).toEqual([{ name: 'ex1' }]);
	expect(migrated.stepDefinitions.example).toBeUndefined();
	expect(withNulls.multipleScenarios).toEqual([{ name: 'kept' }]);

	const meta = await db!.collection(COLLECTIONS.Meta).findOne({ _id: 'schema' });
	expect(meta!.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
});

it('a second runMigrations is a no-op and does not extend the history', async () => {
	checkSkipped();
	await seedLegacyStory(db!);
	await runMigrations(db!);

	const version = await runMigrations(db!);

	expect(version).toBe(CURRENT_SCHEMA_VERSION);
	const meta = await db!.collection(COLLECTIONS.Meta).findOne({ _id: 'schema' });
	expect(meta!.history).toHaveLength(MIGRATIONS.length);
});

it('runMigrations rejects a database stamped with a newer schemaVersion', async () => {
	checkSkipped();
	await db!.collection(COLLECTIONS.Meta).insertOne({ _id: 'schema', schemaVersion: CURRENT_SCHEMA_VERSION + 1 });

	await expect(runMigrations(db!)).rejects.toThrow(/newer/);
});

it('two concurrent runMigrations both resolve and clean the story once', async () => {
	checkSkipped();
	const storyId = await seedLegacyStory(db!);

	const results = await Promise.all([
		runMigrations(db!, { pollMs: 10 }),
		runMigrations(db!, { pollMs: 10 })
	]);

	expect(results).toEqual([CURRENT_SCHEMA_VERSION, CURRENT_SCHEMA_VERSION]);
	const story = await db!.collection(COLLECTIONS.Stories).findOne({ _id: storyId });
	expect(story!.scenarios[0].multipleScenarios).toEqual([{ name: 'ex1' }]);
	const meta = await db!.collection(COLLECTIONS.Meta).findOne({ _id: 'schema' });
	expect(meta!.history).toHaveLength(MIGRATIONS.length);
	expect(await db!.collection(COLLECTIONS.Meta).countDocuments({ _id: 'migration-lock' })).toBe(0);
});
