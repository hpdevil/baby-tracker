# 前端 UI 配色规范

配色通过 `src/style.css` 的 CSS 变量驱动，**自动支持日间 / 夜间模式**。

## 日间模式对比度加强

| Token | 色值 | 用途 |
|-------|------|------|
| `text-cocoa` | `#4A3828` | 正文（比原 `#8C7462` 更深） |
| `text-muted` | `#6B6560` | 标签 / 时间戳 |
| `text-btn-milk-text` | `#1F4A42` | 喂奶按钮文字 |
| `text-btn-diaper-text` | `#6B3218` | 换尿布按钮文字 |
| `text-btn-sleep-text` | `#1E3A5C` | 睡觉按钮文字 |

快捷按钮增加 `border-2` + 对应 `border-btn-*-border` 描边，提升可辨识度。

## 夜间模式

在 `<html>` 添加 `.dark` 类切换。右上角主题按钮循环：

**日间 → 夜间 → 自动（跟随系统）**

偏好保存在 `localStorage` 键 `baby_tracker_theme`。

## iPad 适配

| 设备 | 断点 | 内容区最大宽度 |
|------|------|----------------|
| iPhone | 默认 | 430px |
| iPad mini 等 | ≥768px | 600px |
| iPad Air 11" 等 | ≥1024px | 720px |

- 首页 ≥768px：左侧概览+快捷按钮，右侧今日动态双栏
- 统计页 ≥768px：图表两列网格
- 快捷按钮、字号在 iPad 上自动放大

## 语义化类名

见 `style.css` 中 `@theme` 块，统一使用 `bg-warm`、`text-cocoa`、`bg-btn-milk`、`text-status-safe` 等，禁止硬编码 hex。
