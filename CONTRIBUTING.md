# Contributing to Seed-Test

Seed-Test is an npm workspaces monorepo: `backend/`, `frontend/`, `shared/`, `e2e/`. Setup is in `README.md`; project rules for code, comments and tests are in `AGENTS.md`, `backend/AGENTS.md` and `frontend/AGENTS.md`.

## Workflow

1. Branch from `dev`, and open pull requests against `dev`.
2. Write commit messages in English, in [Conventional Commits](https://www.conventionalcommits.org/) style (`feat(scope): ...`, `fix(scope): ...`). Match `git log`.
3. Fix a bug test-first: add a failing regression spec, then the fix.
4. Never commit `.env` files or secrets.

## Commands

Run `npm install` once at the repository root, then:

| Goal | Command |
|---|---|
| Build shared (needed before backend `tsc`/`start` and the frontend build) | `npm run build -w shared` |
| Backend unit tests | `cd backend && npm test` |
| Backend integration tests (needs Docker or Podman) | `cd backend && npm run test:integration` |
| Frontend unit tests | `cd frontend && npm test -- --watch=false` |
| Lint, typecheck, build all packages | `npm run lint`, `npm run typecheck`, `npm run build` |
| E2E suite (stack must be running, see `docs/testing.md`) | `cd e2e && npm test` |

Lint must finish with 0 errors and 0 warnings. A pull request should pass the unit tests and lint of every package it touches.

## Reporting problems

Bugs and feature requests: open a GitHub issue using the templates. Security problems: see `SECURITY.md`.
