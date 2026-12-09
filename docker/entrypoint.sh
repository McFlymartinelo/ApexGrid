#!/bin/sh
# Applies pending migrations once per container start, then runs the command.
# The worker sets MIGRATE_ON_START=0 so only the app migrates.
set -eu

if [ "${MIGRATE_ON_START:-1}" = "1" ]; then
  echo "[entrypoint] applying database migrations…"
  node dist/migrate.cjs
fi

exec "$@"
