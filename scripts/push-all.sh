#!/usr/bin/env bash
# 本机改完后双推：Gitea(origin push) + Gitee。服务器从 Gitee pull。
set -euo pipefail
cd "$(dirname "$0")/.."

branch="$(git rev-parse --abbrev-ref HEAD)"
echo "Pushing $branch → origin (Gitea/GitHub push URL) …"
git push origin "$branch"

if git remote get-url gitee >/dev/null 2>&1; then
  echo "Pushing $branch → gitee …"
  git push gitee "$branch"
else
  echo "WARN: remote 'gitee' not configured; skip. Add: git remote add gitee https://gitee.com/haibinliu/baby-tracker.git"
fi

echo "Done. Server: git pull (Gitee) then docker compose build --no-cache && docker compose up -d"
