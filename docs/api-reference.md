# API Reference

Base URL: `/api/v1`. All requests and responses are JSON unless noted (file uploads are `multipart/form-data`, downloads are files). Authentication is a server-side session cookie set by `POST /auth/login` or the GitHub OAuth callback; send it with every request. Sources of truth: routes in `backend/src/routes/*.routes.ts`, mounts in `backend/src/server.ts`, request schemas in `shared/src/schemas/*.ts`, rate limits in `backend/src/middleware/` (global limiter, auth limiter, log limiter; no numbers are repeated here).

## Conventions

- Resources are plural kebab-case (`/step-types`, `/password-resets`); path params are camelCase and end in `Id` (`:repositoryId`, `:storyId`, `:groupId`, `:scenarioId`, `:blockId`, `:reportId`, `:fileId`). Exceptions: `:email`, `:issueKey`, `:reportName`.
- Status codes: create 201 (usually `{ "_id" }`; scenarios, files and members return the created document), queued work 202, delete 204 without body, other updates and actions 200 with the document or `{ message }`. DELETE never carries a body.
- Test runs are sub-resources: `POST .../runs` (the result is returned synchronously, 200, `{ htmlFile, reportId, report }`).
- Mutating requests with a mismatching `Origin` are rejected with 403 (`originGuard`, applied to all `/api`). GET, HEAD and OPTIONS are exempt.
- Validation: a body schema name in the tables below means the route runs `validate(schema)`; a failure is 400 `VALIDATION_FAILED`.
- Invalid ID params give 400. Every authenticated route can also answer 401 `UNAUTHORIZED` and 429 `RATE_LIMITED`; neither is repeated per row.

## Error body

All 4xx/5xx responses are written by `errorHandler` (`backend/src/middleware/errorHandler.ts`):

```json
{ "error": "human-readable message", "code": "NOT_FOUND", "details": null }
```

`details` is optional (field issues for validation, upstream status/body for 502).

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_FAILED` (`details` = issues), `BAD_REQUEST` | Invalid body, query or ID |
| 401 | `UNAUTHORIZED`, `LEGACY_PASSWORD` (login), `JIRA_AUTH_FAILED` (Jira routes) | Not signed in or credentials rejected |
| 403 | `FORBIDDEN` | No access, no edit right, not owner, foreign Origin, bad OAuth state or merge token |
| 404 | `NOT_FOUND` | Unknown resource |
| 409 | `CONFLICT` | Duplicate (e.g. repository name, member) |
| 413 | `PAYLOAD_TOO_LARGE` | Upload over the size limit (5 MB) |
| 429 | `RATE_LIMITED` | Rate limit hit |
| 500 | `INTERNAL_ERROR` | Unexpected failure (generic message) |
| 501 | `NOT_IMPLEMENTED` | AI parser package not installed |
| 502 | `BAD_GATEWAY` | GitHub or Jira call failed |

## Authorization levels

Used in the Auth column: **public** (no login), **session** (`isAuthenticated`), **repo read** (`authorizeRepo`: owner or member), **repo edit** (owner or editing member), **owner** (`authorizeRepo` with `ownerOnly`). `authorizeByStory`, `authorizeByReport` and `authorizeByIssueKey` resolve the story or report to its repository first and then apply read or edit; an unknown story or report is 404, no access is 403.

## Health and misc

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/health` | public | | 200 `{status:"ok"}` when MongoDB answers a ping, else 503 `{status:"error"}` | |
| GET | `/ai/available` | public | | 200 availability flag | |
| GET | `/step-types` | session | | 200 step type list | |
| GET | `/playwright/devices` | public | | 200 device map | |
| GET | `/playwright/device-names` | public | | 200 `string[]` | |
| POST | `/logs` | public (log limiter) | `logMessageSchema` | 200 `{ message }` | 400 |

## Auth and users

Mounted at root from `user.routes.ts`. Login, registration and password reset share one auth limiter; password change and account deletion use a separate one.

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| POST | `/auth/login` | public (auth limiter) | `loginSchema` | 200 user | 400, 401 (`LEGACY_PASSWORD` for old accounts) |
| POST | `/auth/logout` | public | | 200 `{ message }` | |
| POST | `/auth/github/state` | public | | 200 `{ state }` (stored in session) | |
| GET | `/auth/github/callback` | public | query `code`, `state` | 200 user (+ `login`, `id`) | 400 missing code, 403 bad state, 502 GitHub |
| POST | `/users` | public (auth limiter) | `registerSchema` | 201 `{ _id }` | 400, 409 email exists |
| GET | `/users/me` | session | | 200 user | |
| PATCH | `/users/me` | session (password limiter) | `updateUserSchema` `{ currentPassword, newPassword }` | 200 user | 400, 401 wrong password |
| POST | `/users/me/deletion` | session (password limiter) | `deleteUserSchema` `{ currentPassword? }` | 204 | 400, 401 wrong password |
| POST | `/password-resets` | public (auth limiter) | `forgotPasswordSchema` | 200 `{ message }` (same reply for unknown email) | 400 |
| PATCH | `/password-resets` | public (auth limiter) | `resetPasswordSchema` | 204 | 400, 401 invalid or expired token, 404 |
| POST | `/users/me/github-merges/initiation` | session (own limiter) | `initiateMergeGithubSchema` | 200 `{ mergeToken }` | 400, 403 other account |
| POST | `/users/me/github-merges` | session | `mergeGithubSchema` (with merge token) | 200 `{ message }` | 400, 403 no GitHub identity or bad token |

## GitHub and Jira

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| POST | `/github/issues` | session | `submitIssueSchema` | 200 GitHub issue | 400, 502 |
| DELETE | `/github/connection` | session | | 204 | |
| POST | `/jira/connection` | session | `linkJiraSchema` | 200 `{ message }` | 400, 401 `JIRA_AUTH_FAILED`, 502 |
| DELETE | `/jira/connection` | session | | 204 | |
| POST | `/jira/sessions` | session | `jiraLoginSchema` | 200 `{ sessionCookie }` or `{ message }` | 400, 401 `JIRA_AUTH_FAILED` |
| PUT | `/jira/xray-status` | session | `updateXrayStatusSchema` | upstream status, JSON body | 400, 401, 502 |

## Repositories

Mounted at `/repositories` behind `isAuthenticated`. Static paths (`/imports`) come before `/:repositoryId`.

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/repositories` | session | | 200 repository list (own and shared) | |
| POST | `/repositories` | session | `createRepositorySchema` | 201 `{ _id }` | 400, 409 duplicate |
| POST | `/repositories/imports` | session; repo edit when `repositoryId` query is set | multipart `file` (.zip or .seed); optional query `repositoryId` = overwrite that repository, else a new one (name required) | 200 import result | 400, 403, 404, 413 |
| GET | `/repositories/:repositoryId/settings` | repo read | | 200 settings | 403, 404 |
| PUT | `/repositories/:repositoryId/settings` | repo edit | `updateSettingsSchema` | 200 repository | 400, 403, 404 |
| GET | `/repositories/:repositoryId/ai-config` | repo read | | 200 AI config | 403, 404 |
| PUT | `/repositories/:repositoryId/owner` | owner | `transferOwnerSchema` `{ email }` | 200 `{ message }` | 400, 403, 404 new owner unknown |
| DELETE | `/repositories/:repositoryId` | owner | | 204 deleted; 200 `{ status, ... }` when ownership moved to a workgroup member instead | 403, 404 |
| GET | `/repositories/:repositoryId/feature-files` | repo read | query `version_id?` | 200 zip of `.feature` files | 403, 404 |
| GET | `/repositories/:repositoryId/export` | repo read | | 200 zip archive (re-importable) | 403, 404 |
| PUT | `/repositories/:repositoryId/story-order` | repo edit | `updateStoryOrderSchema` `{ storyIds }` | 200 `{ message }` | 400, 403, 404 |

### Members

`:email` is URL-encoded.

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/repositories/:repositoryId/members` | repo read | | 200 member list | 403, 404 |
| POST | `/repositories/:repositoryId/members` | owner | `addMemberSchema` `{ email, canEdit? }` | 201 member | 400 owner as member, 404 unknown user, 409 already member |
| PUT | `/repositories/:repositoryId/members/:email` | owner | `updateMemberSchema` `{ canEdit }` | 200 result | 400, 403, 404 |
| DELETE | `/repositories/:repositoryId/members/:email` | owner | | 200 result | 400, 403, 404 |

### Groups

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/repositories/:repositoryId/groups` | repo read | | 200 group array | 403, 404 |
| POST | `/repositories/:repositoryId/groups` | repo edit | `createGroupSchema` | 201 `{ _id }` | 400, 403 |
| PUT | `/repositories/:repositoryId/groups` | repo edit | `updateGroupsArraySchema` (whole array, reorder) | 200 `{ message }` | 400, 403 |
| PUT | `/repositories/:repositoryId/groups/:groupId` | repo edit | `updateGroupSchema` | 200 group | 400, 403, 404 |
| DELETE | `/repositories/:repositoryId/groups/:groupId` | repo edit | | 204 | 403, 404 |
| PUT | `/repositories/:repositoryId/groups/:groupId/stories/:storyId` | repo edit | | 200 `{ message }` | 403, 404 |
| DELETE | `/repositories/:repositoryId/groups/:groupId/stories/:storyId` | repo edit | | 204 | 403, 404 |

### Files

Allowed types: images (png, jpeg, gif, webp), pdf, txt, csv, json, xlsx, docx. SVG is rejected. Max 5 MB. Responses force `Content-Disposition: attachment`.

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/repositories/:repositoryId/files` | repo read | | 200 file metadata list | 403, 404 |
| POST | `/repositories/:repositoryId/files` | repo edit | multipart `file` | 201 file metadata | 400 no file or type not allowed, 403, 413 |
| DELETE | `/repositories/:repositoryId/files/:fileId` | repo edit | | 204 | 403, 404 |

## Stories

Mounted at `/stories` behind `isAuthenticated`. Specific paths are matched before `/:storyId`.

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/stories` | repo read (query) | query `repositoryId`, `source` | 200 story list | 400 bad source, 403, 404 |
| POST | `/stories` | repo edit (body) | `createStorySchema` (incl. `repositoryId`) | 201 `{ _id }` | 400, 403 |
| GET | `/stories/by-issue-key/:issueKey` | by issue key (read) | | 200 story | 400 bad key, 403, 404 |
| POST | `/stories/special-command-resolutions` | session | `resolveCommandSchema` `{ command }` | 200 `{ resolved }` | 400 |
| GET | `/stories/:storyId` | story read | | 200 story | 403, 404 |
| PUT | `/stories/:storyId` | story edit | `updateStorySchema` | 200 story | 400, 403, 404 |
| DELETE | `/stories/:storyId?repositoryId=` | repo edit (query) | | 204 | 403, 404 |
| GET | `/stories/:storyId/feature-file` | story edit | | 200 `.feature` file (text, attachment) | 403, 404 |
| PUT | `/stories/:storyId/one-driver` | story edit | `setOneDriverSchema` | 200 result | 400, 403 |
| POST | `/stories/:storyId/scenario-generations` | story edit | `generateAiScenariosSchema` | 202 `{ message }` (queued) | 400 AI config missing, 403, 501 |
| GET | `/stories/:storyId/scenario-generations/status` | story edit | | 200 `text/event-stream` (SSE) | 403 |
| POST | `/stories/:storyId/scenarios` | story edit | `createScenarioSchema` | 201 scenario | 400, 403 |
| PATCH | `/stories/:storyId/scenarios` | story edit | `updateScenarioListSchema` (list/order) | 200 `{ message }` | 400, 403 |
| GET | `/stories/:storyId/scenarios/:scenarioId` | story edit | | 200 scenario | 400, 403, 404 |
| PUT | `/stories/:storyId/scenarios/:scenarioId` | story edit | `scenarioSchema` | 200 scenario | 400, 403 |
| DELETE | `/stories/:storyId/scenarios/:scenarioId` | story edit | | 204 | 400, 403 |
| PUT | `/stories/:storyId/background` | story edit | `updateBackgroundSchema` | 200 background | 400, 403 |
| DELETE | `/stories/:storyId/background` | story edit | | 204 | 403 |

## Blocks

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/blocks` | repo read (query) | query `repositoryId` | 200 block list | 403, 404 |
| POST | `/blocks` | repo edit (body) | `saveBlockSchema` (incl. `repositoryId`) | 201 `{ _id }` | 400, 403 |
| PUT | `/blocks/:blockId` | session; ownership checked in service | `updateBlockSchema` | 200 block | 400, 404 not found or not yours |
| DELETE | `/blocks/:blockId` | session; ownership checked in service | | 204 | 404 not found or not yours |

## Reports

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| GET | `/reports` | story read (query) | query `storyId` | 200 report history | 400, 403, 404 |
| GET | `/reports/:reportId` | report read | | 200 report | 403, 404 |
| DELETE | `/reports/:reportId` | report edit | | 204 | 403, 404 |
| PUT | `/reports/:reportId/saved` | report edit | | 200 `{ message }` | 403, 404 |
| DELETE | `/reports/:reportId/saved` | report edit | | 204 | 403, 404 |
| POST | `/reports/by-name/:reportName/regeneration` | report read (by name) | | 200 `{ htmlFile, reportId }` | 403, 404 |

## Test runs

`testExecution.routes.ts` is mounted at root, so each route checks `isAuthenticated` itself. All require edit rights. Body schemas are in `shared/src/schemas/testExecution.schemas.ts`; engine details are in `docs/test-execution.md`.

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| POST | `/stories/:storyId/runs` | story edit | `runTestSchema` | 200 `{ htmlFile, reportId, report }` | 400, 403, 404 |
| POST | `/stories/:storyId/scenarios/:scenarioId/runs` | story edit | `runTestSchema` | 200 `{ htmlFile, reportId, report }` | 400, 403, 404 |
| POST | `/repositories/:repositoryId/groups/:groupId/runs` | repo edit | | 200 `{ htmlFile, reportId, report }` | 400 no valid stories, 403, 404 |
| POST | `/temporary-group-runs` | repo edit (body `repositoryId`) | `runTempGroupSchema` | 200 `{ htmlFile, reportId, report }` | 400, 403 |
| POST | `/sanity/repositories/:repositoryId/groups/:groupId/runs` | CI account credentials in body (no session) | `sanityTestSchema` `{ email, password }` | 200 notification text | 400, 401, 403 not owner or editor, 404 |

The CI sanity endpoint does not use the session cookie. The credentials travel in the request body (use HTTPS), the account must own the repository or be an editing member, and it shares the auth limiter's brute-force protection with login.
