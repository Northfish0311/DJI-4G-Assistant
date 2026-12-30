# 大疆 4G 助手 3.0.0 · Windows 版

安装包为 `DJI-4G-Assistant-Windows-Setup-3.0.0-x64.exe` 和 `DJI-4G-Assistant-Windows-Portable-3.0.0-x64.exe`。

3.0 的主要功能是**手机远程（SIP 网关）**：手机上的 SIP 客户端可以通过这台 Windows 电脑的 4G 模块接打电话。它是实验功能，**默认关闭**，需要在电话页打开并保存；不修改现有本地设置、流量账本、SIM、APN、USB 模式或模块固件，可覆盖安装。

## 手机远程（SIP 网关）

电话页新增「手机远程（SIP 网关）」状态卡和设置表单：

- 可填写启用开关、SIP 用户名/密码、监听地址、SIP 端口、对手机公布的地址、AT 串口、RTP 端口、模块声音开关。
- 配置保存到应用数据目录的 `sip-gateway.json`（含 SIP 密码，仅本机；状态接口不会返回密码），保存后会停止旧网关并按新配置立刻重启。
- 卡片显示网关状态、SIP/RTP 端口、已注册手机数量和当前 SIP 通话状态；不想用时直接取消“启用 SIP 网关”并保存即可关闭。
- 仍可用 `ALLOW_SIP_GATEWAY=1`、`SIP_GATEWAY_*` 等环境变量启动；显式设置环境变量时优先于保存文件。`SIP_GATEWAY_AUDIO=0` 可只跑信令。
- 局域网或 Tailscale 等私有网络内使用。**不要将 SIP/RTP 端口映射到公网**：当前 SIP 与 RTP 都是明文 UDP，无 TLS/SRTP。SIP 密码不要复用控制台密码。

### 协议与音频

- 新增纯 Node 的 SIP 信令：Digest 鉴权、REGISTER、OPTIONS、外呼 INVITE、模块来电→手机 INVITE、100/180/200、ACK、BYE、CANCEL；忙线 486，模块提前结束 480，按 Via branch 合并重传。
- AT 呼叫接入复用现有串口队列：空闲检查、`ATD`、`ATA`、`ATH`、`AT+CLCC`/`AT+CPAS` 状态轮询。
- RTP 媒体使用 G.711 PCMU/8000（8 kHz 窄带）；SDP 协商和 RTP 收发在 Node；Go/WASAPI 新增 `--sip-bridge` 模式，只开模块 UAC 声卡，经 stdio PCM 与 RTP 桥接，不经过电脑麦克风/扬声器。
- 通话建立后自动 `voiceRuntime.startRoute()` → 启动音频桥；挂断/结束时按相反顺序停止，失败会回滚模块路由。
- 仅支持 PCMU/8000 和一路通话；尚未做完整 ACK/挂断超时回收、TLS/SRTP 或锁屏推送。

## 其它改动

- 复制日志时遮挡括号手机号（PR #3）。
- CI 为 pull request 增加 JavaScript 检查（PR #4）。

## 验证方式

- `npm run check`：47 个 JS 文件，0 错误。
- 全量测试 **471 项，470 通过**；唯一失败是 Tauri 实验目录的 sandbox 删除测试（已知本地环境问题，与本版无关）。
- Go voice 测试通过（`node scripts/build-voice.cjs` 会运行）。
- 真机只读验证：真实 COM3 模块的 `snapshot` 返回 `ok`；启用网关后 SIP `OPTIONS` 回 `200 OK`；保存配置并重启网关后仍回 `200 OK`。
- 真声卡 smoke：`VoiceBridge --sip-bridge` 约 580ms READY，1.5 秒收到 75 帧 PCM；Chrome 里打开电话页填写并保存表单，状态变为“运行中”。

## 验证边界（重要）

**尚未用真实 VoLTE SIM 和真实手机 SIP 客户端做双向通话验收。** 当前模块 `AT+QCFG="ims"` 返回 `1,0`，`AT+CLCC` 只有数据呼叫、没有语音，可能还需换一张已开通 VoLTE 的 SIM 或解决运营商 IMS。没有验证真实来电/外呼、接通后的双向声音、长通话稳定性和外网 Tailscale 路径。因此 3.0 的 SIP 网关仍是实验功能；不支持时请只关闭该开关，不影响原有 Windows 功能。

Edge 或 Windows 可能提示文件不常见。请只从本仓库 Releases 下载；下载后可用发布页的 `SHA256SUMS.txt` 校验。
