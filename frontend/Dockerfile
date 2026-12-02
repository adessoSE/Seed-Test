# Use build argument for Node.js version
ARG NODE_VERSION=26

# BUILD STAGE: full install (Angular CLI is a devDependency), builds shared and the production bundle.
# The build context is the repo root: frontend depends on the workspace package @seed-test/shared
# (not on the npm registry) and the root package-lock.json is the only lockfile.
FROM node:${NODE_VERSION} AS build
WORKDIR /usr/src/app
COPY . .
# Exact versions from the lockfile (npm ci fails if it is out of sync)
RUN npm ci --ignore-scripts -w frontend -w shared
# The frontend resolves @seed-test/shared to shared/dist. Drop the host's tsconfig.tsbuildinfo (copied in with the
# context): tsc -b would skip emitting the .d.ts files
RUN rm -f shared/tsconfig.tsbuildinfo && npm run build -w shared && npm run build -w frontend

# RUNTIME STAGE: server.js (express) plus the built bundle; production dependencies only
FROM node:${NODE_VERSION}
WORKDIR /usr/src/app
# Manifests of all workspaces are needed so npm ci can validate the root lockfile
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY shared/package.json shared/package.json
COPY backend/package.json backend/package.json
COPY e2e/package.json e2e/package.json
RUN npm ci --omit=dev --ignore-scripts -w frontend -w shared
COPY --from=build /usr/src/app/shared/dist shared/dist
COPY --from=build /usr/src/app/frontend/dist frontend/dist
COPY frontend/server.js frontend/server.js

WORKDIR /usr/src/app/frontend
ENV NODE_ENV=production
EXPOSE 4200

# Unprivileged user (exists in the node base image)
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD curl -fs http://localhost:4200/ || exit 1

# Aus frontend/package.json
CMD ["node", "server.js"]
