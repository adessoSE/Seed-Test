/** SSE result from the AI status stream */
export interface AiStatusResult {
	status: string;
	error?: string;
	scenarios?: unknown[];
	/** Present on the success payload only — the error branch omits it */
	storyId?: string;
}
