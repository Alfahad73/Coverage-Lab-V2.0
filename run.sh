#!/bin/sh
# Runs the recorder in this window. Ctrl+C saves and stops it.
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1
node=node
[ -x "$here/.node/bin/node" ] && node="$here/.node/bin/node"
cd "$here/coverage-lab" || exit 1
exec "$node" --disable-warning=ExperimentalWarning src/main.ts
