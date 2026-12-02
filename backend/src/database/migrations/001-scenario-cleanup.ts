import { COLLECTIONS } from '../collections.js';
import { type Migration } from './types.js';

/**
 * Cleans one scenario in place: drops null entries from `multipleScenarios` (left by old frontend bugs) and moves the
 * deprecated `stepDefinitions.example` rows into `multipleScenarios` when that list is empty.
 * Previously ran on every PUT of a scenario (story.controller); it now runs once per database.
 * @param scenario Scenario sub-document of a story.
 * @returns True when the scenario was changed.
 */
export function cleanScenario(scenario: Record<string, unknown>): boolean {
	let changed = false;

	if (Array.isArray(scenario.multipleScenarios)) {
		const filtered = scenario.multipleScenarios.filter(Boolean);
		if (filtered.length !== scenario.multipleScenarios.length) {
			scenario.multipleScenarios = filtered;
			changed = true;
		}
	}

	const stepDefinitions = scenario.stepDefinitions as Record<string, unknown> | undefined;
	if (stepDefinitions && 'example' in stepDefinitions) {
		const examples = stepDefinitions.example;
		// CASE 1: legacy examples exist and no multipleScenarios were saved yet. Carry them over.
		if (Array.isArray(examples) && examples.length > 0 && !(Array.isArray(scenario.multipleScenarios) && scenario.multipleScenarios.length > 0))
			scenario.multipleScenarios = examples.filter(item => item !== null && item !== undefined);
		// CASE 2: otherwise the field is simply obsolete. Removing it makes this migration idempotent.
		delete stepDefinitions.example;
		changed = true;
	}

	return changed;
}

/** Migration 001: move the per-request scenario clean-up out of the controller. */
export const migration001: Migration = {
	id: 1,
	name: 'scenario-cleanup',
	async up(db, log) {
		const stories = db.collection(COLLECTIONS.Stories);
		let updated = 0;
		for await (const story of stories.find({ scenarios: { $exists: true } }, { projection: { scenarios: 1 } })) {
			const scenarios = (story.scenarios ?? []) as Record<string, unknown>[];
			// Non-short-circuit: every scenario must be cleaned
			const changed = scenarios.map(cleanScenario).some(Boolean);
			if (changed) {
				await stories.updateOne({ _id: story._id }, { $set: { scenarios } });
				updated++;
			}
		}
		log(`${updated} stories cleaned`);
	}
};
