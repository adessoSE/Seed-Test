import { type Db, type MongoClient } from 'mongodb';
import { getConnection } from './DbConnector.js';

/** Database name used when DATABASE_URI has no path (the only name 1.x ever used). */
export const DEFAULT_DB_NAME = 'Seed';

/**
 * Reads the database name from the path of a MongoDB connection string.
 * @param uri Connection string, defaults to DATABASE_URI.
 * @returns The path segment, or `Seed` when the URI names no database.
 */
export function getDatabaseName(uri: string | undefined = process.env.DATABASE_URI): string {
	const path = /^mongodb(?:\+srv)?:\/\/[^/?]*\/([^?]*)/.exec(uri ?? '')?.[1];
	return path ? decodeURIComponent(path) : DEFAULT_DB_NAME;
}

/**
 * The one place services obtain a `Db`. Pass `client` when running inside a transaction: the caller must still pass
 * `{ session }` on each operation, because `client.db(name, session)` does not bind the session (the second argument is
 * `DbOptions`, not a session).
 * @param client Transaction client; omit to use the shared connection.
 * @returns The database handle.
 */
export function dbFor(client?: MongoClient | null): Db {
	return client ? client.db(getDatabaseName()) : getConnection();
}
