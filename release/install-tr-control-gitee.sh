#!/bin/sh
# Compatibility entry point. No downloads or system-wide discovery.
set -eu
exec sh "$(dirname "$0")/install-tr-control.sh" "$@"
