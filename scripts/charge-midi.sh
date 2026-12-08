#!/usr/bin/env bash
# Test de charge « service du midi » (B24) sur une base locale jetable :
# 30 caisses et 30 visiteurs en ligne passent des commandes pendant 60 secondes.
# Usage : PGURL=postgresql://postgres@localhost:5432/postgres scripts/charge-midi.sh [secondes] [clients]
set -euo pipefail
cd "$(dirname "$0")/.."
DUREE="${1:-60}"
CLIENTS="${2:-30}"
BASE="restoeat_charge_$$"
ADMIN_URL="${PGURL:-postgresql://postgres@localhost:5432/postgres}"
URL="${ADMIN_URL%/*}/$BASE"

psql "$ADMIN_URL" -qc "create database $BASE"
trap 'psql "$ADMIN_URL" -qc "drop database if exists $BASE with (force)"' EXIT
psql "$URL" -q -v ON_ERROR_STOP=1 -f scripts/simulation-supabase.sql
for migration in supabase/migrations/*.sql; do
  psql "$URL" -q -v ON_ERROR_STOP=1 -f "$migration"
done
psql "$URL" -q -v ON_ERROR_STOP=1 -f scripts/charge/preparation.sql >/dev/null

echo "Caisse : $CLIENTS clients pendant $DUREE s, en même temps que $CLIENTS visiteurs en ligne."
pgbench "$URL" -n -c "$CLIENTS" -j 4 -T "$DUREE" -f scripts/charge/caisse.sql > /tmp/charge-caisse.txt 2>&1 &
pgbench "$URL" -n -c "$CLIENTS" -j 4 -T "$DUREE" -f scripts/charge/en-ligne.sql > /tmp/charge-en-ligne.txt 2>&1 || true
wait
for fichier in /tmp/charge-caisse.txt /tmp/charge-en-ligne.txt; do
  echo "== $fichier"
  grep -E "number of transactions actually processed|number of failed|latency average|tps =" "$fichier" || cat "$fichier"
done
psql "$URL" -At -c "select 'Commandes enregistrées : ' || count(*) || ', numéros en double : ' ||
  (select count(*) from (select numero from public.commandes group by restaurant_id, jour_service, numero having count(*) > 1) d)
  from public.commandes"
