#!/usr/bin/env bash
# The check's test type-check: tsc over tsconfig.test.json, the Node-side tests, their helpers,
# the scripts' TypeScript, and the agent area, never emitting.
set -euo pipefail
cd "$(dirname "$0")/../.."
scripts/preflight.sh
tsc -p tsconfig.test.json
