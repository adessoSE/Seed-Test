import { scryptSync, createDecipheriv } from 'node:crypto';
import { type Binary } from 'mongodb';
import { COLLECTIONS } from '../collections.js';
import { encrypt } from '../../helpers/cryptoHelper.js';
import { type Migration } from './types.js';

/**
 * Decrypts a 1.x Jira password (AES-256-CCM, key = scrypt(JIRA_SECRET, JIRA_SALT)).
 * @returns The clear password, or null when the secret does not match this record.
 */
function decryptLegacy(key: Buffer, ciphertext: Binary, nonce: Binary, tag: Binary): string | null {
	try {
		const decipher = createDecipheriv('aes-256-ccm', key, Buffer.from(nonce.buffer), { authTagLength: 16 });
		decipher.setAuthTag(Buffer.from(tag.buffer));
		return Buffer.concat([decipher.update(Buffer.from(ciphertext.buffer)), decipher.final()]).toString('utf8');
	} catch {
		return null;
	}
}

/**
 * Migration 004: Jira passwords move from AES-256-CCM (JIRA_SECRET/JIRA_SALT) to the shared AES-256-GCM helper
 * (ENCRYPTION_SECRET), bound to the owning user's `_id` as AAD. Stored as one string in `jira.password`; the separate
 * `passwordNonce`/`passwordTag` fields are removed. This is the only code that ever reads JIRA_SECRET and JIRA_SALT.
 * Idempotent: only documents that still carry `passwordNonce` are processed, and each is converted atomically.
 */
export const migration004: Migration = {
	id: 4,
	name: 'jira-password-gcm',
	async up(db, log) {
		const users = db.collection(COLLECTIONS.User);
		const legacy = await users.find({ 'jira.passwordNonce': { $exists: true } }).toArray();
		if (legacy.length === 0)
			return;

		const secret = process.env.JIRA_SECRET;
		const salt = process.env.JIRA_SALT;
		// Refuse instead of dropping credentials: the old secrets are the only way to read the stored passwords
		if (!secret || !salt)
			throw new Error('Migration 004 needs JIRA_SECRET and JIRA_SALT once to re-encrypt stored Jira passwords. Set them for this start, then remove them.');
		const key = scryptSync(secret, salt, 32);

		let converted = 0;
		const unreadable: typeof legacy = [];
		for (const user of legacy) {
			const jira = user.jira as { password: Binary; passwordNonce: Binary; passwordTag: Binary };
			const clear = decryptLegacy(key, jira.password, jira.passwordNonce, jira.passwordTag);
			if (clear === null) {
				unreadable.push(user);
				continue;
			}
			await users.updateOne(
				{ _id: user._id },
				{
					$set: { 'jira.password': encrypt(clear, user._id.toHexString()) },
					$unset: { 'jira.passwordNonce': '', 'jira.passwordTag': '' }
				}
			);
			converted++;
		}

		// CASE 1: nothing decrypted, so JIRA_SECRET/JIRA_SALT are wrong. Abort; the data stays untouched.
		if (converted === 0)
			throw new Error('Migration 004 could not decrypt any Jira password: JIRA_SECRET or JIRA_SALT does not match the stored data.');
		// CASE 2: single records that never decrypt are corrupt. Unlink their Jira account so the user can reconnect.
		for (const user of unreadable)
			await users.updateOne({ _id: user._id }, { $unset: { jira: '' } });
		log(`${converted} Jira passwords re-encrypted, ${unreadable.length} unreadable accounts unlinked`);
	}
};
