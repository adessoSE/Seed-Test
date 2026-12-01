import { z } from 'zod';
import { scenarioSchema, nullAs } from './story.schemas.js';

// Exports write raw MongoDB documents, so any unset optional field can be null; null is dropped so the model default applies.
const nullDropped = <T extends z.ZodType>(schema: T) => schema.nullish().transform(v => v ?? undefined);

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
	background: nullDropped(z.object({}).passthrough()),
	state: nullDropped(z.string()),
	assignee: nullDropped(z.string()),
	assignee_avatar_url: nullAs(z.string(), ''),
	lastTestPassed: nullDropped(z.boolean()),
	oneDriver: nullDropped(z.boolean()),
	repo_type: nullDropped(z.string()),
	sourceSteps: nullDropped(z.string()),
	preConditions: nullDropped(z.array(z.object({}).passthrough())),
	host: nullDropped(z.string()),
	aiSuggestion: nullDropped(z.object({}).passthrough())
});
