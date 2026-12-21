# 👶 宝宝成长记录 Web App

专为全家人使用的新生儿成长记录与提示 Web App，适配手机屏幕，支持单手操作。

## 技术栈

- **前端**: Vue 3 + Vite + Tailwind CSS + Vant UI
- **后端**: Node.js 22+ + Express + SQLite
- **通知**: Bark（iPhone）/ 微信推送（可选）
- **CI**: GitHub Actions（后端校验 + 前端构建）

## 快速开始

需要 **Node.js >= 22**（项目根目录有 `.nvmrc`）

```bash
nvm use 22

# 终端 1 — 后端
cd backend
cp .env.example .env   # 填入 BARK_DEVICE_KEYS
npm run dev            # http://localhost:5252

# 终端 2 — 前端
cd frontend
npm run dev            # http://localhost:5173
```

### iPad / 局域网访问

前端 dev 服务已开启局域网访问（`0.0.0.0:5173`），在同一 WiFi 下用 iPad 打开 `http://<你的电脑IP>:5173`。API 通过 Vite 代理转发到本机 backend，**两个服务都必须运行**。

## 导航结构

底栏 4 项：**首页 · 时光轴 · 饮食 · 统计**

- **参考**（WHO/AAP 育儿提示）已从底栏移至**首页顶栏徽章**，点击进入 `/tips`
- 夜间模式页、导出页等从首页或设置入口进入

## 主要功能

### 首页
- 顶栏：宝宝名、出生天数、**参考**徽章
- **此刻**卡片：上次喂奶/睡眠、今日概览、洞察告警（与喂奶超时去重）
- 快捷记录：喂奶、换尿布、吐奶、辅食、睡觉等
- 今日动态流（左滑删除）
- 合并 API：`GET /api/records/home` 一次拉取 timeline、概览、睡眠、告警

### 喂奶
- 四种类型：母乳亲喂 / 奶粉 / 瓶喂母乳 / **深度水解**
- 弹性按需提示（绿/黄/红），阈值见 `frontend/src/lib/feedingTypes.js`
- 后端定时检查超时 + Bark 推送

### 饮食 / 吐奶 / 辅食
- 独立「饮食」Tab 记录妈妈饮食
- 首页快捷吐奶、辅食；统计与导出均含吐奶、辅食、饮食数据

### 时光轴
- 按天照片墙，支持点赞、评论
- **按月筛选**快速跳转

### 统计
- 本周小结（含吐奶、妈妈饮食）
- 喂奶量趋势 + **按类型堆叠图**
- 泵奶、吐奶、辅食、睡眠、体温、大小便、WHO 生长曲线
- 分阶段加载：先展示核心喂奶图表，其余图表异步加载

### 导出给医生
- 日期范围摘要 + 明细表（含吐奶、辅食、饮食）

## Bark 通知配置

1. App Store 安装 [Bark](https://apps.apple.com/cn/app/bark-customed-notifications/id1403753865)
2. 打开 App 复制设备 Key
3. **多家庭**：在 App「设置 → 通知」里为**本家庭**粘贴 Key（互不串台）
4. **机主家庭**仍可把 Key 放在服务器 `.env` 的 `BARK_DEVICE_KEYS`，并开启「使用服务器 Bark」（升级后最早创建家庭默认如此）

## 项目结构

```
├── frontend/src/
│   ├── composables/useFeedingStatus.js
│   ├── lib/feedingTypes.js          # 前后端一致的类型与阈值
│   ├── views/HomeView.vue
│   └── components/MomentCard.vue
├── backend/
│   ├── lib/alerts.js                # 洞察告警
│   ├── lib/dayRecords.js            # 单日聚合
│   ├── routes/records.js            # /today, /home
│   └── services/feedingReminder.js
├── .github/workflows/ci.yml
└── README.md
```

## 部署（Docker）

单容器提供网页 + API，默认端口 **5252**。

```bash
cp .env.example .env
docker compose up -d --build
curl http://localhost:5252/api/health
```

浏览器访问：`http://你的ECS公网IP:5252`。阿里云安全组入方向放行 **5252/TCP**。数据持久化在 Docker volume `baby-data`。

### 本地手动部署

```bash
cd frontend && npm run build
cp -r dist ../backend/public
cd ../backend && npm start
```

## 故障排查

1. 确认 backend 终端显示完整 `/api/*` 路由列表
2. 若只有旧版路由，**重启 backend**：`Ctrl+C` 后重新 `npm run dev`
3. `node -v` 应 ≥ 22
4. 首页顶部黄色警告条 = 后端未连接
