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
import { Binary, ObjectId, type Db, type MongoClient } from 'mongodb';
import type { StartedMongoDBContainer } from '@testcontainers/mongodb';
import { createCipheriv, randomBytes, scryptSync } from 'node:crypto';
import {
	tryCreateClient,
	closeClient,
	clearCollections,
	COLLECTIONS,
	SKIP_MESSAGE
} from './setup.js';
import { getSchemaVersion, runMigrations } from '../database/migrate.js';
import { CURRENT_SCHEMA_VERSION, MIGRATIONS } from '../database/migrations/index.js';
import { ensureIndexes } from '../database/indexes.js';
import { decrypt } from '../helpers/cryptoHelper.js';

// Hoisted above the imports: config is validated lazily on the first encrypt()/decrypt() call, and a failed validation
// exits the process. The values are placeholders; nothing here connects to a real database.
const envBackup = vi.hoisted(() => {
	const backup = { ENCRYPTION_SECRET: process.env.ENCRYPTION_SECRET, DATABASE_URI: process.env.DATABASE_URI };
	process.env.ENCRYPTION_SECRET = 'a'.repeat(64);
	process.env.DATABASE_URI = 'mongodb://itest-unused/Seed';
	return backup;
});

/** Restores one environment variable; an originally unset variable is removed again. */
function restoreEnv(name: string, value: string | undefined): void {
	if (value === undefined)
		delete process.env[name];
	else
		process.env[name] = value;
}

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
		COLLECTIONS.Meta,
		COLLECTIONS.User,
		COLLECTIONS.CustomBlocks
	]);
});

afterAll(async () => {
	await closeClient(client, container);
	restoreEnv('ENCRYPTION_SECRET', envBackup.ENCRYPTION_SECRET);
	restoreEnv('DATABASE_URI', envBackup.DATABASE_URI);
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
				stepDefinitions: { given: [], when: [], then: [], example: [{ name: 'ex1' }] }, // NOSONAR typescript:S7739 Gherkin step key, not a thenable
				multipleScenarios: []
			},
			{
				scenario_id: 2,
				name: 'With nulls',
				stepDefinitions: { given: [], when: [], then: [] }, // NOSONAR typescript:S7739 Gherkin step key, not a thenable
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

it('ensureIndexes creates the unique user e-mail index and the repoType index', async () => {
	checkSkipped();

	await ensureIndexes(db!);

	const userIndexes = await db!.collection(COLLECTIONS.User).indexes();
	expect(userIndexes.find(index => index.name === 'email_1')).toMatchObject({ unique: true });
	const repoIndexes = await db!.collection(COLLECTIONS.Repositories).indexes();
	expect(repoIndexes.find(index => index.name === 'repoType_1')).toBeDefined();
});

describe('migrations 002-004 on 1.x data', () => {
	const LEGACY_JIRA_SECRET = 'itest-jira-secret';
	const LEGACY_JIRA_SALT = 'itest-jira-salt';
	let savedJiraSecret: string | undefined;
	let savedJiraSalt: string | undefined;

	beforeEach(() => {
		savedJiraSecret = process.env.JIRA_SECRET;
		savedJiraSalt = process.env.JIRA_SALT;
		process.env.JIRA_SECRET = LEGACY_JIRA_SECRET;
		process.env.JIRA_SALT = LEGACY_JIRA_SALT;
	});

	afterEach(() => {
		restoreEnv('JIRA_SECRET', savedJiraSecret);
		restoreEnv('JIRA_SALT', savedJiraSalt);
	});

	/** Encrypts the way 1.x jiraEncryptPassword did: AES-256-CCM, 13-byte nonce, 16-byte tag, no AAD. */
	function encryptLegacyJiraPassword(clear: string): { password: Binary; nonce: Binary; tag: Binary } {
		const key = scryptSync(LEGACY_JIRA_SECRET, LEGACY_JIRA_SALT, 32);
		const nonce = randomBytes(13);
		const cipher = createCipheriv('aes-256-ccm', key, nonce, { authTagLength: 16 });
		const ciphertext = Buffer.concat([cipher.update(clear, 'utf8'), cipher.final()]);
		return { password: new Binary(ciphertext), nonce: new Binary(nonce), tag: new Binary(cipher.getAuthTag()) };
	}

	/** Inserts a user whose `jira` sub-document uses the 1.x PascalCase field names. */
	async function seedLegacyJiraUser(database: Db, clear: string): Promise<ObjectId> {
		const { password, nonce, tag } = encryptLegacyJiraPassword(clear);
		const result = await database.collection(COLLECTIONS.User).insertOne({
			email: 'jira-user@test.de',
			password: '$2b$10$dummyhash',
			jira: {
				AccountName: 'jira-account',
				Host: 'jira.example.test',
				AuthMethod: 'basic',
				Password: password,
				Password_Nonce: nonce,
				Password_Tag: tag
			}
		});
		return result.insertedId;
	}

	it('renames Jira fields, re-encrypts the password under GCM and strips the block repository copies', async () => {
		checkSkipped();
		const userId = await seedLegacyJiraUser(db!, 'clear-secret');
		const repositoryId = new ObjectId();
		const blockId = (await db!.collection(COLLECTIONS.CustomBlocks).insertOne({
			name: 'Block',
			repository: 'Old project name',
			source: 'db',
			repositoryId
		})).insertedId;

		const version = await runMigrations(db!);

		expect(version).toBe(CURRENT_SCHEMA_VERSION);
		const user = await db!.collection(COLLECTIONS.User).findOne({ _id: userId });
		expect(user!.jira.accountName).toBe('jira-account');
		expect(user!.jira.host).toBe('jira.example.test');
		expect(user!.jira.authMethod).toBe('basic');
		expect(user!.jira.AccountName).toBeUndefined();
		expect(user!.jira.passwordNonce).toBeUndefined();
		expect(user!.jira.passwordTag).toBeUndefined();
		expect(decrypt(user!.jira.password, userId.toHexString())).toBe('clear-secret');

		const block = await db!.collection(COLLECTIONS.CustomBlocks).findOne({ _id: blockId });
		expect(block!.repository).toBeUndefined();
		expect(block!.source).toBeUndefined();
		expect(block!.repositoryId).toEqual(repositoryId);
	});

	it('a second runMigrations changes neither the user nor the block', async () => {
		checkSkipped();
		const userId = await seedLegacyJiraUser(db!, 'clear-secret');
		await runMigrations(db!);
		const userAfterFirst = await db!.collection(COLLECTIONS.User).findOne({ _id: userId });

		await runMigrations(db!);

		expect(await db!.collection(COLLECTIONS.User).findOne({ _id: userId })).toEqual(userAfterFirst);
		const meta = await db!.collection(COLLECTIONS.Meta).findOne({ _id: 'schema' });
		expect(meta!.history).toHaveLength(MIGRATIONS.length);
	});

	it('refuses to start without JIRA_SECRET while a legacy Jira password exists and leaves the data untouched', async () => {
		checkSkipped();
		const userId = await seedLegacyJiraUser(db!, 'clear-secret');
		delete process.env.JIRA_SECRET;

		await expect(runMigrations(db!)).rejects.toThrow(/JIRA_SECRET/);

		// Migrations 001-003 ran before 004 failed, so the stamp stops at 3 and the 1.x password is still readable
		expect(await getSchemaVersion(db!)).toBe(3);
		const user = await db!.collection(COLLECTIONS.User).findOne({ _id: userId });
		expect(user!.jira.passwordNonce).toBeDefined();
		expect(user!.jira.passwordTag).toBeDefined();
		expect(user!.jira.password).toBeInstanceOf(Binary);
	});
});
