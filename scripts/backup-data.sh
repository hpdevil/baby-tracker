#!/bin/bash
# CentOS 7 计划任务用：每天备份 data（库+照片）和 .env
# 安装见文件末尾注释

set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

APP=/opt/baby-tracker
OUT=/opt/baby-backups
KEEP_DAYS=14
STAMP=$(date +%Y%m%d-%H%M)
LOG=/var/log/baby-backup.log

mkdir -p "$OUT"

if [ ! -d "$APP/data" ]; then
  echo "$(date '+%F %T') 失败：没有 $APP/data" >> "$LOG"
  exit 1
fi

TAR="$OUT/baby-data-$STAMP.tar.gz"
# 只打包数据，不含代码
tar czf "$TAR" -C "$APP" data .env 2>/dev/null || tar czf "$TAR" -C "$APP" data

find "$OUT" -maxdepth 1 -name 'baby-data-*.tar.gz' -mtime +$KEEP_DAYS -delete

echo "$(date '+%F %T') 完成 $TAR ($(du -h "$TAR" | awk '{print $1}'))" >> "$LOG"
