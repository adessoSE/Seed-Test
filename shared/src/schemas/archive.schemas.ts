import { z } from 'zod';
import { scenarioSchema } from './story.schemas.js';

/**
 * Story fields an import may write. Server-owned fields (owner, repositoryId, storySource, story_id,
 * issue_number, version) are not listed, so an archive can never set them.
 */
export const EDITABLE_STORY_KEYS = [
	'title', 'body', 'scenarios', 'background', 'state', 'assignee', 'assignee_avatar_url',
	'lastTestPassed', 'oneDriver', 'repo_type', 'sourceSteps', 'preConditions', 'host', 'aiSuggestion'
] as const;

/**
 * Story inside an import archive, from 1.x and 2.x exports. Unknown keys are stripped, not rejected,
 * so older archives still import. _id is kept only so the importer can map old story IDs for groups;
 * it is never written to the database.
 */
export const archiveStorySchema = z.object({
	_id: z.string().optional(),
	title: z.string(),
	// Legacy stored stories hold body null; the Story model requires a string.
	body: z.string().nullish().transform(v => v === null ? '' : v),
	scenarios: z.array(scenarioSchema),
	background: z.object({}).passthrough().optional(),
	state: z.string().optional(),
	assignee: z.string().optional(),
	assignee_avatar_url: z.string().optional(),
	lastTestPassed: z.boolean().optional(),
	oneDriver: z.boolean().optional(),
	repo_type: z.string().optional(),
	sourceSteps: z.string().optional(),
	preConditions: z.array(z.object({}).passthrough()).optional(),
	host: z.string().optional(),
	aiSuggestion: z.object({}).passthrough().optional()
});
