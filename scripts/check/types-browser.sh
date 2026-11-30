#!/usr/bin/env bash
# The check's browser type-check: tsc over test/browser/tsconfig.json, the browser cases' in-page
# modules, against the declarations dist/ ships. It reads dist/, so the build runs first.
set -euo pipefail
cd "$(dirname "$0")/../.."
scripts/preflight.sh
tsc --noEmit -p test/browser
