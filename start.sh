#!/usr/bin/env sh
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Install Node.js 18+ from https://nodejs.org first."; exit 1; }
[ -d node_modules ] || npm install --no-audit --no-fund || exit 1
npm start
