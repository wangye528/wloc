# 使用、迁移与排障

## 首次使用

先阅读 README 的兼容性状态，再安装对应客户端模块，启用 MITM 并信任客户端证书。模块匹配的主机包括 `gs-loc.apple.com`、`gs-loc-cn.apple.com`、`gsp-ssl.ls.apple.com` 及两种上游高德备用主机。

用 Safari 打开当前选点网页 https://wloc-spoofer.xianggangyx.workers.dev/，选点后点击「储存到设备」。也可以直接使用本仓库的 Scripting 控制面板。网页查询的「当前生效坐标」是代理本地保存值，不是设备定位服务的独立测量结果。

## 从旧仓库迁移

1. 订阅本仓库对应模块，停用旧模块，避免重复脚本执行。
2. 保留客户端持久化键 `wloc_settings`；本分支没有改名。
3. 原网页收藏在旧站点的 localStorage 中，换站点不会自动迁移。请先记录收藏，不要清除旧浏览器数据。
4. 模块默认参数继续沿用上游值；自定义参数要手动核对。

## 快捷指令

### 安装快捷指令（旧版入口，未更新发布）

- [WLOC设置位置 xepes0（旧版）](https://www.icloud.com/shortcuts/0a6465168d554135b78008a8b4bd7c01)
- [wloc 清理恢复位置（旧版）](https://www.icloud.com/shortcuts/f42632d406504f24a2cd163af4fe012f)

以上 iCloud 分享快捷指令没有更新发布。网页和 Scripting 控制面板可以直接使用；若继续使用旧分享快捷指令，必须按下方迁移说明手动更新解析地址。更新后，在苹果地图选点 → 共享 → 选择设置指令；高德地图通过「分享 → 更多」调用。恢复指令用于清除保存值，不保证立即清除系统定位缓存。

### 替换旧解析服务

本仓库当前选点网页：https://wloc-spoofer.xianggangyx.workers.dev/ 。当前解析接口为 `https://wloc-spoofer.xianggangyx.workers.dev/api/parse`。自行部署的用户应使用自己的域名。旧快捷指令中的旧域名只作为迁移线索，不是当前站点。

1. 可直接使用上方当前 Worker 地址；只有需要自托管时，才按[部署说明](DEPLOYMENT.md)部署自己的 Worker 并取得 HTTPS 地址。
2. 如果已经装过旧指令，先在「快捷指令」App 中复制一份备份，再打开设置指令的编辑界面。
3. 在旧快捷指令中查找包含历史域名 `wloc-spoofer.wloc.workers.dev` 或 `wloc.xepesw.workers.dev` 的 URL 或文本动作，把该服务地址替换为当前 Worker 地址（或自己的 Worker 地址），保留 `/api/parse` 路径、查询参数及输入变量。历史域名仅用于定位旧动作，不应继续作为当前服务地址。
4. 保存路径使用 `https://gs-loc.apple.com/wloc-settings/save` 或当前部署同源的 `https://<你的Worker域名>/wloc-settings/save`。两者都由手机代理脚本在本机拦截，都不是 Worker 路由；Apple 原址在部分系统上会因证书校验失败，优先使用同源地址。
5. 用地图分享链接检查解析和保存结果，再运行恢复指令确认清理行为。

README 和模块中的新 GitHub 地址不会自动同步到已安装的快捷指令。旧 iCloud 分享快捷指令也没有更新发布；如果分享失效或不想手动迁移，仍可直接使用当前选点网页或 Scripting 控制面板。本仓库未恢复可直接导入的 `.shortcut` 文件。

解析接口：`GET https://wloc-spoofer.xianggangyx.workers.dev/api/parse?format=json&u=<URL编码的地图链接>`，成功返回 `lat`、`lon`、`name`。使用「获取词典值」的旧快捷指令必须保留 `format=json`，并对输入地图链接进行 URL 编码。站点根地址返回选点网页，不能代替解析接口。不带 `format=json` 时默认返回 `lat=...&lon=...` 纯文本，供旧快捷指令兼容使用。保存接口使用当前部署同源的 `/<你的Worker域名>/wloc-settings/save`（旧 `https://gs-loc.apple.com/wloc-settings/save` 仍被兼容，但部分系统会证书校验失败），它由手机代理脚本拦截，不是 Worker 路由；不要把它当成普通解析地址。

手动构建快捷指令时：接收分享文本 → URL 编码后请求解析接口 → 检查成功 JSON → 将 lat/lon 传给保存接口。恢复操作使用相同保存路径并附 `?action=clear`。先检查失败响应，避免把空结果写入设备。

## 截图提示 `gs-loc.apple.com` 证书无效

请安装实际运行的代理客户端当前使用的 CA 描述文件，并在 iOS「设置 → 通用 → 关于本机 → 证书信任设置」对该 CA 开启完全信任。确认该客户端的 MITM / HTTPS 解密和 Apple WLOC 模块均已启用；模块包含主机名但不会自动安装系统 CA。若更换或重新生成 CA，已安装并信任的 CA 必须与当前客户端匹配。上游连接的 `skip-cert-verify` 不能替代客户端证书安装和 iOS 的 CA 信任设置。

## 排障顺序

| 现象 | 检查方向 |
| --- | --- |
| 模块下载失败 | GitHub raw 地址、仓库是否公开、网络可达性 |
| 地图空白 | Leaflet CDN、瓦片服务、浏览器网络 |
| 链接解析失败 | Worker 路由、原链接格式、地图服务响应 |
| 储存失败 | Safari 是否经过代理、Apple WLOC 模块和 MITM 证书 |
| `gs-loc.apple.com` 证书无效 | 实际运行客户端的当前 CA 是否已安装并完全信任、MITM 和 Apple WLOC 模块是否启用 |
| 储存成功但定位不变 | 系统版本、locationd TLS 拒绝、GPS 覆盖、定位缓存 |
| 清除后仍改变位置 | 模块参数中是否另设了自定义经纬度，是否有重复模块 |

上游提出重启可能帮助清除缓存，但重启不能解决 TLS 证书校验限制。不要把反复切换飞行模式当成所有系统版本通用的解决方案。文档未代替用户确认本机代理开关，请按实际运行的客户端逐项核对。
