# syntax=docker/dockerfile:1
#
# Wingbits Coverage Lab V2.0. Two stages: build the web page, then a small runtime
# image with Node, the code, the built page and the runtime dependencies.
# Node runs the TypeScript directly, so there's no compile step for the server.
# Works on 64-bit Intel/AMD and 64-bit ARM (Raspberry Pi 3, 4, 5 with a 64-bit OS).
#
#   docker compose up -d --build        (see docs/install/docker.md)

# The page is the same on every platform, so it's built once, natively, rather than
# under emulation for each platform of a multi-platform build.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY web ./web
RUN npx tsc -p tsconfig.json --noEmit \
 && npx tsc -p web/tsconfig.json \
 && npx vite build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    DATA_DIR=/data \
    BIND=0.0.0.0 \
    PORT=8505 \
    SQLITE_TMPDIR=/data/.tmp
# openssl makes the certificate when access from other devices is turned on.
RUN apk add --no-cache openssl
COPY --chown=node:node package.json package-lock.json ./
# better-sqlite3 ships ready-made binaries (Linux x64 and arm64, glibc and musl)
# and picks the right one at run time. --ignore-scripts stops npm trying to
# compile it, which would fail: there's no compiler in this image. Its C source
# and the Windows and macOS binaries aren't needed.
RUN npm ci --omit=dev --ignore-scripts \
 && npm cache clean --force \
 && cd node_modules/better-sqlite3 \
 && rm -rf deps src prebuilds/win32-* prebuilds/darwin-* \
 && mkdir -p /data \
 && chown node:node /data
COPY --chown=node:node src ./src
COPY --chown=node:node docker ./docker
COPY --chown=node:node LICENSE NOTICE ./
COPY --chown=node:node --from=build /build/dist/web ./dist/web
USER node
VOLUME /data
EXPOSE 8505
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD if [ "$CL_LAN" = 1 ]; then p=https; else p=http; fi; wget -q --no-check-certificate -O /dev/null "$p://127.0.0.1:${PORT}/api/access/status" || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "docker/start.mjs"]
