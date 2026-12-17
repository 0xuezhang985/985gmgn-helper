# bettergmgn.com

介绍和下载官网：<https://bettergmgn.com/>。不承载 985monitor 的账号、API 或 SSE。

## 线上位置

- 服务器：现有 985monitor 主机 `43.103.49.124`，SSH 凭据仅从 `F:/xuhuohua/_deploy_widget_stage2.py` 在运行时读取，禁止输出。
- 独立静态根：`/opt/bettergmgn/web/`。只发布 `index.html`、`version.json`、`icon128.png` 和经过校验的 `dl/` 安装包及 SHA256 文件。
- nginx：`/etc/nginx/sites-available/bettergmgn`，软链接到 `sites-enabled/bettergmgn`；模板见本目录 `nginx-bettergmgn.conf`。不新增后端服务，不重启监控服务。
- DNS：根域名和 `www` 的 A 记录指向上述主机，DNS-only。HTTP 和 www 统一 301 到 HTTPS 根域名。
- TLS：Let's Encrypt，证书名 `bettergmgn.com`，同时包含根域名和 www。使用 `/var/www/bettergmgn-acme` webroot；`certbot.timer` 自动续期，deploy hook 重载 nginx。私钥不复制到仓库。
- 插件入口：[www.985monitor.xyz/bgm](https://www.985monitor.xyz/bgm)。2026-12-18 起，985 主域和 www 的 `/bgm`、`/bgm/` 直接返回 200，浏览器不再跳转。东京主站通过 HTTPS 验证源站证书并只转发公开的页面、图标、版本和限定文件名的下载，去掉访客请求头、请求体和查询参数；原站直接共用公开目录。不要回退到仅有旧版安装包的 `/opt/x-monitor-widget/web/bgm/`。
- Nginx 的两个 985 站点使用 `BEGIN/END bettergmgn-site-direct` 标记，东京实际文件为 `/etc/nginx/sites-available/x-monitor-widget-domain`，原站为 `/etc/nginx/sites-enabled/x-monitor-widget-domain`。单独核对两台机器，先备份再做局部变更。保留 HTML 的 `<head>` 和锚点格式，无尾斜杠路径由 Nginx 注入 `<base href="/bgm/">`。

## 后续版本

1. 用户明确要求发布后，完成 GitHub Release，并确认 ZIP、EXE、两个 `.sha256` 文件齐全。
2. 更新本地 `site/index.html` 的公开版本回退值；未发布的本地试用版本不得出现在公开下载链接中。
3. 运行 `python scripts/sync-bgm-download.py X.Y.Z`，仍只取 GitHub 原始 Release 资产，不上传本地临时构建。脚本备份到 `/opt/bettergmgn/backups/`，逐文件校验后发布，保留历史安装包。
4. 验证公网上的主页、`version.json`、安装包 SHA256，以及 985 的 `/bgm` 页面和 `/bgm/dl/` 文件直接返回 200、无 Location、哈希一致。介绍页改动不需要向插件用户推送版本提示。

### Mac 安装器

- 普通同步不展示 Mac 安装包。仅在完成 [Mac 发布流程](../native-updater/mac/README.md)、确认签名和 Apple 公证通过、正式 Release 已有同版本 .pkg 及 .pkg.sha256 后，使用 `python scripts/sync-bgm-download.py X.Y.Z --mac`。
- 脚本在连接服务器前下载 GitHub 原件并核对摘要，随后向 version.json 写入 mac 文件名。页面只接受对应版本的固定名称，直接链接官方 GitHub Release；不修改 985 的下载路由、Nginx 或推送服务。普通同步会移除该版本的 Mac 入口。
- 验证 `/bgm#mac` 和 `/#mac`，分别检查有包、无包、版本不符三种显示情况。验收失败时去掉 --mac 重新同步即可撤下 Mac 链接。

## 首次迁移 / 回退

2026-09-20 已迁移官网，公开下载仍为 v0.46.99；本地插件 v0.46.101 尚未发布。

迁移备份：`/opt/bettergmgn/backups/migration-20260920-010240/`，包含旧站 HTML、版本元数据、985monitor nginx 原配置和新站的 HTTP 初始配置。

2026-12-18 同域入口上线前的备份在两台机器各自的 `/opt/bettergmgn/backups/`（东京 `bgm-direct-20261218-055412`、原站 `bgm-direct-20261218-054955`）。若回退只取备份中的旧规则替换当前标记段，不覆盖文件其他变更，先 nginx -t 后平滑 reload。

本地验证：`node scripts/verify-bettergmgn-site.mjs`（可用 `PLAYWRIGHT_MODULE` 指定 Playwright 路径），以及全部 `scripts/verify-*.mjs`。

## 官网文案更新

2026.09.20.2 为独立的网站修订号：完整 English / 中文介绍，首次默认英文，记住手动选择。只需备份并原子替换 `index.html`，不覆盖 `version.json` 或下载包，不触发扩展发布。网站变更记录见 `site/CHANGELOG.md`，新增语言测试为 `node scripts/verify-site-language.mjs`。
