import { describe, it, expect } from 'vitest';
import { archiveStorySchema, EDITABLE_STORY_KEYS } from '@seed-test/shared/schemas/archive.schemas.js';

// Story as written by a 1.x export (see e2e/fixtures-data/SeedE2EImport.zip)
const legacyStory = {
	_id: '66e44e6f3a984052e7cd14cb',
	story_id: 0,
	assignee: 'unassigned',
	title: 'Lemma',
	body: 'Papayapapa\n',
	issue_number: 0,
	background: { name: 'Amagera', stepDefinitions: { when: [] } },
	scenarios: [{
		scenario_id: 1,
		name: 'Wikipedia',
		comment: null,
		stepDefinitions: {
			given: [{ id: 1, mid: '', pre: 'I am on the website:', stepType: 'given', type: 'Website / URL', values: ['https://de.wikipedia.org'], isExample: [false], deactivated: false }],
			when: [],
			then: []
		},
		browser: 'webkit',
		lastTestPassed: true,
		multipleScenarios: [],
		stepWaitTime: 0,
		width: 1280,
		height: 720
	}],
	storySource: 'db',
	repo_type: 'db',
	state: 'open',
	assignee_avatar_url: '',
	lastTestPassed: true,
	oneDriver: false
};

describe('archiveStorySchema', () => {
	it('accepts a 1.x story with the fixture keys', () => {
		const result = archiveStorySchema.safeParse(legacyStory);
		expect(result.success).toBe(true);
	});

	// Server-owned fields from the archive must never reach the update, so they are stripped
	it('strips owner, repositoryId, storySource, story_id and issue_number', () => {
		const result = archiveStorySchema.safeParse({ ...legacyStory, owner: 'someone-else', repositoryId: 'other-repo' });
		expect(result.success).toBe(true);
		expect(result.data).not.toHaveProperty('owner');
		expect(result.data).not.toHaveProperty('repositoryId');
		expect(result.data).not.toHaveProperty('storySource');
		expect(result.data).not.toHaveProperty('story_id');
		expect(result.data).not.toHaveProperty('issue_number');
	});

	// The importer maps old story IDs to new ones for groups, so _id is kept on the parsed value
	it('keeps _id for the group mapping', () => {
		const result = archiveStorySchema.safeParse(legacyStory);
		expect(result.data?._id).toBe(legacyStory._id);
	});

	it('turns a null body into an empty string', () => {
		const result = archiveStorySchema.safeParse({ ...legacyStory, body: null });
		expect(result.data?.body).toBe('');
	});

	it('rejects a story without a scenarios array', () => {
		const { scenarios: _scenarios, ...withoutScenarios } = legacyStory;
		expect(archiveStorySchema.safeParse(withoutScenarios).success).toBe(false);
	});

	it('lists no server-owned field as editable', () => {
		for (const key of ['owner', 'repositoryId', 'storySource', '_id', 'story_id', 'issue_number', 'version'])
			expect(EDITABLE_STORY_KEYS).not.toContain(key);
	});
});
