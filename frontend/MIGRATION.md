# React 迁移说明

本前端由 Vue 3 版用 React 19 + Arc UI 重写而来，2026-11-02 切换为生产前端（Vue 版已删除），构建产物输出到 `backend/internal/web/dist` 由后端嵌入。

## 移植上游改动

上游（Wei-Shaw/sub2api）仍是 Vue 前端，合并上游后需要手动把 `frontend/` 下的改动移植过来。切换时 Vue 版与本前端对齐到提交 `3c0200d35`；之后每次合并上游，先看上游 Vue 前端的增量：

```bash
git diff <上次已移植的上游提交>..<本次上游提交> -- frontend/src
```

`api/`、`types/`、`utils/`、`constants/`、`i18n/locales/` 基本可以直接对照复制；组件与页面按下面的差异改写。

| 移植时间 | 上游提交 | 说明 |
| --- | --- | --- |
| 2026-10-28 | `958812fc0` | 切换前最后一次合并的上游 |
| 2026-11-08 | `6b4b37db4` | 上游 v0.2.20：管理 MCP、注册邮箱黑名单、管理员密钥全权模式、Grok 模型目录诊断、OpenAI 生图尺寸档位等 |
| 2026-11-11 | `530c5e3a4` | 上游 v0.2.21：OpenAI 30m/12h 缓存写入价、Claude Fable/Mythos 5.2、账号用量刷新保留数据、Antigravity 主动查询、密钥列表不等用量统计、充值倍率 6 位小数、设置保存浮标 |
| 2026-11-18 | `2af3f1e15` | 上游 v0.2.22–v0.2.23：分组强制 Ultra Fast、渠道 Ultra Fast 倍率与 Bedrock 兼容布尔化、OpenAI 透传按账号模型筛选、模型白名单拒绝通配符、OpenAI 额度刷新失败提示与采样时间、国产厂商额度快照与手动探测优先级、GPT-6.2 Sol/Astra 与 Gemini 4 Carbon、用户端端点分布隐藏账号成本 |
| 2026-11-23 | `328db26f4` | 上游 v0.2.24：Claude OAuth/Setup Token 5h·7d 窗口成本估算与按会话窗口刷新用量、批量编辑独立修改透传模型筛选、频繁手动刷新令牌提醒、模型广场复制模型 ID、联网搜索 Exa 提供商 |
| 2026-11-25 | `0f6671457` | 上游 v0.2.25：按账号同步上游分组名称与备注（表单按钮、自动同步开关、列表行内同步）、请求头覆写身份上报变量（变量选择、行内校验与发送示例）、错误详情展示身份上报请求头 |
| 2026-11-30 | `f53641e53` | 上游 v0.2.26：账号今日统计与 30 天统计显示上游错误数、Antigravity 今日用量行与两位小数配额百分比、代理选择器账号数移到右侧并在打开账号弹窗时刷新、代理列表出口 IP 与检测时间、渠道向用户显示实际响应模型、用量表用户名列与导出、提示浮层限制在视口内（HelpTooltip 与用量表明细）、风控生图安全拒绝、第三方首登建号不再按全局开关隐藏验证码、请求错误详情同时显示请求方与账号 |
| 2026-12-05 | `eb413d9b3` | 上游 v0.2.27 及之后：风控内容审计排除账户（设置选择器与审计记录概览）、分组保留上游隐藏的 Codex 自动模式开关、创建账号可选自动停调阈值（平台清单与后端白名单共用）、Antigravity 刷新令牌导入保留选项、CC Switch 导入 OpenAI 时选择 Codex HTTP/WebSocket、Codex 配置移除已废弃键、用户列表用量排序改由后端分页前完成与移动端布局、用户用量明细可点按展开、密钥与用量统计失败显示不可用而非 0、管理端用量导出按数值导出生图费用、代理搜索去空白、配额查询区分令牌过期与认证失败 |
| 2026-12-11 | `741c287a7` | 上游 v0.2.28：Ollama Cloud 成为独立账号平台（创建弹窗聚合平台行的 Ollama 卡片、legacy 滚动窗口 / credits 月度信用池两种账号模式、月度信用额度输入与 60/300 快捷值、默认预填已定价模型白名单、credits 模式隐藏并清除账号级停调阈值；编辑弹窗回填协议与端点、切换协议或模式时保留自定义端点、历史 extra.allowed_models 回填并清理；批量编辑同步各协议端点）、Ollama 用量单元格按模式显示窗口或月池进度与余额并解释不合格原因、OpenAI OAuth 账号 Codex 请求压缩开关、自动使用重置卡按 5h/7d 窗口分别启用、渠道监控新增 Ollama Cloud 提供商、用户平台配额保留前端未收录的平台行、组合路由预览显示候选平台与账号模型/账号池来源 |
| 2026-12-19 | `e1f344e18` | 上游 v0.2.29–v0.2.30+：GPT-6.3 Astra 模型白名单/预设映射/OpenCode 配置、OpenAI API Key 忽略上游 default 档位计费降级开关（创建/编辑仅自定义 Base URL 可启用且改地址时重置并显示提示、批量编辑同步开关）、Codex 视频读取桥接（`codex_video_read_bridge`，渠道 OpenAI 区块三态、账号创建/编辑/批量编辑对 OAuth 三态与 API Key 显式开关，编辑态隐藏 Spark 影子并清理旧键）、全平台分组密钥 CC Switch 导入支持选择 Claude / Codex HTTP / Gemini、用量清理弹窗限制为受支持筛选并展示清理范围预览（`mode="cleanup"` 隐藏 `native_compaction_v2`，`UsageView` 传入 `modelOptions`）、用量表将 Gemini 思考档位变体返回基础模型识别为变体而非不一致、密钥用量页卸载时停止环形动画调度、`/payment/result` 路由改用中性标题 `payment.result.title`、补充 PWA `manifest.webmanifest` |

## 与 Vue 版的差异

- `i18n/`：使用 `@intlify/core-base`（vue-i18n 的框架无关内核），消息格式不变。组件内用 `useI18n()`，组件外直接 `import { t } from '@/i18n'`。
- `stores/`：Pinia store 换成 Zustand，状态与方法同名。组件内用 `useAppStore(selector)`，组件外用 `useAppStore.getState()`。
- `constants/platformCatalog.ts`、`constants/platforms.ts`、`utils/ipGeoLookup.ts`：Vue 响应式换成模块状态加订阅函数，导出 API 不变。
- 主题：`<html data-theme>` 与 `data-accent="retoo"`，沿用 localStorage 键 `theme`；未保存时跟随系统。
- 路由：`router/routes.ts` 与 Vue 路由表一一对应（路径、名称、meta）。守卫是 `router/guard.ts` 中的纯函数，由每条路由的 loader 调用；页面全部懒加载。
- 布局：`AppLayout`（侧边栏外壳）与 `AuthLayout`（登录类页面）作为父路由，页面内不再包裹布局组件；登录页的页脚插槽改用 `<AuthFooter>`。
- 新增文案放在 `i18n/locales/{en,zh}/shell.ts`，与 Vue 共享的语言文件保持原样。
- Arc Pro 文件清单见仓库根目录 `NOTICE`，新增 Pro 组件时同步更新。

## 常用命令

```bash
pnpm install
pnpm dev          # 默认端口 3001，代理到 VITE_DEV_PROXY_TARGET（默认 http://localhost:8080）
pnpm run lint:check
pnpm run test:run
pnpm run build
```

Arc 组件通过 shadcn CLI 安装（`components.json` 已配置 `@uiarc` 与 `@uiarc-pro`，Pro 需要环境变量 `ARC_PRO_TOKEN`）：

```bash
npx shadcn@latest add @uiarc/<id>
npx shadcn@latest add @uiarc-pro/<id>
```
