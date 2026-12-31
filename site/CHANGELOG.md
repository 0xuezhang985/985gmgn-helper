# Website changelog

## v0.46.163 (2026-12-31)

- 更新安装器、手动 ZIP 和 Mac 安装说明的版本链接，中英文介绍同名币点击修复、钱包规则及追踪卡片跳转。

## v0.46.140 (2026-12-19)

- **追踪币命中显示原文**：985monitor 的 X 正文、引推、置顶原文提及已加载的 GMGN 追踪币时，自动显示命中的原文段，可随时点回译文。未命中的消息及 TG、微信的语言模式不变。
- **追踪币卡片**：按链和 CA 分开显示头像、最近追踪成交市值和近一小时钱包动作。每个钱包只计最近一次；无法确定建仓、加仓、减仓、清仓时仅标示买入或卖出，非当前持仓。
- **同步发布 v0.46.137–139**：保留普通 Pump 毕业过滤与可调捆绑阈值、持仓双门槛提醒、持仓浮窗开关和提醒界面调整。

## 2026.12.19.1

- 重新设计双语介绍页，增加可暂停的品牌动效、分组功能说明和六个本地交互演示。
- 新增 985 联动演示：追踪币高亮、引推多链地址识别、代币与钱包分屏、985 买卖过滤。示例不连接账号或执行交易。
- 提醒功能随 v0.46.140 上线。

## v0.46.137 (2026-12-19，并入 v0.46.140)

- **普通 Pump 毕业提醒**：沿用原 Pump 开关，只提醒 GMGN 明确标记为普通 Pump.fun 的代币。Mayhem、Agent 及分类不明的代币不再触发。保留已有消息历史，Four、Flap 和 985 买卖推送不变。
- **隐藏持仓浮窗**：可在持仓暴涨设置中隐藏 GMGN 独立持仓浮窗，保留面板和数据更新。首次需手动打开持仓，点底栏「持仓」可临时查看。

## v0.46.136 (2026-12-19)

- **GMGN 追踪币高亮**：本机已加载的 GMGN 原生追踪币名、ticker 和 $符号在 985 的 X、引用、TG、微信等消息里高亮，下一行可复制 CA 或点交易。同名币分开列出。
- **985monitor 推文地址识别**：现有 GMGN 标签页只读查询可见 X 正文与引推中的 EVM 地址，核对完整地址和链，补上 Robinhood 等未被站点识别的代币。复用现有交易页，无需手动复制。
- 同地址多链时优先匹配原文明确链名，否则展开链选项。未精确命中代币、有地址活动时才提供「查看钱包」候选；不采用同名币或空钱包占位结果。
- 内存短缓存、重复请求合并、限频退避。未打开 GMGN、查询失败或无可靠结果时保留原入口。只发送地址到 GMGN，不上传登录信息，不扩展权限。

## 2026-12-19 — v0.46.135

- Updated bilingual setup, privacy and FAQs for 985monitor-only feeds and passive GMGN position monitoring; updated local release links.

## 2026-12-19 — v0.46.134

- Updated the download links and the bilingual introduction to graduation alerts and holding surge monitoring.

## 2026-12-18 — v0.46.133

- Updated both download links and explained how 985monitor reuses GMGN or DeBot token tabs.

## 2026-12-18 — v0.46.132

- Added bilingual Mac setup instructions. A matching, explicitly enabled Mac package links to the official GitHub Release. Otherwise the page explains the manual ZIP fallback without offering an unavailable installer.

## 2026-12-18 — v0.46.131

- Restored the direct 985monitor /bgm entry and updated both languages, the installer and ZIP links. This release shows 985 trade icons and retires public FOMO earnings leaderboard collection in the extension.

## 2026-12-18 — v0.46.130

- Updated the English and Chinese release summary and installer / ZIP fallback links for the optional XXYY appearance, strategy editor and tracking fixes.

## 2026.09.20.2 — English / 中文

- Updated the introduction to cover the public release: aggregate monitoring, configurable priority strategies and sounds, similar-token panels, FOMO/marked holders, Genius/Flap badges and Brew.
- Added full English and Simplified Chinese website copy, a keyboard-accessible language switch, and persistent manual language choice. First visit defaults to English regardless of browser language.
- Localized installation, setup, FAQ, data boundaries and version labels. Corrected permanent-login claims and clarified supported platforms, incomplete aggregate data and public leaderboard contribution.
- Preserved public v0.46.99 downloads and updater validation; this is a website-only update, not a new extension release.
- Content and fallback download links remain usable without JavaScript; unavailable language storage does not break switching.

## 2026.09.20.1 — Independent domain

- Moved the introduction and public downloads from 985monitor `/bgm/` to `bettergmgn.com`, with HTTPS and path-preserving redirects.
