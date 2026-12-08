#!/usr/bin/env bash
# Teste les migrations et les tests pgTAP sur un PostgreSQL local (sans Docker).
# Prérequis : PostgreSQL 15+ avec l'extension pgTAP, et pg_prove.
# Usage : PGURL=postgresql://postgres@localhost:5432/postgres scripts/test-db-sans-docker.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BASE="restoeat_test_$$"
ADMIN_URL="${PGURL:-postgresql://postgres@localhost:5432/postgres}"
URL="${ADMIN_URL%/*}/$BASE"

psql "$ADMIN_URL" -qc "create database $BASE"
trap 'psql "$ADMIN_URL" -qc "drop database if exists $BASE with (force)"' EXIT

psql "$URL" -q -v ON_ERROR_STOP=1 -f scripts/simulation-supabase.sql
for migration in supabase/migrations/*.sql; do
  echo "Migration : $migration"
  psql "$URL" -q -v ON_ERROR_STOP=1 -f "$migration"
done
pg_prove -d "$URL" supabase/tests/*.test.sql
