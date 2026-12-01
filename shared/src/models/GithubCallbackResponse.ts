/** Response from the GitHub OAuth callback endpoint */
export interface GithubCallbackResponse {
	error?: boolean;
	status?: number;
	login: string;
	id: number;
}
