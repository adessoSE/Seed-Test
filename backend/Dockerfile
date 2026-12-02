# Use build argument for Node.js version
ARG NODE_VERSION=26

# BUILD STAGE: full install (devDependencies incl. tsc), compiles shared and backend. Nothing from here except dist/ reaches the runtime image.
# The build context is the repo root: backend depends on the workspace package @seed-test/shared (not on the npm registry)
# and the root package-lock.json is the only lockfile.
FROM node:${NODE_VERSION} AS build
WORKDIR /usr/src/app
COPY . .
# Exact versions from the lockfile (npm ci fails if it is out of sync); scripts skipped so the Playwright postinstall does not run
RUN npm ci --ignore-scripts -w backend -w shared
# .dockerignore excludes **/dist; drop a copied tsbuildinfo too, otherwise tsc -b would skip emitting files
RUN rm -f shared/tsconfig.tsbuildinfo backend/tsconfig.tsbuildinfo && npm run build -w shared && npm run tsc -w backend

# RUNTIME STAGE
FROM node:${NODE_VERSION}

RUN apt-get update && \
    apt-get install -qq -y wget

# Create app directory
WORKDIR /usr/src/app

# Print out the contents of the ./ directory
RUN ls -l .

# install chrome 
RUN wget -q --max-redirect=0 https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
RUN yes | apt install -qq ./google-chrome-stable_current_amd64.deb
RUN rm -f google-chrome-stable_current_amd64.deb

# install chromedriver
RUN apt-get install -qq -yqq unzip curl
RUN wget -q -O /tmp/chromedriverzip.zip https://storage.googleapis.com/chrome-for-testing-public/$(curl https://googlechromelabs.github.io/chrome-for-testing/LATEST_RELEASE_STABLE)/linux64/chromedriver-linux64.zip
RUN unzip /tmp/chromedriverzip.zip chromedriver-linux64/chromedriver -d /usr/local/bin/
RUN mv /usr/local/bin/chromedriver-linux64/chromedriver /usr/local/bin/chromedriver

# install firefox
RUN wget -q -O ~/FirefoxSetup.tar.xz "https://download.mozilla.org/?product=firefox-latest&os=linux64"
RUN tar xJf ~/FirefoxSetup.tar.xz -C /opt/
RUN ln -s /opt/firefox/firefox /usr/local/bin/
RUN apt-get -q update && apt-get install -qq -y bzip2 libdbus-glib-1-2 libgtk-3-0 libpci-dev libx11-xcb-dev libxt6 libxtst6 wget && rm -rf /var/lib/apt/lists/*

# install edge
RUN curl -q https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor > microsoft.gpg
RUN install -o root -g root -m 644 microsoft.gpg /etc/apt/trusted.gpg.d/
RUN sh -c 'echo "deb [arch=amd64] https://packages.microsoft.com/repos/edge stable main" > /etc/apt/sources.list.d/microsoft-edge-dev.list'
RUN rm microsoft.gpg
RUN apt update && yes | apt install -qq microsoft-edge-stable
# include in path
RUN export PATH=$PATH:/opt/microsoft/msedge/
ENV PATH="${PATH}:/opt/microsoft/msedge/"

# install msedgedriver
# # Extract the latest stable version of edge
RUN msedge --version | sed 's/.*Edge \([0-9.]*\).*/\1/' > latest_stable.txt

# Return stable version (debugging purposes)
RUN cat latest_stable.txt

# # Download msedgedriver (only if available)
# RUN if [ $(wget -qO- https://msedgedriver.azureedge.net/$(cat latest_stable.txt)/edgedriver_linux64.zip) ]; then \
#   wget -q -O /tmp/msedgedriver.zip https://msedgedriver.azureedge.net/$(cat latest_stable.txt)/edgedriver_linux64.zip && \
#   unzip /tmp/msedgedriver.zip msedgedriver -d /usr/local/bin/ && \
#   rm -f /tmp/msedgedriver.zip; \
# fi

# Install msedgedriver
RUN npm install --ignore-scripts -g edgedriver node-fetch

# Show Edge and EdgeDriver version
RUN microsoft-edge --version
RUN edgedriver --version


# Remove temporary file (regardless of download success)
RUN rm -f latest_stable.txt

# Production dependencies only. Manifests of all workspaces are needed so npm ci can validate the root lockfile.
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY shared/package.json shared/package.json
COPY frontend/package.json frontend/package.json
COPY e2e/package.json e2e/package.json
# --ignore-scripts skips the Playwright postinstall (browsers are installed below); bcrypt is native and must be rebuilt
RUN npm ci --omit=dev --ignore-scripts -w backend -w shared && npm rebuild bcrypt -w backend

# Compiled output from the build stage (shared/dist is what @seed-test/shared resolves to at runtime)
COPY --from=build /usr/src/app/shared/dist shared/dist
COPY --from=build /usr/src/app/backend/dist backend/dist

# Runtime directories for generated .feature files, reports and winston logs; owned by the unprivileged user below.
# /home/public/{Downloads,SeedTmp} are the fixed download/upload dirs of the Linux test runners (playwrightWorld.ts, seleniumWebdriverWorld.ts);
# without them the node user cannot create them and every story run fails before its first step.
RUN mkdir -p backend/features backend/logs /home/public/Downloads /home/public/SeedTmp && chown -R node:node backend/features backend/logs /home/public

WORKDIR /usr/src/app/backend

# Browsers go to a shared path: the default (~/.cache of root) would be invisible to the node user.
# Edge comes from the apt package above. Without this the server could not run Playwright tests in the container.
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
RUN ../node_modules/.bin/playwright install --with-deps chromium firefox webkit

# Production enables the Secure session cookie and trust proxy, and requires SESSION_SECRET (backend/src/config.ts).
ENV NODE_ENV=production

EXPOSE 8080

# Start dbus-daemon for google-chrome
RUN service dbus start

# Unprivileged user (exists in the node base image)
USER node

# Reports 503 while MongoDB is unreachable
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD curl -fs http://localhost:8080/api/v1/health || exit 1

# Create collections and step types, then start the compiled server (tsc already ran in the build stage)
CMD ["sh", "-c", "node dist/database/installDatabase.js && node dist/server.js"]
