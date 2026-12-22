# 大疆 4G 助手 2.0.1 · Windows 64 位

先退出旧版。[安装版（推荐）](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v2.0.1/DJI-4G-Assistant-Setup-2.0.1-x64.exe) 与[免安装版](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v2.0.1/DJI-4G-Assistant-Portable-2.0.1-x64.exe) 二选一，功能相同。

## 信号显示加上 dBm

主界面「信号」原来只显示 CSQ 原始值（`20/31`），看不出强弱。现在同时显示 dBm：`20/31 · -73 dBm`。

换算按 3GPP TS 27.007：CSQ 0–31 有效，`dBm = -113 + 2 × CSQ`；99（未知/检测不到）或超范围仍显示「未知」。

## 修复网络采样的竞态

驱动或网卡变化调用 `invalidate()` 后，如果上一次采样还在进行中，普通轮询会继续拿到那个旧的 pending 结果（旧数据、`ok:true`）。现在旧采样返回 `ok:false`（"Network details changed during sampling. Refresh again."）并补一次新的全量读取；多次失效的刷新排队也不会再丢。

## 通话中不做会打断模块的操作

新增「模块空闲」检查（`AT+CLCC` + `AT+CPAS`）：

- **拨号前**：正在通话 / 响铃时拒绝拨号（`CALL_ACTIVE`），不发送 `ATD`；无法确认状态时也拒绝。
- **会打断模块的操作前**（禁止/恢复大疆流量、Wi-Fi 优先级、USB 网络模式、IMS 开关、USB 语音设置）：同样先确认没有通话；无法确认 → 拒绝，不写入。
- 界面新增对应错误文案（代码 22 = 正在通话，23 = 无法确认空闲，设置均未修改）。

## 验证方式

本机测试 374 项，373 通过；唯一失败是 Tauri 实验目录的 sandbox 删除测试（环境问题，与本改动无关）。`npm run check` 35 个 JS 文件 0 错误。新增了 CSQ 边界换算、采样失效竞态、空闲检查拦截（22/23）的用例。

## 验证边界

**没有在真机上实际拨号或制造通话来验证这次新增的拦截**——那条路径靠单元测试覆盖。信号 dBm 显示也只验证了渲染逻辑，没有接模块人工查看页面。其它未做的借鉴项（发布签名、回执核对、架构/排障文档、手机端设计）不在本版。

Edge 或 Windows 可能提示文件不常见。请只从本仓库 Releases 下载；下载后可用发布页的 `SHA256SUMS.txt` 校验。
