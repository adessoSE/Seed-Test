/** Response from the AI scenario generation endpoint */
export interface AiGenerationResponse {
	message: string;
	status: string;
	error?: string;
}
