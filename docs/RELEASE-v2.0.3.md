# 大疆 4G 助手 2.0.3 · Windows 64 位

先退出旧版。[安装版（推荐）](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v2.0.3/DJI-4G-Assistant-Setup-2.0.3-x64.exe) 与[免安装版](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v2.0.3/DJI-4G-Assistant-Portable-2.0.3-x64.exe) 二选一，功能相同。

## 修了 2.0.2 的回归：在线会被误判「正在通话」

2.0.2 新增的「通话空闲」检查用 `calls.some(state !== disconnected)` 判断，把**正常的 4G 数据连接**也算进去了。模块在线时 `AT+CLCC` 会有一条 mode=1、isVoice=false 的数据呼叫记录（例如 `+CLCC: 1,1,0,1,0,"",128`），即使 `AT+CPAS` 明确返回 0（就绪），检查也会返回 `CALL_ACTIVE`。

后果：只要模块在线上网，拨号、禁止/恢复流量、Wi-Fi 优先级、USB 模式、IMS 等所有带空闲检查的操作都会被拦成 22（「正在振铃或通话」）。

现在：

- **只有语音通话**（`isVoice && state !== disconnected`）才算忙；数据呼叫被忽略
- `+CPAS` **3（响铃）/ 4（通话中）→ CALL_ACTIVE**；**1（不可用）/ 2（未知）/ 5（休眠）→ CALL_STATUS_UNAVAILABLE**（以前一律算 ACTIVE）
- 其它非 0 或缺失 → 仍拒绝，不写入

用修复时模块真实的 `call-status` 快照验证：修复前 `CALL_ACTIVE` → 修复后 `null`（空闲）。新增了「data call + CPAS 0 → 空闲」的回归测试。

## 模块实测（2.0.2 上做的，2.0.3 只改了判断逻辑）

```
ports 50ms → COM3, COM4, COM5       find-at 683ms → COM3
module-status 392ms → CSQ 31        device-check ok
network-traffic → Quectel ECM Adapter, 192.168.225.20, gateway 192.168.225.1,
                  statisticsSource=windows-performance, driverReady=true
```

## 升级 / 回退注意

先退出旧版再升级。本版不涉及本地设置迁移。如果正在使用 2.0.2，建议尽快升级：2.0.2 在线时会挡住拨号和部分维护操作。

## 验证方式

`npm run check`：35 个 JS 文件，0 错误。全量测试 377 项，376 通过（唯一失败是 Tauri 环境问题）。**没有在真机上实际制造语音通话验证拦截**（只验证了空闲状态不再误报）；其余验证边界同 2.0.2。

Edge 或 Windows 可能提示文件不常见。请只从本仓库 Releases 下载；下载后可用发布页的 `SHA256SUMS.txt` 校验。
