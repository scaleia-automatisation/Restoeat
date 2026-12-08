#!/usr/bin/env bash
# Sauvegarde de la base de production (B24).
# Lit l'adresse de la base dans le fichier d'environnement (variable SUPABASE_DB_URL)
# sans jamais l'afficher, puis écrit un export compressé et horodaté.
# Usage : scripts/sauvegarde.sh [fichier-env] [dossier-de-sortie]
#   fichier-env       par défaut : restoeat.env à la racine du projet
#   dossier-de-sortie par défaut : sauvegardes/ (ignoré par git)
# Les sauvegardes automatiques quotidiennes de Supabase restent la première protection ;
# ce script donne une copie supplémentaire, conservée hors de Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
FICHIER_ENV="${1:-restoeat.env}"
SORTIE="${2:-sauvegardes}"
GARDER_JOURS="${GARDER_JOURS:-30}"

if [ ! -f "$FICHIER_ENV" ]; then
  echo "Fichier d'environnement introuvable : $FICHIER_ENV" >&2
  exit 1
fi
# Lecture de la seule variable utile, sans « source » (le fichier n'est pas exécuté).
URL="$(grep -E '^SUPABASE_DB_URL=' "$FICHIER_ENV" | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
if [ -z "$URL" ]; then
  echo "SUPABASE_DB_URL est absente de $FICHIER_ENV." >&2
  exit 1
fi

mkdir -p "$SORTIE"
chmod 700 "$SORTIE"
FICHIER="$SORTIE/restoeat-$(date -u +%Y%m%d-%H%M%S).dump"
# Format personnalisé de pg_dump : compressé, restaurable table par table avec pg_restore.
# Seuls les schémas de l'application sont exportés (pas les schémas internes de Supabase).
PGCONNECT_TIMEOUT=15 pg_dump --dbname="$URL" --format=custom --no-owner --no-privileges \
  --schema=public --schema=prive --schema=auth --file="$FICHIER"
chmod 600 "$FICHIER"
echo "Sauvegarde écrite : $FICHIER ($(du -h "$FICHIER" | cut -f1))"

# Vérification : la sauvegarde doit pouvoir être relue.
pg_restore --list "$FICHIER" > /dev/null
echo "Sauvegarde relue avec succès."

# Rotation : suppression des sauvegardes de plus de GARDER_JOURS jours.
find "$SORTIE" -name 'restoeat-*.dump' -type f -mtime +"$GARDER_JOURS" -print -delete
