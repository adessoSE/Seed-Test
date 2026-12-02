ARG NODE_VERSION=26
# Pinned to bookworm: the MongoDB apt repo below is for bookworm; the default node:26 image is trixie.
FROM node:${NODE_VERSION}-bookworm

RUN apt-get update && \
    apt-get install -qq -y wget

# Install the latest version of npm
#RUN npm install -g --ignore-scripts npm@latest

# Set DATABASE_URI to be localhost
ENV DATABASE_URI=mongodb://localhost:27017

# Create app directory
WORKDIR /usr/src/app

# install mongoDB
RUN apt-get -y install gnupg curl
RUN curl -fsSL https://pgp.mongodb.com/server-7.0.asc | \
    gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg \
   --dearmor
RUN echo "deb [ signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] http://repo.mongodb.org/apt/debian bookworm/mongodb-org/7.0 main" | tee /etc/apt/sources.list.d/mongodb-org-7.0.list
RUN apt-get update && apt-get -y install mongodb-org
RUN mkdir /data
RUN mkdir /data/db

# ----- BACKEND (from /backend dockerfile) ------------------------------------------------------------------------

# install chrome 
RUN wget -q --max-redirect=0 https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
RUN yes | apt install -qq ./google-chrome-stable_current_amd64.deb
RUN rm -f google-chrome-stable_current_amd64.deb

# install chromedriver
RUN apt-get -q install -yqq unzip curl
RUN wget -q -O /tmp/chromedriverzip.zip https://storage.googleapis.com/chrome-for-testing-public/$(curl https://googlechromelabs.github.io/chrome-for-testing/LATEST_RELEASE_STABLE)/linux64/chromedriver-linux64.zip
RUN unzip /tmp/chromedriverzip.zip chromedriver-linux64/chromedriver -d /usr/local/bin/
RUN mv /usr/local/bin/chromedriver-linux64/chromedriver /usr/local/bin/chromedriver

# install firefox
RUN wget -q -O ~/FirefoxSetup.tar.xz "https://download.mozilla.org/?product=firefox-latest&os=linux64"
RUN tar xJf ~/FirefoxSetup.tar.xz -C /opt/
RUN ln -s /opt/firefox/firefox /usr/local/bin/
RUN apt-get -q update && apt-get install -qq -y bzip2 libdbus-glib-1-2 libgtk-3-0 libpci-dev libx11-xcb-dev libxt6 libxtst6 wget && rm -rf /var/lib/apt/lists/*

# # install edge
# RUN curl -q https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor > microsoft.gpg
# RUN install -o root -g root -m 644 microsoft.gpg /etc/apt/trusted.gpg.d/
# RUN sh -c 'echo "deb [arch=amd64] https://packages.microsoft.com/repos/edge stable main" > /etc/apt/sources.list.d/microsoft-edge-dev.list'
# RUN rm microsoft.gpg
# RUN apt-get -q update && apt-get install -qq -y microsoft-edge-stable
# # include in path
# RUN export PATH=$PATH:/opt/microsoft/msedge/
# ENV PATH="${PATH}:/opt/microsoft/msedge/"

# # install msedgedriver
# # # Extract the latest stable version of edge
# RUN msedge --version | sed 's/.*Edge \([0-9.]*\).*/\1/' > latest_stable.txt

# # # Remove the driver-pagehtml
# RUN wget -q -O /tmp/msedgedriver.zip https://msedgedriver.azureedge.net/$(cat latest_stable.txt)/edgedriver_linux64.zip
# RUN unzip /tmp/msedgedriver.zip msedgedriver -d /usr/local/bin/
# RUN rm -f latest_stable.txt


# Install edge via package manager
RUN apt-get update && apt-get install -qq -y software-properties-common
RUN curl -q https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor > /etc/apt/trusted.gpg.d/microsoft.gpg
RUN add-apt-repository "deb [arch=amd64] https://packages.microsoft.com/repos/edge stable main"
RUN apt-get update && apt-get install -qq -y microsoft-edge-stable

# Install msedgedriver
RUN npm install --ignore-scripts -g edgedriver node-fetch

# Show Edge and EdgeDriver version
RUN microsoft-edge --version
RUN edgedriver --version

# Clean up the cache after installing all necessary packages
RUN apt-get -q update && apt-get clean && rm -rf /var/lib/apt/lists/*


# Start dbus-daemon for google-chrome
RUN service dbus start

# ----- APP (root npm workspace, same pattern as backend/Dockerfile and frontend/Dockerfile) -----------------------

WORKDIR /usr/src/app
# Manifests of all workspaces first: npm ci validates the root lockfile and this layer stays cached
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY shared/package.json shared/package.json
COPY e2e/package.json e2e/package.json
# Exact versions from the root lockfile; --ignore-scripts skips the Playwright postinstall (browsers are installed below)
RUN npm ci --ignore-scripts -w backend -w frontend -w shared && npm rebuild bcrypt -w backend

# Browsers go to a shared path so the unprivileged node user can use them
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
RUN node_modules/.bin/playwright install --with-deps chromium firefox webkit && rm -rf /var/lib/apt/lists/*

COPY ./shared ./shared
COPY ./backend ./backend
COPY ./frontend ./frontend
# Build order matters: backend and frontend resolve @seed-test/shared to shared/dist.
# Drop copied tsbuildinfo files, otherwise tsc -b would skip emitting.
RUN rm -f shared/tsconfig.tsbuildinfo backend/tsconfig.tsbuildinfo && \
    npm run build -w shared && npm run tsc -w backend && npm run build -w frontend

EXPOSE 4200 8080

# -----------------------------------------------------------------------------------------------------------------

# Startup script. Demo secrets are generated on first start and kept in /data so restarts of the same container
# keep working; plain HTTP, so the Secure cookie and trust proxy are off.
RUN printf '%s\n' \
 '#!/bin/sh' \
 'if [ ! -f /data/demo.env ]; then' \
 '  { echo "ENCRYPTION_SECRET=$(openssl rand -hex 32)"; echo "SESSION_SECRET=$(openssl rand -hex 32)"; } > /data/demo.env' \
 'fi' \
 'set -a; . /data/demo.env; set +a' \
 'export COOKIE_SECURE=false TRUST_PROXY=false' \
 'mongod --fork --logpath /tmp/mongodb.log' \
 'cd /usr/src/app/backend && node dist/database/installDatabase.js && node dist/database/insertExampleData.js && node dist/server.js &' \
 'cd /usr/src/app/frontend && node server.js' \
 > /usr/src/app/start.sh && chmod +x /usr/src/app/start.sh

# Run unprivileged at runtime: mongod data dir and app tree must be writable by the node user
RUN chown -R node:node /data /usr/src/app
USER node

ENTRYPOINT ["/usr/src/app/start.sh"]
