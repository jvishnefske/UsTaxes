# Node.js comes from the official image, pinned by digest, instead of an
# install script piped from the network.
FROM node:20.20.2-bookworm-slim@sha256:2cf067cfed83d5ea958367df9f966191a942351a2df77d6f0193e162b5febfc0 AS node

FROM rust:1.76-slim-bookworm@sha256:80729b1687999357d0ff63e1e1e68a4f2f7a4788fdf51f23442feddd18eeef41

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
  && node --version && npm --version \
  && useradd -rm -d /home/node -s /bin/bash -g root -u 1001 node \
  && mkdir -p /home/node/app \
  && chown node /home/node/app

USER node
WORKDIR /home/node/app

COPY --chown=node package.json package-lock.json .npmrc ./
# No dependency needs its install scripts (core-js only prints a banner,
# fsevents is macOS-only).
RUN npm ci --ignore-scripts

# Only what `npm run start` reads; nothing else from the build context.
COPY --chown=node notice.js craco.config.js tsconfig.json tsconfig.path.json ./
COPY --chown=node .eslintrc.js .eslintignore .prettierrc.json .prettierignore ./
COPY --chown=node scripts ./scripts
COPY --chown=node public ./public
COPY --chown=node src ./src
