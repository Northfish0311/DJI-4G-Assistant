# 模块独立供电 + 手机配对：方向修正（2026-12-30）

用户明确：**不要 Windows 主机**，也不是 USB-C 直连手机。目标是模块接充电宝/充电头就能独立运行，手机 App 配对后在外接打电话。本文件记录目前查到的可行路径和未验证项；`REMOTE-VOICE-GATEWAY.md` 里的 Windows SIP 网关降为备选，不再优先。

## 商业 App（震 商）

- [一代4G模块电话](https://apps.apple.com/cn/app/id6837452762)：¥28，v1.6.3（2026-12-28），iOS 16.1+。一代模块 USB 直连或云端；云端模式“模块只需保持供电和联网”。首次要 USB 绑定；大陆账号用北京模块，美区/港区可用首尔模块；多线路、锁屏提醒、通话录音。
- [二代4G模块电话](https://apps.apple.com/cn/app/id6841817202)：¥38，v0.2.0（2026-12-20），iOS 17.4+。配套 **NL668T-GL** 二代模块（Dongle 2 的模组）。USB 一键配对 / 私密配对卡；云端可选，仅云端时模块与手机都要保持联网，加密中继；符合条件的线路有 72 小时试用；改 SIM/网络设置仍要 USB 直连。

**关键限制：**不是原厂模块插电就能用。App 描述要求“已配置的兼容模块 / 完成专用部署 / 已开通云端服务 / 有效授权”。第一次仍需 USB 绑定或部署；之后才能拔掉主机。实际是**模块内配套服务/固件 + 厂商云端中继**，手机 App 只是客户端。购买 App 不含模块、SIM、套餐。

## 开源同类（一代）：DJOneRelay

[xmgzxmgz/DJOneRelay](https://github.com/xmgzxmgz/DJOneRelay) · MIT。

- `djonrelay-server`（VPS，按 Token 路由反向隧道、Web/WS 网关）
- `djonrelay-device`（模组侧 ARM32，主动外连云端 :19000）
- `djonrelay-agent`（模组侧 AT：短信/通话/状态，可选 PCM 语音转发）
- 客户端：Web、Android、iOS。
- 部署：ADB 把静态二进制推到 `/data/djonrelay/`，写 `/etc/init.d/djonrelay` 自启；不改基带，删除目录可卸载。之后模块只插电。
- 协议：7575 控制面 JSON 行；7580 裸 PCM（8 kHz / 16-bit / 单声道 / 20 ms）。“通话音频依赖模组侧语音桥”，没有语音桥时只有信令。隧道默认明文 TCP，需自加 TLS，Token 即凭证。
- README 自述：**真机刷机与真实 AT 尚未实测**；Android/iOS 客户端源码就绪但未真机构建验证。

## 硬件边界

- 一代：Quectel EG25-G / QDC507（USB 2CA3:4006，伪装后 2C7C:0125）
- 二代：Fibocom NL668T-GL（USB 2CA3:4009）；参考 [azizmisirli/openig831t](https://github.com/azizmisirli/openig831t)、[Air-Air3s/DJI_ETG2-LTE](https://github.com/Air-Air3s/DJI_ETG2-LTE)；[bibilabusensei/DJICellularPhone](https://github.com/bibilabusensei/DJICellularPhone) 是二代 iOS 研究（普通电话仍未实现）。
- 两代不是同一套 agent；一代有 DJOneRelay 可评估，二代目前没有完整的“脱离电脑 + 通话”开源方案。

## 下一步

1. 确认手头模块代际/型号；Windows 上查 `VID_2CA3` 设备与 ADB 是否能连（本轮 `Get-PnpDevice` 没看到设备、系统没有 adb，暂无法实测）。
2. 一代：验证 DJOneRelay 的 ADB 部署、`/data` 可写、ARM32 程序、语音桥 `--pcm` 设备、VPS + Token，以及 VoLTE SIM 的双向通话。
3. 二代：另立项研究 NL668T-GL 的 ADB/Linux 与语音桥。
4. Windows 版后续只适合做“一次性 ADB 部署 + 云端 Token 配置”，不再作为通话时的常开主机。

## 实机只读探测（2026-12-30 晚）

用户重新插上了模块。Windows 枚举到 `VID_2C7C&PID_0125`（COM3 AT、COM4 DM、COM5 NMEA、ADB Interface、ECM、UAC）。系统没有 adb，但项目自带 `web/adb-usb.js` 可连：`id -u` = 0，`uname -a` = mdm9607 3.18.44 armv7l；MemTotal 43460 kB、MemAvailable 17020 kB；`/data` 剩 15.1M，rootfs 85% 已用。

- 语音运行时当前未加载：`/tmp/dji4g-assistant-voice` 不存在、`lsmod` 空、`/proc/asound/cards` 为 `--- no soundcards ---`。
- 只读 AT：`CPAS 0`；`CLCC` 仅数据呼叫（mode=1）；`CSQ 31,99`；`CEREG 0,5`；`CGATT 1`；`CGPADDR 10.121.33.173`；`QCFG="ims"` = `1,0`（VoLTE 未启用）。
- 结论：ADB root 可用，一代模块放 ARM32 agent 的资源条件成立；但当前没有语音能力可验收（IMS 关闭、voice runtime 未加载）。本轮未写入模块。

