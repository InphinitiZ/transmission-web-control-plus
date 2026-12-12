#!/bin/sh
# Transmission Web Control Plus installs only a local, verified package.
set -eu
exec python3 "$(dirname "$0")/webui.py" "$@"
