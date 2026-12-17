# Better GMGN – macOS 本地更新器

## 首次安装：从本版源码安装 Mac 更新器

本版未提供已公证的 .pkg。熟悉终端的用户可在 Mac 本机编译，后续更新扩展无需再次编译。

1. 先备份原插件设置，准备 Go 1.22 或更高版本及 Python 3。下载 [v0.46.132 官方源码 ZIP](https://github.com/0xuezhang985/985gmgn-helper/archive/refs/tags/v0.46.132.zip)，解压。不要使用 Release 中仅包含浏览器文件的插件 ZIP。
2. 打开终端，输入 `cd ` 后把解压出来的源码文件夹拖到终端，回车。在该目录运行 `bash scripts/install-mac.sh`。不使用 sudo。首次构建需要联网获取固定版本的 Go 依赖。
3. 打开 `chrome://extensions` 或 `edge://extensions`，开启开发者模式，点击「加载已解压的扩展程序」，按 ⇧⌘G 粘贴 `~/Library/Application Support/Better GMGN/Extension`。不要卸载已有扩展。
4. 打开 Better GMGN 版本区，检查更新或展开历史版本，确认能读到官方版本。

## 使用

- 面向 Apple 芯片和 Intel Mac 的稳定版 Chrome、Edge。只在浏览器请求时启动；没有常驻服务或后台自动安装。正式安装器完成系统组件安装后，以当前登录的桌面用户身份初始化插件。
- 首次运行已公证的 .pkg 后，在 `chrome://extensions` 或 `edge://extensions` 打开开发者模式 → 加载已解压的扩展程序 → ⇧⌘G → `~/Library/Application Support/Better GMGN/Extension`。已有用户先备份设置，不要先卸载。已加载此目录的用户直接重新加载。只安装扩展 ZIP 无法进行一键更新。
- 后续从插件内查看更新说明、升级、跳过/恢复或回退。升级和回退会重载扩展，先处理待确认交易和未保存输入。不同浏览器使用同一份本地文件，各自保留浏览器设置；从另一个浏览器使用更新后请确认显示版本，必要时手动重新加载。
- 一键更新替换的是扩展内容，不升级本地宿主。需要修复宿主时重跑相同或更新的安装器。若 macOS 拒绝未公证的预览程序，请停止，不要关闭系统安全保护。

## 边界

`~/Library/Application Support/Better GMGN/` 保存本地更新器、Extension、Previous、更新锁与跳过版本。注册文件分别位于 `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` 和 `~/Library/Application Support/Microsoft Edge/NativeMessagingHosts/`，文件名是 `com.xuezhang985.gmgn_helper.json`。只接受仓库 manifest 公钥对应的扩展。协议 v2 按请求启动，使用单条长度前缀 JSON，不接受浏览器提供的下载地址、安装路径或命令。

初装 ZIP 由构建时绑定的 SHA-256 核验，系统组件目录为 `/Library/Application Support/Better GMGN Installer`。日常升级取官方 GitHub Release 的扩展 ZIP，发布源不可用时使用 985 的 /bgm 镜像。校验摘要、版本、扩展 ID、归档路径和入口文件后才切换。SHA-256 用来校验下载完整性，不是独立的开发者签名。历史列表依赖 GitHub，镜像仅提供当前公开版本。Mac 使用 `renamex_np(RENAME_SWAP)` 交换同一卷的目录；文件系统不支持时停止，不执行先删后装。Previous 留作故障恢复，用户选择历史版本时仍从发布源下载并验证。更新器不访问浏览器的设置数据库、Cookie、钱包或密钥。

## 本地构建与验收

从仓库根目录操作。Mac 需要 Go 1.22+、Python 3、Xcode 命令行工具，打包扩展 ZIP 时还需 PowerShell 7，已有对应发布 ZIP 则不需要后者。使用普通登录用户。测试使用临时目录，不修改个人浏览器。

```bash
pwsh -NoProfile -File scripts/build-release.ps1 -ZipOnly
version=$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')
export BGM_RELEASE_ZIP="$PWD/dist/985gmgn-helper-v$version.zip"
(cd native-updater/mac && go mod verify && go vet ./... && go test -v -count=1 ./...)
bash scripts/build-mac-pkg.sh "$BGM_RELEASE_ZIP"
```

默认只生成测试 .pkg，不公开上传。打包脚本核对当前提交允许分发的文件、编译两个架构、合成通用程序，再从 .pkg 展开后的文件验证安装、错误校验和、用户目录注册和 Native Messaging。隔离测试没有运行系统安装器的管理员阶段，不能代替实机测试。

**实机放行清单**：分别在 Apple 芯片和 Intel 测试机用干净的桌面账户完成安装；确认 Chrome/Edge 的首次加载、检查版本和历史版本；验证关闭弹窗后仍重载、重复安装和目录不符提示；测试回退 → 恢复提醒 → 再升级，确认设置保留；断网、取消及坏包测试不得改写当前可用版本。不要使用有未完成交易的浏览器配置。

## 正式发布（仅在明确授权后）

GitHub 的 macOS 测试作业只读，不持有签名密钥。已发布正式扩展 ZIP 后，在干净的对应 Git 标签检出中使用已配置签名的 Mac，设置 `MAC_APPLICATION_IDENTITY`、`MAC_INSTALLER_IDENTITY`（Developer ID Application / Installer），`MAC_NOTARY_PROFILE`（本机 notarytool 钥匙串配置名），必要时指定 `MAC_SIGNING_KEYCHAIN`。不要在仓库、命令输出或聊天中放证书私钥和密码。

确认测试通过并获得发布批准后才执行 `bash scripts/publish-mac-pkg.sh --publish vX.Y.Z`。该脚本读取正式版 ZIP 与摘要，强制签名和公证，装订票据并验证后上传同版 .pkg 与 .pkg.sha256，不覆盖现有 Release 文件。验证通过后按 [官网部署说明](../../site/DEPLOYMENT.md) 启用本版 Mac 入口。
