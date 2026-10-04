#!/usr/bin/env sh
# Manual smoke test for `kwiva dev` (UC-2 API slice).
#
#   1. start the server:   bun run --cwd examples/01-todo-app dev
#   2. run this script:    sh examples/01-todo-app/smoke.sh
#
set -e
BASE=${BASE:-http://localhost:3000}

echo "GET /api/todos"
curl -s "$BASE/api/todos"
echo

echo "POST /api/todos"
curl -s -X POST "$BASE/api/todos" \
  -H 'content-type: application/json' \
  -d '{"title":"Ship v1"}'
echo

echo "GET /api/todos (after create)"
curl -s "$BASE/api/todos"
echo
