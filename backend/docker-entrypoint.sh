#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  echo "[startup] Applying Prisma database migrations..."
  npx prisma migrate deploy
fi

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "[startup] Running idempotent seed script..."
  npx tsx prisma/seed.ts
fi

echo "[startup] Starting process: $@"
exec "$@"
