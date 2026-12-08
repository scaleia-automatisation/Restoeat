#!/usr/bin/env bash
# Écrit apps/web/.env.local à partir de la base Supabase locale démarrée (pnpm db:start).
# Les clés locales ne servent qu'au développement : ce fichier n'est jamais commité.
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(pnpm exec supabase status -o env)"
cat > apps/web/.env.local <<FIN
NEXT_PUBLIC_SUPABASE_URL=${API_URL}
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${PUBLISHABLE_KEY:-$ANON_KEY}
SUPABASE_SECRET_KEY=${SECRET_KEY:-$SERVICE_ROLE_KEY}
NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000
MAILPIT_URL=${MAILPIT_URL:-${INBUCKET_URL:-}}
FIN
echo "apps/web/.env.local écrit à partir de la base locale."
