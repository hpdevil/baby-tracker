# ── Stage 1: 构建前端 ──
FROM node:22-bookworm-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# 与 vite alias @baby-shared → ../backend/shared 对齐
COPY backend/shared /app/backend/shared
RUN npm run build

# ── Stage 2: 生产运行 ──
FROM node:22-bookworm-slim
WORKDIR /app

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

COPY backend/ ./
COPY --from=frontend-build /app/frontend/dist ./public

RUN chmod +x docker-entrypoint.sh

ENV NODE_ENV=production
ENV PORT=5252
ENV DB_PATH=/data/baby_tracker.db
ENV SQLITE_JOURNAL_MODE=WAL
ENV AUTO_BACKUP=1

EXPOSE 5252
VOLUME /data

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5252)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["./docker-entrypoint.sh"]
