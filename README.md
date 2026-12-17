# MemoDump

<p align="center">
  English | <a href="README.zh-CN.md">简体中文</a>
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
  <a href="https://memodump.carbonc.cc/">Website</a> ·
  <a href="https://memo.lomia.uk/">Online</a> ·
  <a href="https://ko-fi.com/carbonc">Donate</a>
</p>

<p align="center">
  A calm, neurodivergent-friendly Markdown notes app — capture thoughts first, organize later (or never).
</p>

<p align="center">
  <img src="images/demo.png" alt="MemoDump walkthrough" width="100%" />
</p>

<p align="center">
  <img src="images/waterfall-view.avif" alt="Waterfall notes view" width="49%" />
  <img src="images/md-editor.avif" alt="Markdown editor view" width="49%" />
</p>

---

## Why MemoDump?

Most note apps ask you to pick a folder, invent a title, and format before you even write. MemoDump gets out of the way: open it, write, and let everything else stay optional.

- **Zero upfront friction** — No databases, no forced titles, and no nested menu mazes.
- **Friendly to working memory** — Clean waterfall cards keep your thoughts visible at a glance, with predictable, quiet controls.

---

## What's in v0.3

- **Rich WYSIWYG Markdown editor** — Powered by Vue 3, Tiptap, and PrismJS syntax highlighting, with `/` slash commands, an inline code-language picker, a selection toolbar, and a raw Markdown toggle.
- **Calm pure-text waterfall cards** — Native left-click text selection and copy, compact `[Image]` / `[lang]` placeholders, clickable `#tags`, and **Header multi-select** for batch move, tag, or delete (with Undo).
- **Instant centered Reading Popup** — Click any card to read rendered Markdown with interactive checklists and one-click code copy; double-click to jump straight into editing.
- **Quiet auto-save & fast recall** — All non-empty notes (including brand-new ones) save automatically. Set your **default home page** (All Notes or New Note), search across `#tags` and text with `Ctrl/Cmd+K`, and recover deleted notes from Trash (with Undo and optional auto-empty).
- **Image hosting & Cloud sync** — Paste or drop images into a local vault, S3-compatible storage, or WebDAV. Sync notes across Wails desktop and PWA via **S3, WebDAV, or Dropbox** (experimental).
- **Make it yours** — Light, dark, or system theme, font presets and sizes, resizable sidebar, and custom CSS.

---

## Quick Start

| Mode | How to start | Notes |
|------|--------------|-------|
| **Online PWA** | Open [memo.lomia.uk](https://memo.lomia.uk/) | Offline-ready in IndexedDB; enable Cloud Sync or back up before clearing site data. |
| **CLI Server** | `memodump --data ./notes` | Opens on `http://localhost:8080`. Add `--user` and `--pass` when exposing to a network. |
| **Docker** | `docker run -d -p 8080:8080 -v ./notes:/data ghcr.io/carbonc39/memodump:latest` | Headless CLI server (`linux/amd64`, `linux/arm64`). Tags: `latest`, `vX.Y.Z`, `vX.Y`. |
| **Nix Flake** | `nix run github:carbonc39/memodump -- --data ./notes` | Runs directly on Linux & macOS; see [Nix / NixOS](#nix--nixos) for the module. |
| **Desktop App** | Download from [Releases](https://github.com/carbonc39/memodump/releases) | Native Wails window for Windows, macOS, and Linux. |

---

## Nix / NixOS

The repository includes a `flake.nix` for running, developing, and deploying the CLI server.

```sh
# Run directly without installing
nix run github:carbonc39/memodump -- --data ./notes

# Enter the development shell (Go, Node.js, gopls, pkg-config)
nix develop
```

To run MemoDump as a systemd service on **NixOS**, add the flake input and import `nixosModules.default`:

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
    environmentFile = "/run/secrets/memodump.env"; # optional: MEMODUMP_USER / MEMODUMP_PASS / S3
  };
}
```

---

## Configuration

### CLI Flags & Precedence

Settings resolve in order: **CLI flags** > **Environment variables** > **`.env` file** in the working directory.

| Flag | Env Var | `.env` Key | Description | Default |
|------|---------|------------|-------------|---------|
| `--data` | `MEMODUMP_DATA` | `DATA` | Path to notes directory *(required)* | — |
| `--user` | `MEMODUMP_USER` | `USER` | Login username *(no-auth if omitted)* | — |
| `--pass` | `MEMODUMP_PASS` | `PASS` | Login password | — |
| `--port` | `MEMODUMP_PORT` | `PORT` | HTTP listen port | `8080` |
| `--css` | `MEMODUMP_CSS` | `CSS` | Custom CSS file injected into the UI | — |

```env
# .env example (comments start with #; values are not quote-stripped)
DATA=./notes
USER=alice
PASS=secret
PORT=9090
```

> **Desktop App (Wails):** Automatically uses `DATA=` from `.env` or creates `./data` on first launch, then remembers your choice in the OS config directory (`~/.config/memodump/config.json` on Linux, `~/Library/Application Support/memodump/config.json` on macOS, `%APPDATA%\memodump\config.json` on Windows). Use **Data Folder** in the sidebar to switch vaults.

### Image Hosting & Cloud Sync

- **Images:** Web and Wails store pasted/dropped images in `<dataDir>/.images/` by default; all builds (including the PWA) can upload to an **S3-compatible** bucket or **WebDAV** via **Settings → Images**. Optional periodic cleanup removes unreferenced images after a 7-day grace period.
- **Cloud Sync (experimental):** Keeps notes synced across Wails desktop and PWA using **S3**, **WebDAV**, or **Dropbox** (**Settings → Cloud Sync**). Sync is eventual (not real-time) and not end-to-end encrypted — use a private bucket/folder and avoid overlapping with other file-sync tools (iCloud, OneDrive, Dropbox desktop) on the same vault.

<details>
<summary>Environment variables for Image S3 & Cloud Sync</summary>

#### Image S3 (`MEMODUMP_IMAGE_S3_*`)

Overrides the Images settings panel (which becomes read-only):

- `MEMODUMP_IMAGE_S3_ENDPOINT`, `MEMODUMP_IMAGE_S3_REGION`, `MEMODUMP_IMAGE_S3_BUCKET`
- `MEMODUMP_IMAGE_S3_PREFIX`, `MEMODUMP_IMAGE_S3_PUBLIC_URL`
- `MEMODUMP_IMAGE_S3_ACCESS_KEY`, `MEMODUMP_IMAGE_S3_SECRET_KEY`, `MEMODUMP_IMAGE_S3_FORCE_PATH_STYLE`

#### Cloud Sync (`MEMODUMP_SYNC_*`)

Overrides the Cloud Sync settings panel for Wails:

| Variable | Description |
|----------|-------------|
| `MEMODUMP_SYNC_PROVIDER` | `s3`, `webdav`, or `dropbox` |
| `MEMODUMP_SYNC_ENDPOINT` | S3 or WebDAV endpoint URL |
| `MEMODUMP_SYNC_BUCKET` / `MEMODUMP_SYNC_PREFIX` | Private S3 bucket and optional object prefix |
| `MEMODUMP_SYNC_REGION` | S3 region (default `us-east-1`) |
| `MEMODUMP_SYNC_ACCESS_KEY` / `MEMODUMP_SYNC_SECRET_KEY` | S3 credentials |
| `MEMODUMP_SYNC_FORCE_PATH_STYLE` | Set `1` for path-style S3 (MinIO, R2, LocalStack) |
| `MEMODUMP_SYNC_USERNAME` / `MEMODUMP_SYNC_PASSWORD` / `MEMODUMP_SYNC_ROOT_PATH` | WebDAV credentials and root path |
| `MEMODUMP_SYNC_ACCOUNT_ID` / `MEMODUMP_SYNC_ACCESS_TOKEN` / `MEMODUMP_SYNC_APP_KEY` / `MEMODUMP_SYNC_REFRESH_TOKEN` | Dropbox credentials |

</details>

---

## Building from Source

Requires **Go 1.25+** and **Node 20+**. The frontend is built with **Vue 3 + Tiptap + PrismJS** and embedded into the Go binary.

```sh
# 1. CLI server
cd frontend && npm install && npm run build && cd ..
go build -o memodump .

# 2. Desktop app (Wails)
go install github.com/wailsapp/wails/v2/cmd/wails@latest
wails build                          # production build -> build/bin/
wails dev                            # hot-reload dev mode

# 3. Pure frontend / PWA (IndexedDB + browser sync; requires HTTPS or localhost)
cd frontend && npm run build:local   # static bundle in frontend/dist
```

> **Linux Wails note:** On Debian 13 / Ubuntu ≥ 24.04 (`webkit2gtk-4.0` was replaced by `4.1`), install `libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-bin` and build with `wails build -tags "webkit2_41"`.

<details>
<summary>Go build tags reference</summary>

| Tag | Used by | Entry point |
|-----|---------|-------------|
| *(none)* | `go build .` | `main_cli.go` |
| `production` | `wails build` | `main_wails.go` |
| `dev` | `wails dev` | `main_wails.go` |
| `bindings` | Wails JS binding generation | `main_wails.go` |

</details>

---

<p align="center">
  If you find MemoDump useful, consider <a href="https://ko-fi.com/carbonc">buying me a hot chocolate ☕</a>
</p>
