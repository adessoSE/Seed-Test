import { type Db } from 'mongodb';
import { setTimeout as sleep } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { COLLECTIONS } from './collections.js';
import { isDuplicateKeyError } from '../utils/mongo-errors.js';
import { MIGRATIONS } from './migrations/index.js';
import { type Migration } from './migrations/types.js';

const SCHEMA_DOC_ID = 'schema';
const LOCK_DOC_ID = 'migration-lock';

/** Tunables, overridable in tests. */
export interface MigrationOptions {
	/** Migrations to apply, in order. Defaults to the shipped list. */
	migrations?: readonly Migration[];
	/** A lock older than this is taken over (crashed instance). */
	lockTtlMs?: number;
	/** Delay between lock attempts while another instance migrates. */
	pollMs?: number;
	/** Progress output. */
	log?: (message: string) => void;
}

/**
 * Reads the stored schema version.
 * @param db The application database.
 * @returns The version, or 0 for a database that was never stamped (fresh, or written by 1.x).
 */
export async function getSchemaVersion(db: Db): Promise<number> {
	const doc = await db.collection<{ _id: string; schemaVersion: number }>(COLLECTIONS.Meta).findOne({ _id: SCHEMA_DOC_ID });
	return doc?.schemaVersion ?? 0;
}

/**
 * Refuses a database that a newer Seed-Test has already migrated: running old code on a newer shape would corrupt it.
 * @throws Error when the stored version is above the newest migration this build knows.
 */
function assertNotNewer(stored: number, latest: number): void {
	if (stored > latest)
		throw new Error(`Database schemaVersion ${stored} is newer than this Seed-Test build supports (${latest}). Upgrade the application; refusing to start.`);
}

/**
 * Takes the migration lock, waiting while another instance holds a fresh one.
 * @returns The owner token to pass to the release.
 * @throws Error when the lock stays held past `lockTtlMs`.
 */
async function acquireLock(db: Db, lockTtlMs: number, pollMs: number): Promise<string> {
	const meta = db.collection<{ _id: string; owner: string; lockedAt: Date }>(COLLECTIONS.Meta);
	const owner = randomUUID();
	const deadline = Date.now() + lockTtlMs;
	for (;;) {
		try {
			await meta.insertOne({ _id: LOCK_DOC_ID, owner, lockedAt: new Date() });
			return owner;
		} catch (error) {
			if (!isDuplicateKeyError(error))
				throw error;
		}
		// CASE 1: the holder crashed. A lock past its TTL is taken over atomically; only one contender matches the filter.
		const stolen = await meta.findOneAndUpdate(
			{ _id: LOCK_DOC_ID, lockedAt: { $lt: new Date(Date.now() - lockTtlMs) } },
			{ $set: { owner, lockedAt: new Date() } }
		);
		if (stolen)
			return owner;
		// CASE 2: another instance is migrating right now. Wait for it.
		if (Date.now() > deadline)
			throw new Error('Timed out waiting for the database migration lock held by another instance.');
		await sleep(pollMs);
	}
}

/**
 * Applies every pending migration once, in order, under a lock so parallel instances never run the same one.
 * Called at server startup before the app serves requests. Each migration is stamped into `_meta` after it succeeds,
 * so a failure leaves the version at the last good step and the next start resumes there.
 * @param db The application database.
 * @param options Overrides for tests.
 * @returns The schema version after the run.
 * @throws Error when the database is newer than the app, the lock times out, or a migration fails.
 */
export async function runMigrations(db: Db, options: MigrationOptions = {}): Promise<number> {
	const migrations = options.migrations ?? MIGRATIONS;
	const log = options.log ?? ((message: string) => console.log(`[migrate] ${message}`));
	const latest = migrations[migrations.length - 1]?.id ?? 0;

	assertNotNewer(await getSchemaVersion(db), latest);
	if (await getSchemaVersion(db) === latest)
		return latest;

	const owner = await acquireLock(db, options.lockTtlMs ?? 10 * 60_000, options.pollMs ?? 1000);
	try {
		// Re-read under the lock: the instance that held it before us may have finished everything
		let version = await getSchemaVersion(db);
		assertNotNewer(version, latest);
		const meta = db.collection<{ _id: string }>(COLLECTIONS.Meta);
		for (const migration of migrations.filter(m => m.id > version)) {
			log(`applying ${String(migration.id).padStart(3, '0')}-${migration.name}`);
			await migration.up(db, log);
			await meta.updateOne(
				{ _id: SCHEMA_DOC_ID },
				{
					$set: { schemaVersion: migration.id, updatedAt: new Date() },
					$push: { history: { id: migration.id, name: migration.name, appliedAt: new Date() } }
				},
				{ upsert: true }
			);
			version = migration.id;
		}
		return version;
	} finally {
		await db.collection<{ _id: string; owner: string }>(COLLECTIONS.Meta).deleteOne({ _id: LOCK_DOC_ID, owner });
	}
}
