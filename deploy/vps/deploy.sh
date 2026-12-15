#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/zoom-pro}"
DUMP_FILE="${1:-}"
COMPOSE=(docker compose -f "$APP_DIR/docker-compose.prod.yml" -p zoom-pro)

cd "$APP_DIR"

test -f .env || { echo "Missing $APP_DIR/.env" >&2; exit 1; }
test -f docker-compose.prod.yml || { echo "Missing docker-compose.prod.yml" >&2; exit 1; }

echo "Checking Docker Compose configuration..."
"${COMPOSE[@]}" config --quiet

echo "Starting PostgreSQL..."
"${COMPOSE[@]}" up -d postgres
"${COMPOSE[@]}" exec -T postgres sh -c 'until pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"; do sleep 2; done'

if [[ -n "$DUMP_FILE" ]]; then
  test -f "$DUMP_FILE" || { echo "Database dump not found: $DUMP_FILE" >&2; exit 1; }
  echo "Restoring database dump into the existing database..."
  cat "$DUMP_FILE" | "${COMPOSE[@]}" exec -T postgres psql -U "${POSTGRES_USER:-vzt_user}" -d "${POSTGRES_DB:-vzt_system}" -v ON_ERROR_STOP=1
fi

echo "Starting migration and application..."
"${COMPOSE[@]}" up -d --build --pull always

"${COMPOSE[@]}" ps
"${COMPOSE[@]}" exec -T backend wget -qO- http://127.0.0.1:5000/health

echo "Deployment completed."
