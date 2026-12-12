#!/usr/bin/env bash
# Run from Git Bash inside the unpacked folder. Creates github.com/chiuta/OGLINDA and pushes main.
set -euo pipefail
git init -q -b main 2>/dev/null || true
git add -A
git -c user.name="Alexandru-Ionuț Chiuță (Alexio)" -c user.email="alexio@trom.tf" commit -qm "OGLINDA 0.1.0: local-first cross-browser tester (clean-room, Apache-2.0)"
gh repo create chiuta/OGLINDA --public --source . --push
