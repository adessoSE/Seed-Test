import { z } from 'zod';

/** POST /api/v1/execute/TempGroup — story IDs for temp execution; the backend loads the stories and checks they belong to repositoryId */
export const runTempGroupSchema = z.object({
	repositoryId: z.string().min(1, 'Repository ID is required'),
	repository: z.string().optional(),
	source: z.string().optional(),
	group: z.object({
		name: z.string().optional(),
		storyIds: z.array(z.string().min(1)).min(1, 'At least one story is required'),
		isSequential: z.boolean().optional().default(false)
	})
});

/** Request body of POST /execute/TempGroup */
export type RunTempGroupRequest = z.input<typeof runTempGroupSchema>;

/** POST /api/v1/execute/Feature and /api/v1/execute/Scenario — minimal body */
export const runTestSchema = z.object({
	repositoryId: z.string().min(1, 'Repository ID is required'),
	browser: z.string().optional(),
	emulator: z.string().nullable().optional(),
	width: z.number().optional(),
	height: z.number().optional(),
	stepWaitTime: z.number().optional(),
	repository: z.string().optional(),
	source: z.string().optional(),
	oneDriver: z.boolean().optional(),
	testRunner: z.string().optional()
});
