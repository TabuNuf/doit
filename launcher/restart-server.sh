#!/bin/sh
# Restarts the board's server on the commit checked out here, so a new commit shows without
# a manual restart. Does nothing when no server runs, when it runs from another folder (a
# worktree's commit must not replace the main checkout's server), or when it is already current.
# The Mac app adopts the new process (desktop/serverProcess.js, tick).
cd "$(dirname "$0")/.." || exit 1
here=$(pwd -P)
PORT="${DOIT_PORT:-4317}"

pid=$(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1)
[ -n "$pid" ] || exit 0
cwd=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
[ "$cwd" = "$here" ] || exit 0
launcher/check-server.sh
[ $? -eq 3 ] || exit 0

launcher/stop-server.sh
DOIT_SKIP_PULL=1 launcher/start-server.sh >/dev/null || exit $?
i=0
while [ $i -lt 40 ]; do
  launcher/check-server.sh && { echo "Doit server restarted on $(git rev-parse --short HEAD)."; exit 0; }
  sleep 0.25; i=$((i+1))
done
echo "Doit server did not come back; see ~/Library/Application Support/Doit/server.log." >&2
exit 1
