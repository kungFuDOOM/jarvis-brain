#!/bin/bash
# One step rebuild: installs the two build dependencies when missing, then writes index.html.
set -e
cd "$(dirname "$0")/.."
[ -d node_modules/three ] || npm install --no-audit --no-fund
node tools/build.mjs
