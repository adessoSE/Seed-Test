// src/database/migrate.spec.ts

import { describe, it, expect, vi } from 'vitest';
import { MongoServerError, type Db } from 'mongodb';
import { runMigrations } from './migrate.js';
import { type Migration } from './migrations/types.js';

/** Matches a document against the filter subset the migrator uses: equality, plus `$lt` on dates. */
function matches(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
	return Object.entries(filter).every(([key, expected]) => {
		const actual = doc[key];
		if (expected && typeof expected === 'object' && '$lt' in expected)
			return (actual as Date).getTime() < (expected as { $lt: Date }).$lt.getTime();
		return actual instanceof Date ? actual.getTime() === (expected as Date).getTime() : actual === expected;
	});
}

/** In-memory collection keyed by `_id`, with only the operators the migrator calls. */
class FakeCollection {
	readonly docs = new Map<unknown, Record<string, unknown>>();

	async findOne(filter: Record<string, unknown>) {
		return [...this.docs.values()].find(doc => matches(doc, filter)) ?? null;
	}

	async insertOne(doc: Record<string, unknown>) {
		if (this.docs.has(doc._id))
			throw new MongoServerError({ message: 'E11000 duplicate key error', code: 11000 });
		this.docs.set(doc._id, { ...doc });
		return { insertedId: doc._id };
	}

	async findOneAndUpdate(filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) {
		const doc = await this.findOne(filter);
		if (!doc)
			return null;
		Object.assign(doc, update.$set);
		return doc;
	}

	async updateOne(filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $push?: Record<string, unknown> }, options?: { upsert?: boolean }) {
		let doc = await this.findOne(filter);
		if (!doc && options?.upsert) {
			doc = { _id: filter._id };
			this.docs.set(doc._id, doc);
		}
		if (!doc)
			return { matchedCount: 0 };
		Object.assign(doc, update.$set);
		for (const [field, value] of Object.entries(update.$push ?? {})) {
			const list = (doc[field] ?? []) as unknown[];
			list.push(value);
			doc[field] = list;
		}
		return { matchedCount: 1 };
	}

	async deleteOne(filter: Record<string, unknown>) {
		const doc = await this.findOne(filter);
		if (doc)
			this.docs.delete(doc._id);
		return { deletedCount: doc ? 1 : 0 };
	}
}

/** Builds a fake Db whose collections persist for the lifetime of one test. */
function createFakeDb() {
	const collections = new Map<string, FakeCollection>();
	const db = {
		collection: (name: string) => {
			if (!collections.has(name))
				collections.set(name, new FakeCollection());
			return collections.get(name)!;
		}
	};
	return { db: db as unknown as Db, collections };
}

/** Builds a migration whose `up` is a spy, so a test can check which migrations ran. */
function migration(id: number, up: Migration['up'] = async () => {}): Migration {
	return { id, name: `step-${id}`, up: vi.fn(up) };
}

const silent = () => {};

describe('runMigrations', () => {
	it('applies every migration in order on a fresh database and stamps the version', async () => {
		const { db, collections } = createFakeDb();
		const order: number[] = [];
		const migrations = [
			migration(1, async () => { order.push(1); }),
			migration(2, async () => { order.push(2); })
		];

		const version = await runMigrations(db, { migrations, pollMs: 1, log: silent });

		expect(version).toBe(2);
		expect(order).toEqual([1, 2]);
		const meta = collections.get('_meta')!;
		expect(meta.docs.get('schema')).toMatchObject({ schemaVersion: 2 });
		expect((meta.docs.get('schema')!.history as unknown[])).toHaveLength(2);
		expect(meta.docs.has('migration-lock')).toBe(false);
	});

	it('applies nothing on a second run', async () => {
		const { db } = createFakeDb();
		const migrations = [migration(1), migration(2)];
		await runMigrations(db, { migrations, pollMs: 1, log: silent });

		const version = await runMigrations(db, { migrations, pollMs: 1, log: silent });

		expect(version).toBe(2);
		expect(migrations[0].up).toHaveBeenCalledTimes(1);
		expect(migrations[1].up).toHaveBeenCalledTimes(1);
	});

	it('refuses a database stamped with a newer schemaVersion', async () => {
		const { db, collections } = createFakeDb();
		collections.set('_meta', new FakeCollection());
		collections.get('_meta')!.docs.set('schema', { _id: 'schema', schemaVersion: 5 });
		const migrations = [migration(1)];

		await expect(runMigrations(db, { migrations, pollMs: 1, log: silent })).rejects.toThrow(/newer/);
		expect(migrations[0].up).not.toHaveBeenCalled();
	});

	it('keeps the last good version and releases the lock when a migration throws', async () => {
		const { db, collections } = createFakeDb();
		const migrations = [
			migration(1),
			migration(2, async () => { throw new Error('boom'); })
		];

		await expect(runMigrations(db, { migrations, pollMs: 1, log: silent })).rejects.toThrow('boom');

		const meta = collections.get('_meta')!;
		expect(meta.docs.get('schema')).toMatchObject({ schemaVersion: 1 });
		expect(meta.docs.has('migration-lock')).toBe(false);
	});

	it('takes over a stale lock left by a crashed instance', async () => {
		const { db, collections } = createFakeDb();
		collections.set('_meta', new FakeCollection());
		collections.get('_meta')!.docs.set('migration-lock', { _id: 'migration-lock', owner: 'crashed', lockedAt: new Date(0) });
		const migrations = [migration(1)];

		const version = await runMigrations(db, { migrations, lockTtlMs: 1000, pollMs: 1, log: silent });

		expect(version).toBe(1);
		expect(migrations[0].up).toHaveBeenCalledTimes(1);
		expect(collections.get('_meta')!.docs.has('migration-lock')).toBe(false);
	});

	it('times out when another instance holds a fresh lock', async () => {
		const { db, collections } = createFakeDb();
		collections.set('_meta', new FakeCollection());
		// CASE: lockedAt is future-dated so the lock never reads as stale while the 20 ms deadline runs out.
		collections.get('_meta')!.docs.set('migration-lock', { _id: 'migration-lock', owner: 'other', lockedAt: new Date(Date.now() + 60_000) });
		const migrations = [migration(1)];

		await expect(runMigrations(db, { migrations, lockTtlMs: 20, pollMs: 1, log: silent })).rejects.toThrow(/Timed out/);
		expect(migrations[0].up).not.toHaveBeenCalled();
	});
});
