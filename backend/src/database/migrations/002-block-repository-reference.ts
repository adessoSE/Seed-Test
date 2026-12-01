import { COLLECTIONS } from '../collections.js';
import { type Migration } from './types.js';

/**
 * Migration 002: a block references its project by `repositoryId` only.
 * 1.x also stored the project name (`repository`) and source (`source`) on the block. Both were copies that went stale
 * on a project rename and nothing read them, so they are removed.
 */
export const migration002: Migration = {
	id: 2,
	name: 'block-repository-reference',
	async up(db, log) {
		const result = await db.collection(COLLECTIONS.CustomBlocks).updateMany(
			{ $or: [{ repository: { $exists: true } }, { source: { $exists: true } }] },
			{ $unset: { repository: '', source: '' } }
		);
		log(`${result.modifiedCount} blocks updated`);
	}
};
