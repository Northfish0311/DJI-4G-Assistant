# 手机出门接打电话：Windows 远程语音网关（3.0 实验）

状态：2026-12-30 已实现并随 **v3.0.0** 发布，默认关闭；在电话页的「手机远程（SIP 网关）」卡片启用。用户后决定先完善 Windows 桌面版；只插电的独立路线见 [STANDALONE-MODULE-VOICE.md](STANDALONE-MODULE-VOICE.md)。**真实 VoLTE 双向通话尚未验收**（当前模块 `ims 1,0`），详见下方进度。

## 两条路线的区别

| 路线 | 形态 | 和本项目的关系 |
| --- | --- | --- |
| USB-C 直连手机 | 模块用数据线接到 iPhone/Android，手机 App 直接和模块说话 | 需要手机端 USB 驱动和原生 App，不是 Windows 主机方案；暂不做 |
| 手机软件配对，模块插电 | 一个常开主机接模块，手机 App 配对后经局域网/互联网用它打电话 | **本项目走这条的 Windows 版**：Windows 保持开机当网关，手机用 SIP 客户端接入 |

小红书/App Store 的“4G模块电话”“xike phone”把两种都覆盖了；我们做的是第二种的 Windows 主机版。Windows 关机或休眠时，手机无法经它打电话；模块单独插充电器不能工作。

## 现状

- 现有的手机浏览器/客户端只能遥控 Windows 端点拨号、接听、挂断；**声音留在 Windows**。
- 本机已有：AT 通话控制（`ATD` / `ATA` / `ATH` / `AT+CLCC`）、来电状态解析、`voiceRuntime.startRoute()`（ADB/voice 运行时/AT 声音路由）、Go WASAPI 本地声音桥（`native/voice`，8 kHz 单声道）。
- 相关仓库里 ActionUnity/dji-4g-sip 已验证 Windows 单文件 SIP/RTP + WASAPI 路线，但它自带一整套 AT/ADB/SIP 服务器；我们只参考协议和结构，不整体替换现有服务器。
- 当前模块必须先完成现有的“通话声音设置”（voice runtime 就绪），并插入一张当地可用的 VoLTE SIM。未验证的卡/网络状态下（例如 IMS 未就绪）网关只能如实报错，不假装能打。

## 目标架构（草案）

```text
手机 SIP 客户端（Linphone/Groundwire 等）
     │  SIP/UDP（注册、INVITE、ACK、BYE）
     │  RTP/UDP（G.711 PCMU，8 kHz，20 ms）
     ▼
Windows 本机（Electron 主进程里的 Node HTTP server）
  ├─ SIP 信令 / Digest 鉴权 / 单路呼叫状态机       （新模块）
  ├─ 复用现有 AT 队列：呼叫动作、AT+CLCC 来电检测   （已有）
  ├─ 复用 voiceRuntime：启动/停止模块语音路由        （已有）
  └─ RTP 音频桥：模块 UAC 声音 ↔ PCMU ↔ 手机       （在 native/voice 基础上扩展）
     ▼ USB（COM AT / WinUSB ADB / UAC 8 kHz）
  QDC507 → 运营商 VoLTE
```

### 首选 MVP（一路呼叫，纯局域网/Tailscale）

- 默认关闭，显式开启后才监听（不要默认开 UDP 5060 到公网）。
- SIP 注册：单用户/多用户可配置，Digest MD5 鉴权；拒绝无凭据的 REGISTER/INVITE。
- 外呼：手机 SIP INVITE 到 `<号码>@网关`，把它映射成现有 `ATD<号码>`；接听后 200 OK → RTP。
- 来电：后台轮询 `AT+CLCC` 看到 RING/来电号码 → 向已注册手机发 INVITE；手机接听 → `ATA` → RTP。手机挂断 → `ATH`；模块挂断 → 发 BYE。
- 媒体：SDP 只谈 `PCMU/8000`（payload type 0）；20 ms 20 字节 RTP。先不做 hold/转接/通话中 DTMF/录音/多方。
- 音频：模块 UAC 声卡单独打开，不经过电脑扬声器/麦克风；Go 侧处理 PCMU 编解码与 RTP 收发，Node 侧只传 SIP 信令。
- 手机接入方式：可信局域网或 Tailscale/EasyTier 等私有网络内直连 Windows；不提供公网穿透、不映射 SIP/RTP 到公网（明文 UDP）。
- 没有来电通知时，手机 SIP 客户端要能保持注册；iOS 锁屏在线推送留到后续（Linphone FlexiAPI / PushKit 或自有 App）。

### 后续

- iOS/Android 原生 App / CallKit / PushKit；可能复用现有移动端配对项目。
- 网页控制面板：网关开关、SIP 账号、已注册设备、当前呼叫；与现有桌面 UI 的通话状态统一。
- 安全加固：仅允许白名单网段/接口、失败鉴权限速、会话超时回收、日志不写密码/SIP 凭据。
- 短信经 SIP MESSAGE 或继续用现有网页；录音；DTMF。

## 实施里程碑

| 阶段 | 内容 | 验证 |
| --- | --- | --- |
| M0 | 本方案、协议与安全边界 | 文档评审 |
| M1 | 纯 Node 的 SIP 解析/回复/Digest 鉴权；回环 UDP 测试 | 无硬件：REGISTER/INVITE/ACK/BYE 单元测试 |
| M2 | 呼叫状态机接现有 AT 队列 + 来电检测；用假 AT 响应测试 | 无硬件：状态迁移、忙线、超时、挂断 |
| M3 | Go 侧 PCMU/RTP（先用测试音频），与 Node 协商 SDP | 本机回环/两台 PC 的 RTP 验证 |
| M4 | 接 WASAPI 模块 UAC，实测 VoLTE 来电/外呼/挂断 | 真实 VoLTE SIM + 手机 |

**截至 2026-12-30 晚的进度**

- M1 已完成：`web/sip-message.js` + `web/sip-gateway.js`；SIP 解析/回复、Digest 鉴权、REGISTER、OPTIONS 和 UDP 回环测试（7 项）。
- M2 进行中：已做 INVITE 鉴权 → `callHandler.dial(number)` 外呼；回 `100 Trying`，接受后 `180 Ringing`，忙线/失败 `486/480`；重传按 Via branch 合并，同一呼叫只拨一次。已接真实 AT 适配器：`web/sip-call-handler.js` + `server.sipCallHandler(portName)`，在同一串口临界区先 `AT+CLCC`/`AT+CPAS` 查空闲，再用现有 `buildCallAction` 生成 `ATD…;`；忙线→`BUSY`，状态不可用→`UNAVAILABLE`，命令失败→`DIAL_FAILED`（注入测试）。同一适配器还提供 `snapshot()`（`AT+CLCC`+`AT+CPAS`）、`answer()`（`ATA`）、`hangup()`（`ATH`）；5 项注入测试通过，并已用真实 COM3 模块只读跑通 snapshot（activity 0，唯一呼叫是 mode=1 数据呼叫，voiceCalls 0）。外呼的 200 OK（带 PCMU/8000 SDP）、ACK 激活、手机 BYE→200 并调用 `hangup()` 已做并有回环测试。来电侧已做 `inviteRegistered()`：向最近注册手机发 INVITE（PCMU offer），处理 100/180/200，收到 200 后回 ACK 并调用 `answer()`，保存 `phoneInvite.remoteMedia`。已有 `web/sip-gateway-service.js`（`SipGatewayService`）按轮询 snapshot 驱动：来电→`inviteRegistered()`，外呼 ringing+active→`acceptInvite(localPort)`，并 `rtp.setRemote()`；`acceptInvite` 现在区分本地 RTP 端口（进 answer SDP）和手机 offer 的远端地址。3 项服务回环测试通过。已做模块挂断时网关主动发 BYE（外呼→手机、来电→手机两个方向，收到 200 后清会话）以及手机 BYE 结束来电→执行 `hangup()`。已接服务器启动入口：`ALLOW_SIP_GATEWAY=1` 加环境变量时，`startServer()` 会创建 SIP/RTP/轮询服务；已用真实 COM3 做 smoke：服务运行、SIP OPTIONS 回 200、服务器 close 后停止。已做 CANCEL：手机接通前取消→200(CANCEL)+487(原 INVITE)+`hangup()`；模块提前停铃→网关向手机 CANCEL，收到 487 后清会话。模块在手机接听前消失时，连续两次空 CLCC 快照后对原 INVITE 回 `480 Temporarily Unavailable` 并释放会话（单次空快照只计一次，避免刚拨号的竞态）。其余拒绝/异常/长超时回收仍未完整。电话页已有只读状态卡和可编辑设置表单；**真实通话验收仍未做**（音频接线见下一项）。
- M3 部分：`web/sip-media.js` 已有 G.711 PCMU 编解码、RTP 打包/解析、`RtpPcmuSender`、SDP 解析和 PCMU 应答 SDP。`web/sip-rtp.js` 的 `SipRtpSession` 已能绑定 UDP 端口、向 `setRemote()` 的地址发 20 ms PCMU 帧、收包解码并丢弃非 PCMU/错误长度包；两实例 loopback 交换测试通过。服务已通过 `useRemote()` 把 SDP 远端喂给 `SipRtpSession`。Go/WASAPI 新增 `--sip-bridge` 模式（只开模块声卡，经 stdin/stdout 传 `PCM <base64>`，每帧 160 样本）；`web/sip-audio-bridge.js` 负责 spawn 并把 PCM 双向接到 `SipRtpSession`。Go 测试和 fake-child 测试通过；真实声卡 smoke 也能在约 580ms 后 READY，1.5 秒收到 75 帧。已接 `SipCallAudioController`：服务在通话建立后自动 `voiceRuntime.startRoute()` → `SipAudioBridge.start()`，结束时按相反顺序 stop；桥启动失败会回滚路由并允许下一次重试。`startSipGatewayIfConfigured()` 用 `VoiceBridge --probe` 自动选 AC Interface 模块端点。**真实通话语音还没验收（当前 IMS 未启用）。**
- M4 进行中、未验收：音频链路代码已接好（voice route → WASAPI bridge → RTP），并加 `SIP_GATEWAY_AUDIO=0` 可只跑信令。模块已插上（一代，ADB root 可用），但 `ims 1,0` 且 voice runtime 未加载，当前不能验收通话。详见 `STANDALONE-MODULE-VOICE.md`。

### 当前启动方式（环境变量 MVP + 电话页状态卡/设置表单）

启动 app/server 前设置：

- `ALLOW_SIP_GATEWAY=1`（默认关闭；不设则不启动）
- `ALLOW_CALL_ACTIONS=1`（desktop main.js 已自动设置）
- `ALLOW_VOICE_RUNTIME=1`（desktop main.js 已自动设置；用于模块声音路由）。只想跑信令、不接声音时设 `SIP_GATEWAY_AUDIO=0`
- `SIP_GATEWAY_COM=COM3`（或先用页面 Find AT 填 detectedAtPort）
- `SIP_GATEWAY_USER`、`SIP_GATEWAY_PASSWORD`（必填，独立于控制台 token）
- 可选：`SIP_GATEWAY_REALM`（dji4g）、`SIP_GATEWAY_HOST`（默认 127.0.0.1）、`SIP_GATEWAY_PORT`（默认 5060）、`SIP_GATEWAY_ADVERTISE_HOST`（通配监听时必须，写手机能到的 IP）、`SIP_GATEWAY_RTP_HOST`、`SIP_GATEWAY_RTP_PORT`（默认 0，临时端口）、`SIP_GATEWAY_POLL_MS`（250–10000，默认 1000）

`startSipGatewayIfConfigured()` / `sipGatewayStatus()` 已从 `web/server.js` 导出；`GET /api/sip-gateway-status` 返回是否开启/已配置、SIP/RTP 端口、注册数和当前呼叫状态（不返回密码）。电话页新加的 `#sipGatewayPanel`（`web/public/remote-sip.js`）每 5 秒刷新这些状态，并在 `#sipGatewayForm` 里编辑和提交配置（密码不回显，留空且用户名不变则沿用已保存的密码）。手机 SIP 客户端填：服务器=<这台电脑的局域网/Tailscale IP>:端口，传输 UDP，用户/密码同上，编码 PCMU/8000。3.0.1 起电话设置/通话能力/SIP 网关三个区块默认展开，并新增「一键开启（推荐）」（自动生成 `phone` 用户和 16 位密码、选本机 IPv4、必要时自动 Find AT、0.0.0.0:5060）与「关闭远程网关」按钮；状态接口另带 `localAddresses`/`detectedAtPort` 供一键配置用。同一 3.0.1 重新发布的安装包已将 `#sipGatewayPanel` 移到电话页主栏（`call-main`，最近通话下方），宽屏下表单两列、复选框恢复 18px，长标签和提示正常换行，修复窄侧栏里文字显示不全的问题。3.0.2 起状态接口另返回 `audioState`（如 `starting`/`connected`/`start_failed`/`stop_failed`/`disconnected`）与 `audioFrames`（手机→模块、模块→手机两个方向的帧数和最近 5 秒是否有帧）；页面会提示声音未连接、音频桥接意外退出或最近 5 秒无手机/模块音频帧。3.0.2 还用 `sameVoice` 把每个 SIP 对话绑定到一路模块语音呼叫和一路音频桥，BYE/CANCEL 重发最多 32 秒后释放，空 CLCC 不再一次就判挂断。
`POST /api/sip-gateway-config` 接收 `enabled/user/password/host/port/advertiseHost/com/audioEnabled/rtpPort`：保存到 `dataRoot/sip-gateway.json`（本机文件含 SIP 密码，状态接口从不返回它）、停止旧服务并按新配置启动/重启。若环境已显式设置 `ALLOW_SIP_GATEWAY`，环境变量优先，不加载保存文件。电话页的设置表单通过该接口保存并立即应用（会先停旧网关再按新配置启动）。
**音频链路（voiceRuntime → WASAPI `--sip-bridge` → RTP → PCMU）已接好，但真实 VoLTE 通话未验收；当前模块 `ims 1,0`。**

## 安全与能力边界（必须写进帮助）

- SIP/RTP 是明文 UDP；**禁止把 5060/RTP 端口映射到公网**。出门使用 Tailscale 等私有网络或后续的加密方案。
- SIP 密码单独设置，不复用 Windows 控制台密码；不写入日志/URL。
- 只支持一路通话；未开通 VoLTE 的 SIM 会失败并显示现有语音状态提示。
- 8 kHz 窄带音质；电脑休眠/关机时手机打不了。
- 目前不修改固件、不新增 ADB/USB 模式；沿用用户已完成的声音设置。

## 参考

- [ActionUnity/dji-4g-sip](https://github.com/ActionUnity/dji-4g-sip)：Windows SIP/RTP 网关，MIT，可直接看它的 Digest 鉴权、SDP、RTP 与 Linphone 推送实现。
- [404-c/DJ4G-Agent](https://github.com/404-c/DJ4G-Agent)：OpenWrt + iPhone AirSIM，适合“家里小主机永远在线”。
- [robin0227/DJI-4G-N1-CellBridge](https://github.com/robin0227/DJI-4G-N1-CellBridge)：OpenWrt/iStoreOS + CellBridge + YakPhone + Tailscale。
- [mccding/CellBridge](https://github.com/mccding/CellBridge)：上述 SIP 网关的上游之一。
- 小红书 App Store 的“4G模块电话”（xiketeck.com/zh/module-phone）：USB-C 直连 + 无线回家模式，是另一条产品路线。
