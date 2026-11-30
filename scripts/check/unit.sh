#!/usr/bin/env bash
# The check's unit step: the unit tier under node --test, on the lint and a pack of the build. It
# reads dist/, so the build runs first.
set -euo pipefail
cd "$(dirname "$0")/../.."
scripts/preflight.sh
node --test 'test/unit/*.test.ts'
