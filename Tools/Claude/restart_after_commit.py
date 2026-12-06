#!/usr/bin/env python3
"""Claude Code PostToolUse hook: restarts the board's server after a Bash call that ran git.

A commit, merge or reset changes the code the server should run; launcher/restart-server.sh
decides whether a restart is due, so this only filters out Bash calls that cannot matter.
"""
import json
import os
import subprocess
import sys

try:
    command = json.load(sys.stdin).get("tool_input", {}).get("command", "")
except ValueError:
    sys.exit(0)
if "git " not in command:
    sys.exit(0)
script = os.path.join(os.environ.get("CLAUDE_PROJECT_DIR", "."), "launcher", "restart-server.sh")
result = subprocess.run([script], capture_output=True, text=True)
if result.returncode != 0:
    # Exit 2 shows the message to Claude, so a failed restart gets reported.
    print(result.stderr.strip() or "Doit server restart failed.", file=sys.stderr)
    sys.exit(2)
