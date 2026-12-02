import { type ObjectId } from 'mongodb';
import * as userService from './user.service.js'; // To fetch/update the user document
import { type User } from '@seed-test/shared/models/User.js';
import { logger } from '../logging.js';
import { AppError } from '../helpers/AppError.js';
import { encrypt, decrypt } from '../helpers/cryptoHelper.js';

// --- Jira Credential Encryption/Decryption (Specific to this service) ---

/**
 * Decrypts a stored Jira password with AES-256-GCM.
 * @param password Stored value in 'nonce:cipher:tag' format, as written by updateJiraCredential.
 * @param userId Owner of the credential. It is the GCM AAD, so the id must match the one used at encryption.
 * @returns The clear-text Jira password or API token.
 * @throws Error when authentication fails (wrong user id, tampered data or wrong key).
 */
export function jiraDecryptPassword(password: string, userId: string | ObjectId): string {
	const clearPassword = decrypt(password, userId.toString());
	if (clearPassword === null) {
		logger.error('Jira Decryption Failed: authentication failed (wrong user id or tampered data)');
		throw new Error('Jira password decryption failed!');
	}
	return clearPassword;
}

/**
 * Builds the Authorization header string for Jira/Github API requests.
 * @param accountName The Jira/Github username.
 * @param clearPass The decrypted Jira/Github password or API token.
 * @param authMethod The authentication method ('basic' or 'bearer').
 * @returns The formatted Authorization header value.
 */
export function buildAuthString(accountName: string, clearPass: string, authMethod?: string): string {
	if (authMethod === 'basic') {
		const auth = Buffer.from(`${accountName}:${clearPass}`).toString('base64');
		return `Basic ${auth}`;
	}
	// Default to Bearer or PAT
	return `Bearer ${clearPass}`;
}

// --- Jira Account Linking ---

export async function updateJiraCredential(
	userId: string | ObjectId,
	username: string,
	jiraClearPassword: string,
	host: string,
	jiraAuthMethod: string
): Promise<void> {
	// The owner id is the GCM AAD: a password copied onto another user's record fails to decrypt
	const encryptedPassword = encrypt(jiraClearPassword, userId.toString());
	if (!encryptedPassword)
		throw AppError.badRequest('Jira password must not be empty.');

	const jiraCredentials = {
		accountName: username,
		password: encryptedPassword,
		host: host,
		authMethod: jiraAuthMethod
	};

	const user = await userService.getUserById(userId);
	if (!user)
		throw AppError.notFound('User not found for updating Jira credentials.');


	// Only the jira key is sent: spreading the full user would re-write the password and could revert a concurrent password change.
	const updatedFields: Partial<User> = { jira: jiraCredentials };
	await userService.updateUser(userId, updatedFields);
}

export async function disconnectJira(userId: string | ObjectId): Promise<void> {
	const user = await userService.getUserById(userId);
	if (!user)
		throw AppError.notFound('User not found for disconnecting Jira.');

	await userService.unsetUserFields(userId, ['jira']);
}

// --- GitHub Account Linking ---
// Note: GitHub linking often involves OAuth redirects handled directly in routes/controllers,
// but saving/removing the token would happen here.

export async function updateGithubToken(userId: string | ObjectId, token: string, githubProfile: { login: string; id: number }): Promise<void> {
	const user = await userService.getUserById(userId);
	if (!user)
		throw AppError.notFound('User not found for updating GitHub token.');

	// Only the github key is sent: spreading the full user would re-write the password and could revert a concurrent password change.
	const updatedFields: Partial<User> = {
		github: {
			githubToken: token,
			login: githubProfile.login,
			id: githubProfile.id
		}
	};
	await userService.updateUser(userId, updatedFields);
}


export async function disconnectGithub(userId: string | ObjectId): Promise<void> {
	const user = await userService.getUserById(userId);
	if (!user)
		throw AppError.notFound('User not found for disconnecting GitHub.');

	await userService.unsetUserFields(userId, ['github']);
}

// --- GitHub Validation (Helper - could also be in a general 'validation' helper) ---

/**
* Validates Github username and reponame format.
* @returns boolean, true if they are valid.
*/
export function checkValidGithubFormat(userName?: string, repoName?: string): boolean {
	if (!userName || !repoName) return false;
	const githubUsernameCheck = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
	const githubReponameCheck = /^([a-z\d._-]){0,100}$/i;
	return !!(githubUsernameCheck.test(userName) && githubReponameCheck.test(repoName));
}
