#!/bin/sh
# Runs the agent-device e2e flows on the emulator.
# The unlock secret never reaches a .ad file or a shell-visible command line:
# it is loaded from .agents/secrets.env (git-ignored) and injected as the
# replay ${UNLOCK_SECRET} variable here. Never pass replay -u on a script
# carrying the secret (retired in 0.21.41 anyway: ADR 0012 never edits .ad).
set -e
. ./.agents/secrets.env
export UNLOCK_SECRET="$ARGENT_SECRET_DEV_UNLOCK"
if [ "$#" -gt 0 ]; then
  exec agent-device replay "$1" --platform android --serial emulator-5554 --session tiro-e2e --timeout 400000 -e UNLOCK_SECRET="$UNLOCK_SECRET"
fi
exec agent-device test 'e2e/flows/*.ad' --platform android --serial emulator-5554 --session tiro-e2e --timeout 400000 --artifacts-dir test-artifacts -e UNLOCK_SECRET="$UNLOCK_SECRET"
