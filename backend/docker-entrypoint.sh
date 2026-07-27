#!/bin/sh
set -e

DATA_DIR="${DB_PATH%/*}"
DB_FILE="${DB_PATH:-/data/baby_tracker.db}"
DATA_DIR="${DB_FILE%/*}"

echo "[entrypoint] 准备数据目录: $DATA_DIR"
mkdir -p "$DATA_DIR"
chmod 777 "$DATA_DIR"

# 清理 WAL 残留（损坏时会导致 disk I/O error）
rm -f "${DB_FILE}-wal" "${DB_FILE}-shm" "${DB_FILE}-journal" 2>/dev/null || true

if [ "${RESET_DB:-0}" = "1" ]; then
  echo "[entrypoint] RESET_DB=1，删除旧数据库"
  rm -f "$DB_FILE" "${DB_FILE}-wal" "${DB_FILE}-shm" "${DB_FILE}-journal"
fi

echo "[entrypoint] 启动应用..."
exec node server.js
