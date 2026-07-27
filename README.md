# 👶 宝宝成长记录 Web App

专为全家人使用的新生儿成长记录与提示 Web App，适配手机屏幕，支持单手操作。

## 技术栈

- **前端**: Vue 3 + Vite + Tailwind CSS + Vant UI
- **后端**: Node.js + Express + SQLite
- **通知**: Bark（iPhone）/ 微信推送（可选）

## 快速开始

需要 **Node.js >= 22**（项目根目录有 `.nvmrc`）

```bash
nvm use 22             # 重要！必须用 Node 22

# 终端 1 — 后端
cd backend
cp .env.example .env   # 填入 BARK_DEVICE_KEYS
npm run dev            # http://localhost:5252

# 终端 2 — 前端
cd frontend
npm run dev            # http://localhost:5173
```

### iPad 访问

前端 dev 服务已开启局域网访问（`0.0.0.0:5173`），在同一 WiFi 下用 iPad 打开：

```
http://<你的电脑IP>:5173
```

API 请求会通过 Vite 代理转发到本机 backend，**两个服务都必须运行**。

### 保存失败排查

1. 确认 backend 终端显示：`路由: /api/auth /api/feeding /api/diaper /api/sleep ...`
2. 若只有旧版路由，**重启 backend**：`Ctrl+C` 后重新 `npm run dev`
3. 确认 Node 版本：`node -v` 应 ≥ 22
4. 首页顶部出现黄色警告条 = 后端未连接

## 功能（第一阶段）

### 首页
- 宝宝信息 + 出生天数
- **弹性按需喂养提示卡片**（绿/黄/红三色，根据母乳/奶粉不同阈值）
- 今日概览（喂奶量、臭臭、睡眠）
- 超大快捷按钮（喂奶已实现，换尿布/睡觉待开发）
- 今日动态流（左滑删除）

### 喂奶模块
- 三种类型：母乳亲喂 / 奶粉 / 瓶喂母乳
- 智能提示逻辑（见 `frontend/src/composables/useFeedingStatus.js`）
- 后端定时检查超时 + Bark 推送

### 登录
- 家庭暗号 + 角色，LocalStorage 永久登录

## Bark 通知配置

1. App Store 安装 [Bark](https://apps.apple.com/cn/app/bark-customed-notifications/id1403753865)
2. 打开 App 复制设备 Key
3. 填入项目根目录 `.env` 的 `BARK_DEVICE_KEYS`（两人用逗号分隔）
4. 爱人装好 Bark 后，把她的 Key 追加到同一行，逗号隔开

## 项目结构

```
├── frontend/          # Vue 3 前端
│   └── src/
│       ├── composables/useFeedingStatus.js  # 核心提示逻辑
│       ├── components/FeedingStatusCard.vue   # 状态卡片
│       └── components/FeedingForm.vue         # 喂奶表单
├── backend/           # Express 后端
│   ├── db/database.js           # SQLite 建表
│   ├── routes/feeding.js        # 喂奶 API
│   └── services/
│       ├── notification.js      # Bark / 微信推送
│       └── feedingReminder.js   # 定时提醒逻辑
└── README.md
```

## 部署（阿里云 Docker）

单容器提供网页 + API，默认端口 **5252**，无需 Nginx。

```bash
# 1. 配置（根目录 .env 已含 Bark Key 时跳过）
cp .env.example .env

# 2. 构建启动
docker compose up -d --build

# 3. 验证
curl http://localhost:5252/api/health
```

浏览器访问：`http://你的ECS公网IP:5252`

**阿里云安全组**：入方向放行 **5252/TCP**。

数据持久化在 Docker volume `baby-data`，重建容器不丢记录。

### 本地手动部署

```bash
cd frontend && npm run build
cp -r dist ../backend/public
cd ../backend && npm start
# http://localhost:5252
```

