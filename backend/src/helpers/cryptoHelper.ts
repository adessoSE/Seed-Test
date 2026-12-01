import * as crypto from 'node:crypto';
import { logger } from '../logging.js';
import { validatedConfig } from '../config.js';

const ALGORITHM = 'aes-256-gcm';
const NONCE_LENGTH = 12; // GCM standard nonce length

// ENCRYPTION_SECRET validated at startup by config.validateConfig();
// lazy accessor ensures the value is only read after validateConfig() runs
const getEncryptionKey = (): string => validatedConfig.value!.ENCRYPTION_SECRET;


/**
 * Encrypts a text string using AES-256-GCM.
 * @param text The text to encrypt.
 * @param aad Optional additional authenticated data (for example the owning record id); decrypt must receive the same value.
 * @returns The encrypted text in format 'nonce:encrypted:authTag', or null if input is empty.
 */
export function encrypt(text: string, aad?: string): string | null {
	if (!text) return null;

	const nonce = crypto.randomBytes(NONCE_LENGTH);
	const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(getEncryptionKey(), 'hex'), nonce);
	// AAD binds the ciphertext to its owner: a value copied to another record fails authentication
	if (aad !== undefined) cipher.setAAD(Buffer.from(aad, 'utf8'));

	let encrypted = cipher.update(text, 'utf8', 'hex');
	encrypted += cipher.final('hex');

	const authTag = cipher.getAuthTag().toString('hex');

	return `${nonce.toString('hex')}:${encrypted}:${authTag}`;
}

/**
 * Decrypts an AES-256-GCM encrypted string.
 * @param encryptedText The text to decrypt (format 'nonce:encrypted:authTag').
 * @param aad The additional authenticated data used at encryption, if any.
 * @returns The original decrypted text, or null if decryption fails (tampered data).
 */
export function decrypt(encryptedText: string, aad?: string): string | null {
	if (!encryptedText) return null;

	try {
		const textParts = encryptedText.split(':');
		if (textParts.length !== 3) throw new Error('Invalid encrypted text format.');

		const nonce = Buffer.from(textParts[0], 'hex');
		const encrypted = textParts[1];
		const authTag = Buffer.from(textParts[2], 'hex');

		const decipher = crypto.createDecipheriv(ALGORITHM, Buffer.from(getEncryptionKey(), 'hex'), nonce);
		decipher.setAuthTag(authTag);
		if (aad !== undefined) decipher.setAAD(Buffer.from(aad, 'utf8'));

		let decrypted = decipher.update(encrypted, 'hex', 'utf8');
		decrypted += decipher.final('utf8');

		return decrypted;
	} catch (error) {
		logger.error(`Decryption failed. Data might be tampered with or key is wrong. ${String(error)}`);
		return null;
	}

}