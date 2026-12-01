import { type Migration } from './types.js';
import { migration001 } from './001-scenario-cleanup.js';

/**
 * All migrations in application order. Append only; never edit or reorder a released migration.
 * The last entry's id is the `schemaVersion` this build expects.
 */
export const MIGRATIONS: readonly Migration[] = [
	migration001
];

/** Schema version this build produces and requires. */
export const CURRENT_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].id;
