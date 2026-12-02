# Scripting 控制面板

完整项目位于 `scripting/WLOC/`，将该目录作为一个 Scripting 脚本导入，入口为 `index.tsx`，元数据为 `script.json`。

## 使用

1. 在 Surge 等代理客户端添加本仓库模块，开启模块、MITM 并信任证书。
2. 运行 WLOC，在地图移动、选点或解析地图分享链接后点击「储存到设备」。
3. 「设置」中的默认设备接口为 `https://wloc-spoofer.xianggangyx.workers.dev/wloc-settings/save`，与选点页同源，由设备代理模块在本机拦截。旧的 `https://gs-loc.apple.com/wloc-settings/save` 仍会被模块拦截，但在部分系统上会因证书校验失败；控制面板会自动把旧地址迁移到当前地址。Worker 本身不保存设备坐标。
4. 复杂短链和百度链接由 `https://wloc-spoofer.xianggangyx.workers.dev/api/parse` 解析。更换自建域名时同步修改 `constants.ts` 中的 `DEFAULT_PARSE_API`。
5. 启动时会查询设备已保存坐标；查询失败会显示无法确认，不会将缓存当作已确认的设备位置。

裸坐标使用「纬度,经度」，视为 WGS-84；地图坐标按来源转换。零坐标合法。设备存储成功和实际系统定位变化是两个步骤，仍需打开地图验证设备效果。

## 校验与状态

设备操作严格检查 HTTP、JSON 与 `success === true`。只有模块明确返回 `success:false,error:"无已保存的坐标"` 才视为空记录。保存、清除串行，过期查询不能覆盖新操作。

收藏和设置先检查持久化结果。位置缓存带设备接口来源和验证时间，切换接口后不会沿用另一接口的已保存状态。本地缓存不会上传到 Cloudflare。

发布时须保留 `api/`、`pages/`、`utils/`、`types.ts`、`constants.ts`、`index.tsx` 和 `script.json`。该控制面板保留现有原生地图界面。
