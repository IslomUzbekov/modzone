#!/bin/sh
set -eu
python manage.py verify_store_identity
python manage.py collectstatic --noinput
exec gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 2 --timeout 30 --graceful-timeout 30 --no-control-socket
