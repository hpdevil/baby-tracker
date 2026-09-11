#!/bin/bash
# 主机侧日备：打包 data（库+照片）和 .env
# Docker 容器内另有 AUTO_BACKUP=1 日备到 data/backups/*.db
#
# 用法：
#   APP=/path/to/baby-tracker ./scripts/backup-data.sh
# 或把下面 APP/OUT 改成你的路径后：
#   crontab -e
#   15 3 * * * /opt/baby-tracker/scripts/backup-data.sh

set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

# 脚本所在仓库根目录（可被环境变量覆盖）
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
APP=${APP:-$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)}
OUT=${OUT:-"$APP/backups-host"}
KEEP_DAYS=${KEEP_DAYS:-14}
STAMP=$(date +%Y%m%d-%H%M)
LOG=${LOG:-"$OUT/baby-backup.log"}

mkdir -p "$OUT"

if [ ! -d "$APP/data" ]; then
  echo "$(date '+%F %T') 失败：没有 $APP/data" >> "$LOG"
  exit 1
fi

TAR="$OUT/baby-data-$STAMP.tar.gz"
# 只打包数据，不含代码
if [ -f "$APP/.env" ]; then
  tar czf "$TAR" -C "$APP" data .env
else
  tar czf "$TAR" -C "$APP" data
fi

find "$OUT" -maxdepth 1 -name 'baby-data-*.tar.gz' -mtime +"$KEEP_DAYS" -delete

echo "$(date '+%F %T') 完成 $TAR ($(du -h "$TAR" | awk '{print $1}'))" >> "$LOG"
