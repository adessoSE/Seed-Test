/** Response from POST /auth/github/state: the OAuth state bound to this browser session */
export interface GithubStateResponse {
	state: string;
}
