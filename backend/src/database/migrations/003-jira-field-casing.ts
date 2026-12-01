import { COLLECTIONS } from '../collections.js';
import { type Migration } from './types.js';

/**
 * Migration 003: the `jira` sub-document of a user uses camelCase like every other user field
 * (`AccountName` -> `accountName`, `Host` -> `host`, `AuthMethod` -> `authMethod`, `Password` -> `password`,
 * `Password_Nonce` -> `passwordNonce`, `Password_Tag` -> `passwordTag`).
 * $rename skips fields that are absent, so a rerun is a no-op.
 */
export const migration003: Migration = {
	id: 3,
	name: 'jira-field-casing',
	async up(db, log) {
		const result = await db.collection(COLLECTIONS.User).updateMany(
			{ jira: { $exists: true } },
			{
				$rename: {
					'jira.AccountName': 'jira.accountName',
					'jira.Host': 'jira.host',
					'jira.AuthMethod': 'jira.authMethod',
					'jira.Password': 'jira.password',
					'jira.Password_Nonce': 'jira.passwordNonce',
					'jira.Password_Tag': 'jira.passwordTag'
				}
			}
		);
		log(`${result.modifiedCount} users updated`);
	}
};
