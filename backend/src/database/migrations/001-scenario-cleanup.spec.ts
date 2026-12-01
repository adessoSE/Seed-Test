// src/database/migrations/001-scenario-cleanup.spec.ts

import { describe, it, expect } from 'vitest';
import { cleanScenario } from './001-scenario-cleanup.js';

describe('cleanScenario', () => {
	it('drops null and undefined entries from multipleScenarios', () => {
		const scenario: Record<string, unknown> = {
			stepDefinitions: { given: [], when: [], then: [] },
			multipleScenarios: [{ name: 'valid' }, null, undefined, { name: 'also valid' }]
		};

		const changed = cleanScenario(scenario);

		expect(changed).toBe(true);
		expect(scenario.multipleScenarios).toEqual([{ name: 'valid' }, { name: 'also valid' }]);
	});

	it('moves legacy stepDefinitions.example into an empty multipleScenarios and removes the field', () => {
		const scenario: Record<string, unknown> = {
			stepDefinitions: { given: [], when: [], then: [], example: [{ name: 'ex1' }, { name: 'ex2' }] },
			multipleScenarios: []
		};

		const changed = cleanScenario(scenario);

		expect(changed).toBe(true);
		expect(scenario.multipleScenarios).toEqual([{ name: 'ex1' }, { name: 'ex2' }]);
		expect((scenario.stepDefinitions as Record<string, unknown>).example).toBeUndefined();
	});

	it('drops legacy example without overwriting a non-empty multipleScenarios', () => {
		const scenario: Record<string, unknown> = {
			stepDefinitions: { given: [], when: [], then: [], example: [{ name: 'old' }] },
			multipleScenarios: [{ name: 'existing' }]
		};

		const changed = cleanScenario(scenario);

		expect(changed).toBe(true);
		expect(scenario.multipleScenarios).toEqual([{ name: 'existing' }]);
		expect((scenario.stepDefinitions as Record<string, unknown>).example).toBeUndefined();
	});

	it('returns false on a second call, so the migration is idempotent', () => {
		const scenario: Record<string, unknown> = {
			stepDefinitions: { given: [], when: [], then: [], example: [{ name: 'ex1' }] },
			multipleScenarios: [null, { name: 'kept' }]
		};

		expect(cleanScenario(scenario)).toBe(true);
		expect(cleanScenario(scenario)).toBe(false);
		expect(scenario.multipleScenarios).toEqual([{ name: 'kept' }]);
	});

	it('returns false for an already clean scenario', () => {
		const scenario: Record<string, unknown> = {
			stepDefinitions: { given: [], when: [], then: [] },
			multipleScenarios: [{ name: 'clean' }]
		};

		expect(cleanScenario(scenario)).toBe(false);
	});
});
