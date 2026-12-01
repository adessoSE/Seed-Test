import { type Migration } from './types.js';
import { migration001 } from './001-scenario-cleanup.js';
import { migration002 } from './002-block-repository-reference.js';
import { migration003 } from './003-jira-field-casing.js';
import { migration004 } from './004-jira-password-gcm.js';

/**
 * All migrations in application order. Append only; never edit or reorder a released migration.
 * The last entry's id is the `schemaVersion` this build expects.
 */
export const MIGRATIONS: readonly Migration[] = [
	migration001,
	migration002,
	migration003,
	migration004
];

/** Schema version this build produces and requires. */
export const CURRENT_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].id;
