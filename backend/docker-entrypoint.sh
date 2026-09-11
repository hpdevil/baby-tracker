#!/bin/sh
set -e

DB_FILE="${DB_PATH:-/data/baby_tracker.db}"
DATA_DIR="${DB_FILE%/*}"

echo "[entrypoint] 准备数据目录: $DATA_DIR"
mkdir -p "$DATA_DIR"
chmod 777 "$DATA_DIR" 2>/dev/null || true

# 切勿在每次启动时删除 -wal/-shm：WAL 模式下会丢掉未 checkpoint 的写入。
# 仅 RESET_DB=1 时清理整库。
if [ "${RESET_DB:-0}" = "1" ]; then
  echo "[entrypoint] RESET_DB=1，删除旧数据库（含 WAL）"
  rm -f "$DB_FILE" "${DB_FILE}-wal" "${DB_FILE}-shm" "${DB_FILE}-journal"
fi

echo "[entrypoint] 启动应用..."
exec node server.js
