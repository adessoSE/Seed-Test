import { type Db } from 'mongodb';

/**
 * One ordered, forward-only data migration. `up` must be idempotent: a crash between the data change and the
 * `schemaVersion` stamp makes the next start run the same migration again.
 */
export interface Migration {
	/** Strictly increasing integer; equals the `schemaVersion` stored once this migration has run. */
	id: number;
	/** Short kebab-case description, kept in the `_meta` history. */
	name: string;
	/**
	 * Applies the change to the database.
	 * @param db The application database.
	 * @param log Writes one progress line.
	 */
	up(db: Db, log: (message: string) => void): Promise<void>;
}
