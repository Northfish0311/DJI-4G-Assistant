# 大疆 4G 助手 2.0.0 · Windows 64 位

先退出旧版。[安装版（推荐）](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v2.0.0/DJI-4G-Assistant-Setup-2.0.0-x64.exe) 与[免安装版](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v2.0.0/DJI-4G-Assistant-Portable-2.0.0-x64.exe) 二选一，功能相同。

这是 1.9.9 之后的累计更新，界面上没有新按钮，改的是速度、内存和一处显示错误。

## 速度

- 网络流量页的性能计数器查询改为在 WMI 里先过滤（只查 Quectel / WWAN 等网卡），并只取需要的字段：本机实测 **875 ms → 17 ms**（约 −98%）。没有网卡时不查。
- 排除 `WFP Native MAC Layer` 伪网卡和已不存在的接口，流量页不再把 Windows 的过滤层当成网卡显示。
- 「自动扫描」找 AT 口时，第二轮端口名单没变的话复用第一轮串口清单，少查一次。
- 电脑地址缓存 5 秒：打开页面时不再每次轮询都去问系统网卡。
- 接口路由从 51 个 `if` 拆成路由表，每次请求一次查找；静态文件缓存加了上限（64 条 / 32 MB），不会无限涨。

## 修复

- 「Windows 网络」信息输出原来会显示一堆 `Microsoft.PowerShell.Commands.Internal.Format.FormatStartData` 之类的类型名，现在恢复正常表格（这是 11 月就有的老问题）。

## 验证方式

插着模块实测：AT 口 COM3，NMEA COM5，ECM 网卡 `192.168.225.20`、网关 `192.168.225.1`、DHCP 已启用、驱动 `19.0.33.201`、驱动就绪。`/api/find-at` 744 ms 找到 COM3；网络流量统计来源为 `windows-performance`，数字正常。

测试 369 项，368 通过（唯一失败是 Tauri 实验目录的 sandbox 删除测试，与本改动无关），语法检查 35 个 JS 文件 0 错误。

## 验证边界

**未用手机实测扫码配对**，也未逐项人工点过所有页面；上述数字来自本机命令行与调试接口。局域网开关默认关闭，需要时在配对窗口打开并确认。

Edge 或 Windows 可能提示文件不常见。请只从本仓库 Releases 下载；下载后可用发布页的 `SHA256SUMS.txt` 校验。
