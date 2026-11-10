# Dropbox 授权配置

首次使用需要在 [Dropbox App Console](https://www.dropbox.com/developers/apps) 注册应用，取得公开的 **App key**。MemoDump 使用 OAuth 授权码 + PKCE，不需要 App secret。

1. 选择 Scoped access。仅同步 MemoDump 数据时，建议选择 App folder；同步文件夹路径相对于该应用目录。
2. 在 Permissions 中开启 `files.metadata.read`、`files.content.read` 和 `files.content.write`。
3. 允许 public clients 使用 PKCE。
4. 在 OAuth 2 的 Redirect URIs 中登记对应运行方式的完整地址：
   - 桌面版：`http://localhost:53682/dropbox/callback`。授权期间此本机端口需要可用。
   - PWA：`https://你的域名/dropbox-callback.html`。本地开发例如 `http://localhost:5173/dropbox-callback.html`，必须与实际打开的页面 origin 一致。
5. 在 MemoDump 同步设置中选择 Dropbox，填写 App Key 和同步文件夹，点击“授权 Dropbox”。在 Dropbox 页面批准后返回 MemoDump，点击“连接”。

授权申请 offline access，取得 refresh token，以便重启后继续同步。桌面版将凭据保存到已有的同步配置文件；PWA 使用现有的浏览器本地配置存储。Account ID 从 Dropbox 授权响应获取，无需手动填写。

已有 token 配置仍可读取。重新授权须先断开同步。更换 Dropbox 账号或同步目录时，按现有同步流程重置连接后再连接。

## 人工验证

- 批准授权后确认账号自动填入，连接成功；重启后同步仍可使用。
- 拒绝授权、关闭授权窗口，确认显示错误且保留原有配置。
- PWA 禁止弹窗时确认显示提示；伪造的 origin、来源窗口或 state 不应完成授权。
- 桌面授权端口被占用时确认报错，释放端口后可以重试。
- 确认 PWA 离线缓存中没有带授权码的回调地址。
