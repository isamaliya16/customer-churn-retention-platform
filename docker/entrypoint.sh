#!/bin/sh
# Container start-up: migrate the database, optionally create the first admin, then serve with Gunicorn.
set -e
flask --app wsgi db upgrade
if [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_PASSWORD" ]; then
  flask --app wsgi create-admin --email "$ADMIN_EMAIL" --password "$ADMIN_PASSWORD"
fi
exec gunicorn wsgi:app --bind 0.0.0.0:8000 --workers "${WEB_CONCURRENCY:-2}" --timeout 120 --access-logfile -
