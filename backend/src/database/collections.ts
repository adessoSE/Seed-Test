/**
 * Single source of truth for MongoDB collection names. Import from here; never write a collection name as a literal.
 * Legacy casing is frozen on purpose: `stepTypes` (lower camel) and `User` (singular) keep their 1.x names because
 * existing self-hosted databases, sessions and the e2e legacy fixtures use them. Renaming would need a data migration
 * for no user benefit.
 */
export const COLLECTIONS = {
	Stories: 'Stories',
	Repositories: 'Repositories',
	User: 'User',
	StepTypes: 'stepTypes',
	CustomBlocks: 'CustomBlocks',
	Workgroups: 'Workgroups',
	ReportData: 'ReportData',
	Reports: 'Reports',
	PwResetRequests: 'PwResetRequests',
	Sessions: 'Sessions',
	GridFsFiles: 'GridFS.files',
	Meta: '_meta'
} as const;

export type CollectionName = typeof COLLECTIONS[keyof typeof COLLECTIONS];
