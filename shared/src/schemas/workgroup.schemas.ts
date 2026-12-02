import { z } from 'zod';

/** POST /api/v1/repositories/:repositoryId/members */
export const addMemberSchema = z.object({
	email: z.string().email(),
	canEdit: z.boolean().optional().default(false)
});

/** PUT /api/v1/repositories/:repositoryId/members/:email — the member is identified by the path param */
export const updateMemberSchema = z.object({
	canEdit: z.boolean()
});
