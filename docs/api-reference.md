# API Endpoints Overview

All endpoints are routed under `/api/v1/`. `backend/src/server.ts` mounts every router behind `isAuthenticated` except the public ones: `/api/v1/health`, `/api/v1/ai/available`, `/api/v1` (HTML), `/api/v1/log`, `/api/v1/playwright/*`, and under `/api/v1/user` only `login`, `register`, `logout`, `resetpassword`, `reset`, and `callback`. Each table below marks auth per endpoint.

## Error responses

Every 4xx/5xx response has one body, written only by `errorHandler` (`backend/src/middleware/errorHandler.ts`): `{ "error": string, "code": string, "details"?: unknown }`. `error` is a human-readable message (generic for unexpected 500s), `code` is a stable machine-readable identifier (for example `UNAUTHORIZED`, `NOT_FOUND`, `VALIDATION_FAILED`, `LEGACY_PASSWORD`, `JIRA_AUTH_FAILED`, `RATE_LIMITED`), and `details` carries structured data such as field-level validation issues or the upstream status and body of a failed GitHub/Jira call (502). Middleware and controllers throw or forward `AppError`; they never write error bodies themselves.

## Response conventions

- Create (POST that makes a resource): 201 with `{ "_id": "<new id>" }`. Exceptions that return the created document because the client needs it: scenarios (`POST /story/:story_id`), files (metadata), workgroup members.
- Queued work: 202 (for example `POST /story/:story_id/generate-scenarios`).
- Delete (DELETE): 204 with no body. Exception: `DELETE /repository/:repo_id` answers 200 with `{ status, message, newOwner }` when ownership was transferred to a workgroup member instead of deleting.
- Update and action routes keep 200 with the updated document or a `{ message }`.

## Authentication

| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| POST | `/api/v1/user/register` | `{email, password}` | `{_id}` (201) | Public |
| POST | `/api/v1/user/login` | `{email, password, stayLoggedIn?}` | `User` | Public |
| GET | `/api/v1/user/logout` | — | `{status: 'success'}` | Public |
| POST | `/api/v1/user/resetpassword` | `{email}` | `{message}` | Public |
| PATCH | `/api/v1/user/reset` | `{uuid, password}` | (204) | Public |
| GET | `/api/v1/user/` | — | `User` | Require |
| POST | `/api/v1/user/update/:userID` | `User` (partial) | `User` | Require |
| DELETE | `/api/v1/user/` | — | 204 | Require |
| GET | `/api/v1/user/callback`?code= | — | `User` | Public |
| POST | `/api/v1/user/mergeGithub/initiate` | — | `{mergeToken}` | Require |
| POST | `/api/v1/user/mergeGithub` | `{userId, login, id}` | `{status}` | Require |

## Repositories


| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| GET | `/api/v1/repository/` | — | `RepositoryContainer[]` | Require |
| POST | `/api/v1/repository/` | `{name}` | `{_id}` (201) | Require |
| GET | `/api/v1/repository/settings/:repo_id` | — | `settings` object | Require |
| GET | `/api/v1/repository/aiconfig/:repo_id` | — | `AiConfig` | Require |
| PUT | `/api/v1/repository/settings/:repo_id` | `{repoName?, settings?, aiConfig?}` | `Repository` | Require |
| PUT | `/api/v1/repository/owner/:repo_id` | `{email}` | `{message}` | Require |
| DELETE | `/api/v1/repository/:repo_id` | — | 204, or 200 `Result` on ownership transfer | Require |

## Stories


| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| GET | `/api/v1/story/` | query: `source`, `id` | `Story[]` | Require |
| POST | `/api/v1/story/` | `{title, description, _id: repoId}` | `{_id}` | Require |
| GET | `/api/v1/story/:_id` | — | `Story` | Require |
| PUT | `/api/v1/story/:_id` | `Story` | `Story` | Require |
| DELETE | `/api/v1/story/:repo_id/:_id` | — | 204 | Require |
| PUT | `/api/v1/story/list/:repo_id` | `string[]` (IDs) | `{message}` | Require |
| POST | `/api/v1/story/:story_id` | `{name}` | `Scenario` | Require |
| PUT | `/api/v1/story/:story_id/:_id` | `Scenario` | `Scenario` | Require |
| GET | `/api/v1/story/:story_id/:_id` | — | `Scenario` | Require |
| DELETE | `/api/v1/story/scenario/:story_id/:_id` | — | 204 | Require |
| PATCH | `/api/v1/story/:story_id` | `Scenario[]` | `{message}` | Require |
| GET | `/api/v1/story/download/story/:_id` | — | Binary `.feature` | Require |
| GET | `/api/v1/story/download/project/:repo_id` | query: `version_id` | Binary `.zip` | Require |
| GET | `/api/v1/story/download/export/:repo_id` | — | Binary `.zip` | Require |
| POST/PUT | `/api/v1/story/upload/import/` | multer file + query: `repo_id, projectName, importMode` | `{message}` | Require |
| POST | `/api/v1/story/oneDriver/:storyID` | `{oneDriver}` | `Result` | Require |
| GET | `/api/v1/story/issueKey/:issue_key` | — | `Story` | Require |
| POST | `/api/v1/story/:story_id/generate-scenarios` | `{aiConfig: AiConfig}` | `{message: 'queued'}` | Require |
| GET | `/api/v1/story/:story_id/generate-scenarios/status` | — | SSE event stream (202) | Require |

## Groups


| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| GET | `/api/v1/group/:repo_id` | — | `Group[]` | Require |
| POST | `/api/v1/group/:repo_id` | `{name, member_stories?, sequence?, xrayTestSet?}` | `{_id}` (201) | Require |
| PUT | `/api/v1/group/:repo_id/:group_id` | `Group` | `Group` | Require |
| DELETE | `/api/v1/group/:repo_id/:group_id` | — | 204 | Require |
| POST | `/api/v1/group/:repo_id/:group_id/:story_id` | — | `{message}` | Require |
| DELETE | `/api/v1/group/:repo_id/:group_id/:story_id` | — | 204 | Require |
| PUT | `/api/v1/group/:repo_id` | `Group[]` | `{message}` | Require |

## Blocks


| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| POST | `/api/v1/block/` | `Block` | `{_id}` (201) | Require |
| GET | `/api/v1/block/getBlocks/:repoId` | — | `Block[]` | Require |
| PUT | `/api/v1/block/:blockId` | `Block` | `Block` | Require |
| DELETE | `/api/v1/block/:blockId` | — | 204 or 404 | Require |

## Background

| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| PUT | `/api/v1/background/:storyID` | `Background` | `{Background}` | Require |
| DELETE | `/api/v1/background/:storyID` | — | 204 | Require |

## Workgroups (Team members)

| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| GET | `/api/v1/workgroup/:id/members` | — | `{owner, members}` | Require |
| POST | `/api/v1/workgroup/:id/members` | `{email, canEdit?}` | `{message}` | Require |
| PUT | `/api/v1/workgroup/:id/members` | `{email, canEdit}` | `{message}` | Require |
| DELETE | `/api/v1/workgroup/:id/members` | `{email}` | `{message}` | Require |

## Files (Upload)


| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| POST | `/api/v1/files/:repoId` | multer file (binary) | `FileElement` | Require |
| GET | `/api/v1/files/:repoId` | — | `FileElement[]` | Require |
| DELETE | `/api/v1/files/:repoId/:fileId` | — | 204 | Require |

## Reports


| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| GET | `/api/v1/report/:reportId` | — | `Report` doc | Require |
| GET | `/api/v1/report/regenerate/:reportName` | — | `{htmlFile, reportId}` | Require |
| GET | `/api/v1/report/history/:storyId` | — | `ReportContainer` | Require |
| DELETE | `/api/v1/report/:reportId` | — | 204 | Require |
| PUT | `/api/v1/report/save/:reportId` | — | `{message}` | Require |
| PUT | `/api/v1/report/unsave/:reportId` | — | `{message}` | Require |

## Test Execution

| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| POST | `/api/v1/execute/Feature/:issueID` | `{repositoryId}` | `{htmlFile, reportId, report}` | Require |
| POST | `/api/v1/execute/Scenario/:issueID/:scenarioId` | `{repositoryId}` | `{htmlFile, reportId, report}` | Require |
| POST | `/api/v1/execute/Group/:repoID/:groupID` | `{repositoryId, repository}` | `{htmlFile, reportId, report}` | Require |
| POST | `/api/v1/execute/TempGroup` | `{group, repositoryId}` | `{htmlFile, reportId, report}` | Require |

### Test Execution Request Body

```typescript
interface ExecuteTestRequest {
    repositoryId?: string;
    repoId?: string;       // legacy
    testRunner?: 'seleniumWebdriver' | 'playwright';  // mode selector
    name?: string;         // for group directory
    body: {
        browser: string;
        waitTime: number;
        daisyAutoLogout: boolean;
        emulator?: string;
        windowSize?: { height: number; width: number };
        [key: string]: any;
    };
    user?: User;
}
```

## External Integrations

### Jira

| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| POST | `/api/v1/jira/link` | `{jiraAccountName (required only for basic), jiraPassword, jiraHost, jiraAuthMethod?}` | `{message}` | Require |
| DELETE | `/api/v1/jira/disconnect` | — | 204 | Require |
| POST | `/api/v1/jira/login` | `{jiraAccountName (required only for basic), jiraPassword, jiraServer, AuthMethod?}` | `{sessionCookie}` | Require |
| PUT | `/api/v1/jira/xray-status` | `{testRunId, stepId, status}` | Xray API response | Require |

### GitHub

| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| POST | `/api/v1/github/submitIssue` | `{title, body, ...}` | GitHub Issue JSON | Require |
| DELETE | `/api/v1/github/disconnectGithub` | — | 204 | Require |

## AI

| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| GET | `/api/v1/ai/available` | — | `{ available: boolean }` | Public |

## System

| | Endpoint | Body | Response | Auth |
|---|---------|------|----------|------|
| GET | `/api/v1/health` | — | `OK` | Public |
| GET | `/api` | — | HTML page | Public |
| POST | `/api/v1/log` | `{message, additional?}` | `{message: 'logged'}` | Public |
| GET | `/api/v1/playwright/devices` | — | `PlaywrightDevices` | Public |
| GET | `/api/v1/playwright/device-names` | — | `string[]` | Public |
| GET | `/api/v1/stepTypes` | — | `StepType[]` | Require |
| POST | `/api/v1/sanity/test/:repoID/:groupID` | — | Text notification | Require |
