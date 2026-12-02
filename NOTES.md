# ChatParty 项目笔记

> 2026-12-02 建立。记录有长期价值的内容，按日期追加。

## 踩过的坑

| # | 现象 | 原因 | 规避 |
|---|---|---|---|
| 1 | 界面显示“已登录”但网页已退出 | `SessionStatus.vue:103` 用 `.session` 文件存在与否判断登录状态 | 登录状态以页面检测脚本或 Cookie 为准，文件存在只算“待验证” |
| 2 | 崩溃/强杀后重启，已退出的登录被“复活” | `createProviderSession` 建分区即自动 `loadSession` → `restoreSession`，回填旧 Cookie | restore 移出启动路径，做成显式操作 |
| 3 | 损坏的 `.session` 被下一次保存直接覆盖，数据永久丢失 | `fs.writeFile` 非原子覆盖；`loadSession` 解析失败静默返回 `null` | 临时文件 + rename 原子写；损坏时报错并保留现场 |
| 4 | 删了 `session.key` 后所有登录静默失效且无报错 | `generateEncryptionKey` 读不到 key 就生成新 key 覆盖写入，旧密文全部解不开 | 存在 `.session` 而 key 缺失时明确报错，禁止静默重建 |
| 5 | chatgpt 登录状态永远显示已登录 | `WebView.vue:386-388` 硬编码 `isLoggedIn=true`（防脚本执行检测） | 改查关键 Cookie 存在性 |
| 6 | 以为存在 `app-storage` JSON 配置存储，实际从未生效 | `IPCHandler.ts:956-1012` 实现了 storage 通道，但 preload 未暴露、前端未调用 | 接入前先确认 preload API 链路完整 |
| 7 | `npm run prod` 窗口加载旧代码、配置迁移不生效 | `prod.js` 经 `npm exec` 转发 `--outDir`，被 npm 当作自身配置吞掉（日志有 `npm warn Unknown cli config "--outDir"`），vite 实际构建进 `dist/`，而窗口按 `VITE_OUT_DIR=dist-prod` 加载旧产物 | 需要给构建工具传参时直接调用其 JS 入口（`node vite.js build --outDir x`），不要经 `npm exec`；判断依据：看到 Unknown cli config 警告即说明参数被吞 |

**2026-12-02 更新**：第 1-5 条已在本轮修复（登录三态、移除启动自动恢复、删除快照子系统、chatgpt 改 Cookie 检查）；第 6 条表述有误——`preload.ts` 已暴露 `getStorage/setStorage/deleteStorage/clearStorage`，真正缺的是 `electron.d.ts` 类型声明和前端调用；配置迁移已在本日完成（见“配置持久化迁移”）。

## 最终采用的方案及理由

（2026-12-02）本次会话为纯分析/评审（Plan mode），未实施任何代码变更，无可记录的采用方案。

## 待办

> 2026-12-02 状态：P0 全部完成；`.session` 快照子系统已删除（含旧文件启动时一次性清理）；登录轮询与 chatgpt 检查已完成；配置迁移已完成。P2 密钥加固因快照删除而失效。

### P0 正确性

- 启动路径去掉自动 restore
- 登录状态改三态：已登录 / 未登录 / 待验证
- 会话文件原子写（临时文件 + rename）+ 损坏上报
- key 缺失时禁止静默重建
- 删除 `SessionData` 未用字段（`localStorage` / `sessionStorage` 恒为空）
- 合并 `clearSession` 与 `clear-provider-storage` 双入口

### P1 结构

- `.session` 降级为手动导出/导入备份（推荐方向）
- 配置从 localStorage 迁 `app-storage` JSON：原子写 + 版本字段 + 一次性迁移（2026-12-02 已完成）
- 登录轮询 10s → 60s + 页面可见性门控
- chatgpt 硬编码登录状态改为 Cookie 检查

### P2 安全

- 密钥改 `safeStorage`/DPAPI，或至少与密文分目录存放

### 未决

- `.session` 快照保留为手动备份，还是彻底删除、只信 Chromium 分区（推荐：保留格式、移出自动流程）

### 验证用例

- 退出登录后强杀进程再启动
- 删除 `session.key` 后启动
- 写入损坏的 `.session` 后启动
- 配置迁移前后逐项对比

## 2026-12-02 会话子系统改造（已完成）

- `SessionManager` 删除 `saveSession/loadSession/restoreSession`、AES 加密密钥、`sessions` 文件读写；`persist:<providerId>` 分区成为唯一登录来源
- 删除 `SESSION_SAVE` / `SESSION_LOAD` IPC、preload 的 `saveSession/loadSession`、对应类型定义
- 删除无调用方的 `clear-provider-storage` 独立入口，统一走 `SESSION_CLEAR`
- `SESSION_CHECK` 改为返回分区 Cookie 数量：`{ hasCookies, cookieCount }`
- 登录状态改为三态，新增 `LoginStatus`；`AICard` 和 `SessionStatus` 显示“已登录 / 待验证 / 未登录”
- WebView 登录轮询改为 60 秒且页面不可见时跳过；chatgpt 不再硬编码已登录，改查分区 Cookie
- 旧 `sessions\*.session` 与 `session.key`：应用启动时由 `cleanupLegacySessionFiles()` 一次性删除，用户清除某站点会话时也会删除该站点的旧快照
- 验证：`npm run typecheck`、ESLint（改动文件）、`vite build` 均通过（端到端验证见下方“配置持久化迁移”一节）

## 2026-12-02 配置持久化迁移（已完成）

- 新增 `src/utils/configStorage.ts`：启动时加载 `app-storage\config.json` 到内存缓存，读取同步、写入 200ms 防抖
- 首次启动把主窗口 localStorage 的全部配置键迁入 JSON，并写 `meta.json` 的 `configMigratedV1` 标记；迁移失败回退 localStorage，不丢数据
- `IPCHandler` 存储接口改为 `{ version, values }` 格式，临时文件 + rename 原子写；JSON 损坏时返回错误、不覆盖原文件
- 已替换的配置调用：`app.ts`、`layout.ts`、`chat.ts`、`discussion.ts`、`review.ts`、`agent.ts`、`summary.ts`、`AICard.vue`、`WebView.vue`、`UnifiedInput.vue`、`PromptManager.vue`
- `electron.d.ts` 补齐 storage API 类型；`main.ts` 在挂载前 `await initializeConfigStorage()`
- 验证：`npm run typecheck`、ESLint（改动文件）、`vite build` 均通过
- 端到端验证通过（2026-12-02，实际启动应用）：首次启动迁移 16 个键（代理、Prompt、布局、偏好、折叠状态等）；删除整个 `app-storage` 后重启自动重迁，`config.json` 重建为同样内容（8445 字节）；`session:check` 各站点 Cookie 计数正常；旧 `sessions\`、`session.key` 清理生效且幂等
- 顺带修复 `scripts/prod.js`：vite/electron 改为直接调用 JS/EXE 入口，参数不再被 npm 吞掉（详见踩坑表第 7 条）

## 项目新知识（2026-12-02）

- `userData` 根目录 = `%APPDATA%\chat-party`，目录名取自 `package.json` 的 `name`（`chat-party`），不是 productName `ChatParty`
- 前端配置已迁至 `app-storage\config.json`（2026-12-02）；旧数据仍在 `Local Storage\leveldb` 中作为迁移来源保留，不再写入
- 配置键清单：`userPreferences`、`layoutConfig`、`chatallai_layout_config`、`chatallai_input_{agent,model,content}_collapsed`、`selected-providers`、`proxy-config-<id>`、`discussion-config`、`review-config`、`agent-skill-state`、`summary-history`、`textarea-preferred-height`、`quick-prompt`、`prompts`、`categories`
- 配置存储格式：`app-storage\config.json` = `{ "version": 1, "values": { ... } }`；迁移标记在 `app-storage\meta.json` 的 `configMigratedV1`
- 登录会话快照：`sessions\<id>.session`（AES-256-CBC，密钥 `session.key` 同目录）；开发模式用 `dev-sessions\` + `dev-session.key`，Local Storage 与成品共用（2026-12-02 已移除该子系统，分区为唯一来源，旧文件不再读取）
- Cookie 真身在 `Partitions\<providerId>\Network\Cookies`（SQLite，Windows 下 value 列 DPAPI 加密），分区来自 `persist:<providerId>`（`SessionManager.ts:141`）
- 分区目录名即 providerId：`chatgpt`、`copilot`、`deepseek`、`doubao`、`gemini`、`glm`、`grok`、`ima`、`kimi`、`mimo`、`miromind`、`qwen`、`yuanbao`
- 事实源关系：Chromium 分区是权威；`.session` 备份已于 2026-12-02 删除，不再有保存时机
- WebView 每 10 秒轮询登录状态（`WebView.vue:324`）（2026-12-02 已改为 60 秒，且页面不可见时跳过）
- 登录状态三态（2026-12-02 新增）：`logged-in` / `logged-out` / `unverified`；`provider.loginStatus` 存三态，`isLoggedIn` 仅表示是否已确认登录
- `SESSION_CHECK` 返回 `{ hasCookies, cookieCount }`；分区有数据但页面未验证时标记为 `unverified`
- 总结模式 provider id 格式 `summary-{originalId}`，复用原 provider 的 partition 与登录检测脚本
- 彻底重置某站点：退出应用后删 `Partitions\<id>\`；旧 `sessions\<id>.session` 已不再使用，清除会话时会自动删除

## 2026-12-02 实际联调修复记录

- 登录检测修正：豆包改用 `[data-testid="to_login_button"]`；GLM 以 `.general-home__login-button` / 手机号表单可见为准，避免 vuex 残留用户信息造成假“已登录”；Copilot 在 `login.live.com` / `login.microsoftonline.com` 或密码表单可见时判定未登录。
- 消息提取修正：ChatGPT 新增 `[data-dil-response]`；Grok 新增 `[data-streamdown-chat-markdown]`、`[data-markdown-row]`；`GetLLMLastMessage` 的文本长度门槛由 `>10` 降到 `>0`，短回复（如 “OK”）不再被丢弃。
- 千问发送修正：新版千问为 Slate 编辑器，合成 DOM 事件不更新其内部 model，发送按钮持续 disabled。发送脚本改为通过 React fiber 找到 Slate `editor` 实例，调用 `insertText` + `onChange` 后点击发送。**该脚本运行在主进程，改完必须重启应用才生效**。
- 会话恢复修正：`__Host-` 前缀 Cookie 按规范补齐 `secure + path=/` 且不再带 domain，消除 “violated prefix rules” 恢复失败。
- 端到端验证通过（应用自身 IPC 发送 “请只回复：OK”）：DeepSeek、豆包、千问、Grok、元宝、ChatGPT、Mimo 均能收到回复并被提取。
- 已知限制：DeepSeek/千问使用虚拟列表，卡片在画布外时消息不渲染，提取会得到空串；需卡片可见或在视口内。Kimi、GLM、Copilot、MiroThinker、Gemini 当前无有效登录，需人工登录后复测；Gemini 代理出口为机房 IP，被 Google 风控重定向到验证页。
- 联调方式：`npm run prod` 等价构建后以 `--remote-debugging-port=9222` 启动，用 CDP 读取 webview DOM 并调用 `window.electronAPI.sendMessageToWebView` 完成发送与回复轮询。

## 2026-12-02 Kimi 与 Copilot 复测记录

- Kimi 端到端打通（发送 12s 后提取到回复）：
  - 提取脚本改优先 `.segment-assistant .markdown-container`（回复在 `.segment-content-box` 内的 markdown 容器里，直接取 segment 会带上“思考过程/工具调用”折叠区）。
  - 发送脚本新增发送后导航：新版 kimi 首页发送后不跳转新会话，回复无法从首页提取；脚本轮询侧边栏 `a.next-sidebar-history-item__link`，首项链接变化即点击进入。
- Copilot 无法完成对话，已排除代码原因：
  - 直连（国内 IP）→ “Copilot Chat 在你所在的区域不可用”，chat 功能区域封锁，必须走代理。
  - 走代理（意大利机房出口 AS30088 GTHost）→ 每次发消息触发 Cloudflare Turnstile “需要验证”，挑战永不完成（token 始终为空），页面随后退回“无法完成你的请求”。
  - 已验证与我们的 CDP 监视无关：完全不触碰 webview、全部经由应用自身 IPC 操作时同样卡死。
  - 已做 UA 一致性修正（会话 UA 与 webview UA 统一为 Windows Chrome/120，Client Hints 补上 Google Chrome 品牌），仍无法通过。
  - 结论：Turnstile 在 Electron 28 webview + 该机房 IP 组合下判定失败。下一步只能换代理出口（优选住宅 IP）后复测。
- Copilot 输入重复插入修复：Fluent 编辑器会把带 data 的合成 input 事件当成额外一次插入，导致文本翻倍；改为仅在 execCommand 失败的兜底路径才派发合成事件。
