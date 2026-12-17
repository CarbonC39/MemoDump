# MemoDump

<p align="center">
  <a href="README.md">English</a> | 简体中文
</p>

<p align="center">
  <img src="frontend/public/memodump.svg" alt="MemoDump logo" width="120" />
</p>

<p align="center">
  <img alt="Go" src="https://img.shields.io/badge/Go-1.25+-00ADD8?logo=go&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-green" />
  <img alt="PWA" src="https://img.shields.io/badge/PWA-ready-5A0FC8?logo=pwa&logoColor=white" />
  <img alt="Wails" src="https://img.shields.io/badge/Desktop-Wails-red?logo=go" />
  <img alt="Docker" src="https://img.shields.io/badge/Docker-ghcr.io-2496ED?logo=docker&logoColor=white" />
  <img alt="Nix Flake" src="https://img.shields.io/badge/Nix-Flake-5277C3?logo=nixos&logoColor=white" />
</p>

<p align="center">
  <a href="https://memodump.carbonc.cc/">官网</a> ·
  <a href="https://memo.lomia.uk/">在线版</a> ·
  <a href="https://ko-fi.com/carbonc">捐赠</a>
</p>

<p align="center">
  一款安静、神经多样友好的 Markdown 笔记应用 —— 先写下来，整理交给以后（或者永远不整理）。
</p>

<p align="center">
  <img src="images/demo.png" alt="MemoDump 功能演示" width="100%" />
</p>

<p align="center">
  <img src="images/waterfall-view.avif" alt="瀑布流笔记视图" width="49%" />
  <img src="images/md-editor.avif" alt="Markdown 编辑器视图" width="49%" />
</p>

---

## 为什么选择 MemoDump？

很多笔记软件还没等你动笔，就先要求你选文件夹、起标题、调格式。MemoDump 反其道而行之：打开就能写，内容之外的一切都是可选项。

- **零前置负担** —— 没有复杂数据库，不必强制命名，也没有层层叠叠的二级菜单。
- **对工作记忆友好** —— 瀑布流卡片让信息一眼可见，交互克制而可预期。

---

## v0.3 核心特性

- **所见即所得 Markdown 编辑器** —— 基于 Vue 3、Tiptap 与 PrismJS 代码高亮，支持 `/` 斜杠命令、行内代码块语言选择器、划词工具栏以及纯文本 Markdown 切换。
- **克制的纯文本瀑布流卡片** —— 支持左键原生划词复制、紧凑的 `[Image]` / `[lang]` 占位符、可点击 `#标签`，以及**顶栏多选模式**（批量移动、打标签、删除并支持撤销）。
- **居中即时阅读弹窗** —— 单击任意卡片即可阅读渲染后的 Markdown（支持交互式待办勾选与代码一键复制）；双击直接进入编辑。
- **静默自动保存与快速检索** —— 所有非空笔记（包括新建笔记）均自动保存；可自定义**默认首页**（全部笔记或新建笔记），通过 `Ctrl/Cmd+K` 统一搜索正文与 `#标签`，误删可从回收站撤销或自动定期清空。
- **图床与云同步** —— 粘贴或拖入图片即可存入本地图库、S3 兼容存储或 WebDAV；桌面端与 PWA 支持通过 **S3、WebDAV 或 Dropbox** 进行多端同步（实验性）。
- **高度可定制** —— 浅色/深色/跟随系统主题、字体预设与字号调节、可拖拽侧边栏以及自定义 CSS。

---

## 快速开始

| 运行方式 | 启动命令 / 入口 | 说明 |
|----------|-----------------|------|
| **在线 PWA** | 打开 [memo.lomia.uk](https://memo.lomia.uk/) | 离线可用，数据存于浏览器 IndexedDB；清理站点数据前请启用云同步或备份。 |
| **CLI 服务器** | `memodump --data ./notes` | 默认监听 `http://localhost:8080`；暴露到公网或局域网时请加上 `--user` 与 `--pass`。 |
| **Docker** | `docker run -d -p 8080:8080 -v ./notes:/data ghcr.io/carbonc39/memodump:latest` | 无界面 CLI 服务器（`linux/amd64`、`linux/arm64`）。镜像标签：`latest`、`vX.Y.Z`、`vX.Y`。 |
| **Nix Flake** | `nix run github:carbonc39/memodump -- --data ./notes` | 支持 Linux 与 macOS 直接运行；NixOS 服务模块见下方 [Nix / NixOS](#nix--nixos)。 |
| **桌面应用** | 前往 [Releases](https://github.com/carbonc39/memodump/releases) 下载 | 基于 Wails 的原生窗口应用，支持 Windows、macOS 与 Linux。 |

---

## Nix / NixOS

仓库自带 `flake.nix`，可用于直接运行、进入开发环境或部署 NixOS 服务。

```sh
# 无需安装直接运行
nix run github:carbonc39/memodump -- --data ./notes

# 进入开发 shell（包含 Go、Node.js、gopls、pkg-config）
nix develop
```

在 **NixOS** 上作为 systemd 服务运行，只需引入 flake 并启用 `nixosModules.default`：

```nix
# flake.nix
{
  inputs.memodump.url = "github:carbonc39/memodump";
}
```

```nix
# configuration.nix
{ inputs, ... }: {
  imports = [ inputs.memodump.nixosModules.default ];

  services.memodump = {
    enable = true;
    port = 8080;
    dataDir = "/var/lib/memodump";
    environmentFile = "/run/secrets/memodump.env"; # 可选：MEMODUMP_USER / MEMODUMP_PASS / S3 配置
  };
}
```

---

## 配置说明

### CLI 参数与优先级

配置按以下优先级生效：**命令行参数** > **环境变量** > 工作目录下的 **`.env` 文件**。

| 参数 | 环境变量 | `.env` 键名 | 说明 | 默认值 |
|------|----------|-------------|------|--------|
| `--data` | `MEMODUMP_DATA` | `DATA` | 笔记目录路径 *（必填）* | — |
| `--user` | `MEMODUMP_USER` | `USER` | 登录用户名 *（不填则无认证启动）* | — |
| `--pass` | `MEMODUMP_PASS` | `PASS` | 登录密码 | — |
| `--port` | `MEMODUMP_PORT` | `PORT` | HTTP 监听端口 | `8080` |
| `--css` | `MEMODUMP_CSS` | `CSS` | 注入界面的自定义 CSS 文件 | — |

```env
# .env 示例（# 开头为注释；值不会自动去除引号）
DATA=./notes
USER=alice
PASS=secret
PORT=9090
```

> **桌面应用（Wails）：** 首次启动自动读取 `.env` 中的 `DATA=` 或创建 `./data`，并将路径保存至系统配置目录（Linux 为 `~/.config/memodump/config.json`，macOS 为 `~/Library/Application Support/memodump/config.json`，Windows 为 `%APPDATA%\memodump\config.json`）。可通过侧边栏的**数据文件夹**随时切换仓库。

### 图床与云同步

- **图片托管：** Web 与 Wails 桌面版默认将粘贴/拖入的图片保存在 `<dataDir>/.images/`；所有构建（含 PWA）均可在 **设置 → 图片** 中配置 **S3 兼容存储** 或 **WebDAV**。可选定期清理会在 7 天宽限期后移除未被任何笔记引用的图片。
- **云同步（实验性）：** 桌面端与 PWA 可通过 **S3**、**WebDAV** 或 **Dropbox** 同步笔记（**设置 → 云同步**）。同步为最终一致且暂无端到端加密，请使用私有存储桶/目录，并避免将同一仓库同时放进其他文件同步工具（如 iCloud、OneDrive、Dropbox 桌面端）。

<details>
<summary>图床 S3 与云同步环境变量参考</summary>

#### 图床 S3（`MEMODUMP_IMAGE_S3_*`）

设置后优先级高于界面配置（设置面板变为只读）：

- `MEMODUMP_IMAGE_S3_ENDPOINT`、`MEMODUMP_IMAGE_S3_REGION`、`MEMODUMP_IMAGE_S3_BUCKET`
- `MEMODUMP_IMAGE_S3_PREFIX`、`MEMODUMP_IMAGE_S3_PUBLIC_URL`
- `MEMODUMP_IMAGE_S3_ACCESS_KEY`、`MEMODUMP_IMAGE_S3_SECRET_KEY`、`MEMODUMP_IMAGE_S3_FORCE_PATH_STYLE`

#### 云同步（`MEMODUMP_SYNC_*`）

用于 Wails 桌面端的环境变量覆盖：

| 变量名 | 说明 |
|--------|------|
| `MEMODUMP_SYNC_PROVIDER` | `s3`、`webdav` 或 `dropbox` |
| `MEMODUMP_SYNC_ENDPOINT` | S3 或 WebDAV 服务端点 URL |
| `MEMODUMP_SYNC_BUCKET` / `MEMODUMP_SYNC_PREFIX` | 私有 S3 存储桶与可选对象前缀 |
| `MEMODUMP_SYNC_REGION` | S3 区域（默认 `us-east-1`） |
| `MEMODUMP_SYNC_ACCESS_KEY` / `MEMODUMP_SYNC_SECRET_KEY` | S3 密钥凭据 |
| `MEMODUMP_SYNC_FORCE_PATH_STYLE` | 路径风格寻址设为 `1`（如 MinIO、R2、LocalStack） |
| `MEMODUMP_SYNC_USERNAME` / `MEMODUMP_SYNC_PASSWORD` / `MEMODUMP_SYNC_ROOT_PATH` | WebDAV 账号与根目录 |
| `MEMODUMP_SYNC_ACCOUNT_ID` / `MEMODUMP_SYNC_ACCESS_TOKEN` / `MEMODUMP_SYNC_APP_KEY` / `MEMODUMP_SYNC_REFRESH_TOKEN` | Dropbox 认证凭据 |

</details>

---

## 从源码构建

需要 **Go 1.25+** 与 **Node 20+**。前端基于 **Vue 3 + Tiptap + PrismJS** 构建并内嵌进 Go 二进制文件中。

```sh
# 1. CLI 服务器
cd frontend && npm install && npm run build && cd ..
go build -o memodump .

# 2. 桌面应用（Wails）
go install github.com/wailsapp/wails/v2/cmd/wails@latest
wails build                          # 生产构建 -> build/bin/
wails dev                            # 热重载开发模式

# 3. 纯前端 / PWA（使用 IndexedDB 与浏览器端同步；需 HTTPS 或 localhost）
cd frontend && npm run build:local   # 静态产物输出至 frontend/dist
```

> **Linux Wails 提示：** 在 Debian 13 / Ubuntu ≥ 24.04 上（`webkit2gtk-4.0` 已替换为 `4.1`），请安装 `libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-bin`，并使用 `wails build -tags "webkit2_41"` 构建。

<details>
<summary>Go 构建标签参考</summary>

| 标签 | 使用场景 | 入口文件 |
|------|----------|----------|
| *(无)* | `go build .` | `main_cli.go` |
| `production` | `wails build` | `main_wails.go` |
| `dev` | `wails dev` | `main_wails.go` |
| `bindings` | Wails JS 绑定生成 | `main_wails.go` |

</details>

---

<p align="center">
  如果 MemoDump 对你有所帮助，不妨<a href="https://ko-fi.com/carbonc">请我喝杯热巧 ☕</a>
</p>
