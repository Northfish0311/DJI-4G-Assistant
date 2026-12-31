# 大疆 4G 助手 · Windows 版 | DJI 4G Assistant for Windows

[![Windows x64](https://img.shields.io/badge/Windows-x64-0078D4?logo=windows&logoColor=white)](#下载文件怎么选)
[![Latest release](https://img.shields.io/github/v/release/Northfish0311/DJI-4G-Assistant?label=release&color=2ea44f)](https://github.com/Northfish0311/DJI-4G-Assistant/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Northfish0311/DJI-4G-Assistant/total?label=downloads&color=2ea44f)](https://github.com/Northfish0311/DJI-4G-Assistant/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**把闲置的大疆 4G 模块，变成 Windows 上能上网、收短信、管 eSIM、打电话的一条龙助手。**

适用于 Windows 64 位（x64）电脑。插上第一代大疆 4G 模块或兼容 USB LTE 模块，就能查看网络与注册状态、收发短信、管理多 EID 的 eSIM 套餐、接打电话、查流量、做诊断。不用装 Node.js，也不用手动填 COM 口。

**[下载 Windows 安装版（推荐）](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v3.0.2/DJI-4G-Assistant-Windows-Setup-3.0.2-x64.exe)** · [Windows 免安装版](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v3.0.2/DJI-4G-Assistant-Windows-Portable-3.0.2-x64.exe) · [所有发布版本](https://github.com/Northfish0311/DJI-4G-Assistant/releases)

![大疆 4G 助手 Windows 版概览：首屏显示上网出口、模块注册和当前卡](docs/images/overview.jpg)

- **Windows 用户的一站式选择**：同类项目很多只做 macOS，这个提供 Windows x64 安装版和免安装版，安装包已包含运行所需组件。
- **默认只监听本机**：手机、平板远程访问要手动开启“连接手机 / 平板”；eSIM、短信、通话都由本机直连模块。
- **有边界地报告**：没有可靠读数时显示“未检测 / --”，写操作需要确认；通话能否使用取决于 SIM 和运营商，页面会给出当前状态。
- **免费开源（MIT）**：代码、打包脚本和每次发布的 SHA-256 都在仓库里，可以自己审计和构建。

> **English readers:** an open-source Windows x64 desktop console for the DJI Cellular Dongle (QDC507 / Quectel EG25-G) — eSIM profiles, SMS, calls, 4G networking, traffic usage and diagnostics. [Download the latest release](https://github.com/Northfish0311/DJI-4G-Assistant/releases/latest) · [English overview](#dji-4g-assistant-for-windows-x64)

如果这个项目让你的模块重新派上用场，点个 **Star** ★ 就是最直接的支持——让更多在找 Windows 方案的人看到它。

## Windows 快速开始

1. **打开软件。** 上方两个版本功能相同，选一个即可。安装版双击安装后，在开始菜单搜索 **DJI 4G Assistant**；免安装版直接双击运行。升级前先退出旧版。
2. **插入模块。** 装好 SIM 卡或 eSIM 转接卡，把模块插到电脑的 USB 口。助手会自动查找设备，不用输入网址、COM 号，也不用装 Node.js。
3. **打开你要用的页面。** 看来信点 **短信**，管理套餐点 **eSIM**，选择电脑是否使用卡流量点 **网络**。如果模块能上网、助手却找不到短信串口，先看 [Windows 驱动说明](docs/Windows驱动说明.md)。

### 电脑用 Wi-Fi，模块留着收短信

在 **Windows 桌面助手 → 网络** 操作。先连好 Wi-Fi，再插模块；点击按钮后按 Windows 提示确认。**只插模块并不会自动开启流量保护。**

| 你想怎么用 | 点哪个按钮 | Wi-Fi 断开后 | 怎么撤销 |
| --- | --- | --- | --- |
| 只用模块收短信，不让电脑走这张卡上网 | **禁止大疆流量** | 电脑不会改走这张大疆网卡 | **允许大疆流量** |
| 平时用 Wi-Fi，断线时可以用卡上网 | **优先使用 Wi-Fi** | 电脑仍可能使用卡流量 | **恢复原优先级** |

禁止流量只停用模块的 USB 网卡，不修改 SIM、APN 或独立短信串口。**模块自带的 USB 管理网页也会暂时打不开**，这不等于卡坏了。新版桌面助手在停用或恢复后会只读检查短信控制口，也可在网络页手动重查；检查只发送 `AT+CPMS?`，不读取或删除短信正文。串口应答不代表运营商的新短信已送达；要确认收信，请实际发送一条测试短信，再到短信页刷新查看。手机浏览器不能操作这两个系统设置。

[详细中文使用说明](docs/使用说明.md) · [最新版更新说明](https://github.com/Northfish0311/DJI-4G-Assistant/releases/latest)

## 手机和平板

模块插在 **Windows 电脑** 上，电脑保持运行；手机或平板通过同一可信局域网远程管理。无需装 App，也不是把模块直插手机来管理。

| 设备 | 下载与使用 |
| --- | --- |
| Windows 电脑 | [Windows 版本](https://github.com/Northfish0311/DJI-4G-Assistant/releases/latest)，下载 `Setup-版本号-x64.exe` |
| 安卓手机/平板 | 无需安装，用浏览器即可。想用 App 扫码配对？Android 7.0 及以上可[下载 0.2.1 测试版 APK](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/android-remote-v0.2.1/DJI-4G-Remote-Android-0.2.1-test.apk)。[安卓安装和配对说明](docs/Android使用说明.md) |
| iPhone/iPad | 推荐用 Safari。iOS/iPadOS 16 及以上可选用 [1.0.3 实验版](https://github.com/Northfish0311/DJI-4G-Assistant/releases/tag/ios-remote-v1.0.3)，真机 IPA 须自行签名，无公开 TestFlight 邀请。[iOS 安装说明](docs/iOS安装说明.md) |

## 手机远程（SIP 网关，3.0 实验）

3.0 起，电话页有「手机远程（SIP 网关）」卡片。手机用 SIP 客户端（UDP、PCMU/8000，如 Linphone）通过同一可信局域网或 Tailscale 注册到这台 Windows 主机，即可用模块里的卡呼出/接听。3.0.1 的电话设置/能力面板和远程网关卡片默认展开；点「一键开启（推荐）」会自动生成用户名和密码、选本机 IPv4/AT 串口并启动，再把手机 SIP 客户端要填的信息显示出来；随时可点「关闭远程网关」。也可以手动填表单保存，不需要手改环境变量。3.0.1 后期的重打包已把 SIP 网关设置从窄侧栏移到电话页主栏并改为两列字段，修复了标签、提示和按钮被挤得显示不全的问题；同时把窄侧栏里的「音频桥接 / QDC507 语音运行时 / Windows 声音」状态和麦克风/扬声器选择改为上下排列，避免状态和设备名被截断。3.0.2 加固了 SIP 对话与音频桥的生命周期（重试、超时、断流诊断），隔离流量账本的跨卡基线，并更新桌面主题、概览与拨号盘布局。

**还没用真实 VoLTE SIM 做双向通话验收**；当前模块 IMS 未就绪。不要将 SIP/RTP 端口映射到公网。设置、协议与边界见 [docs/REMOTE-VOICE-GATEWAY.md](docs/REMOTE-VOICE-GATEWAY.md)。

## 下载文件怎么选

在 Releases 页面找 **Windows x64** 的 `.exe`。上方链接对应正式版 **3.0.2**。

| 文件 | 用途 | 是否需要下载 |
| --- | --- | --- |
| 文件名含 `Setup`，以 `x64.exe` 结尾 | Windows 安装版，创建桌面和开始菜单快捷方式 | **普通用户下载这个** |
| 文件名含 `Portable`，以 `x64.exe` 结尾 | Windows 免安装版，双击运行，适合临时测试或放在 U 盘 | 可选 |
| `.exe.blockmap`（旧版发布页可能出现） | 打包工具生成的数据文件，不能单独运行；新版不再发布 | **不要下载** |
| `SHA256SUMS.txt` | 核对安装包与清单是否一致；单独的哈希不能证明来源 | 可选 |
| `SHA256SUMS.txt.minisig`（如有） | 验证清单签名，需可信公钥 | 可选 |
| `Source code (zip)` / `Source code (tar.gz)` | GitHub 自动生成的开发者源码压缩包，不是软件 | **普通用户不要下载** |

程序识别到模块后，可在对应页面使用以下功能；收发短信、通话和上网还取决于 SIM 注册状态及套餐权限：

- **看短信：** 打开“短信”会自动读取，必要时点右上角圆形箭头刷新；旁边的暂停/继续按钮控制定时读取。鼠标停在图标上可看到名称。
- **找短信：** 在会话列表的搜索框输入号码或正文关键词，点击结果查看高亮内容。搜索框右侧叉号可清除搜索；搜索和清除不会删除短信或草稿。
- **发短信：** 点击“新建短信”填写号码和内容；回复已有会话时直接输入内容，再点击“发送短信”并确认。
- **看发送结果：** “已提交”只表示模块确认接受，不等于对方收到。模块拒绝时会显示原始错误码和常见原因；长短信显示已确认提交的段数。若显示“未收到完整确认”，请先核实，不要立即重发整条。失败或结果未知都会保留当前页面的草稿，不会自动重试。
- **切换会话：** 空间够时，左边选会话，右边读短信；窄窗口点会话进入正文，点左箭头返回。切换会话、搜索和语言切换会复用已读内容；换卡或收件箱有变化时才重新解析。
- **接打电话：** 打开“电话”，输入真实号码后点“拨打”；来电时点“接听”。可分别选择 Windows 麦克风和扬声器；拨分机可输入 `主号,,分机#`，每个逗号等待 2 秒。
- **切换 eSIM：** 打开“eSIM”，在目标套餐上点击“切换到此套餐”并确认。程序随后只读核对当前 ICCID/IMSI，并区分“已切换”“网络注册中”和“卡号尚未变化”。
- **下载 eSIM：** 展开“下载新套餐”，粘贴套餐商给你的完整 `LPA:1$...` 激活码后确认。
- **检查 Windows 上网：** 打开“网络”，检查 USB 网卡、IPv4、网关和 DHCP；再到“概览”检查蜂窝注册状态。USB 网卡已连接不代表 SIM 已注册或互联网已经可用。

### 网络、换卡与通话细节

- **网络出口：** 网络页分开显示 IPv4 与 IPv6 默认出口。展开“查看指定地址的选路”可查看 Windows 对两个示例地址的路由选择。只查本机路由表，不测速。Wi-Fi 优先仍允许回落到模块；使用代理的应用也可能走不同的路径。
- **换卡防误发：** 发短信或拨号前复核当前 SIM，无法确认原卡就停止。长短信可能已有部分提交，请先核对。草稿只在本次运行期间按卡暂存，最多保留四张非当前卡，退出软件即清除。升级后请刷新已打开的网页。
- **通话声音：** 只为唯一一通已接通的语音电话建立声音。通话保持、出现第二路语音或无法确认同一通话时，检查本机声音状态。停止声音不等于挂断，计费中的电话请主动挂断。

程序启动后会自动寻找模块、AT 端口和空闲网页端口，不需要手工填写 `COM5`。拨号、接听、挂断和刷新等日常操作直接执行；eSIM 删除、USB 模式、原始模块转换等高风险操作仍会要求确认。

### Edge 和 Windows 安全提醒

项目目前没有购买商业代码签名证书，因此 Edge 下载和 Windows 首次安装时可能显示安全提醒。请先确认下载地址属于本仓库，再按以下步骤操作：

1. Edge 提示文件“不常下载”时，选择“保留”；如果继续询问，选择“显示详细信息”或“仍然保留”。
2. Windows 显示“Windows 已保护你的电脑”时，选择“更多信息”，再选择“仍要运行”。
3. 如果文件不是从本仓库 Releases 下载，或者 SHA256 与发布页不一致，请停止安装并删除文件。

[详细中文使用说明](docs/使用说明.md) · [常见问题排查](docs/TROUBLESHOOTING.md) · [发布包校验](docs/RELEASE-VERIFY.md) · [iOS 状态与实验性远程客户端](docs/iOS安装说明.md) · [硬件安全说明](docs/safety.md) · [安全策略](SECURITY.md)

开发者：[架构说明](docs/ARCHITECTURE.md) · [手机端设计记录](docs/手机端-可借鉴点.md) · [发布说明模板](docs/RELEASE-TEMPLATE.md)

### 最近的界面与操作改进

- **找套餐：** 在 eSIM 页输入名称、运营商或 ICCID，可同时按“全部 / 已启用 / 未启用”筛选；筛选只改变列表，不会切换套餐。
- **编辑备注：** 刷新列表后，展开的详情和未保存的套餐昵称仍会保留。不同 EID 分开记录，关闭页面或更换实体卡后清除；点击“保存”并确认后才会写入卡片。
- **读短信：** 阅读较早短信时，自动刷新保留当前阅读位置；收到新记录后出现“新短信”按钮，点击再跳到底部。刷新失败仍保留现有短信和回复草稿。
- **看网络：** 网卡、下载/上传和连接详情分区排列。刷新失败时保留上次总量与地址，但不再把旧速度显示成实时速度。
- **查日志：** AT 发送后展开结果；日志可暂停跟随、跳到底部、复制和清空，不再打断阅读位置。没有完整 `OK` 回复时明确提示失败。
- **安全写卡：** 下载、切换、改昵称、通知处理和删除前重新读取目标 EID；换卡或读不到时停止，不向未经核对的卡写入。通话期间不执行这些操作。
- **区分写入和刷新：** 写入已成功但列表未更新时，显示保留的旧数据和明确提示，不把它说成写入失败。网络中断或结果不明时保留激活码，先刷新核对，不自动重试写卡。
- **读取失败恢复：** eSIM 读取失败保留卡库、套餐列表和未保存昵称；重新读取成功后清除失败状态。错误或不完整的短信回复不会清空已有短信。

升级不会自动修改 USB、APN、IMS 或卡内套餐。详细操作和验证范围见 [Windows 界面优化说明](docs/WINDOWS-UI-REFINEMENT.md)。

## 一个程序包含的功能

- **设备发现**：USB 身份、COM 口、模块型号、SIM、运营商、信号、注册状态、APN、PDP、模块 IP 和支持设备的模块温度；AT 端口会优先按设备身份扫描并短暂重试。
- **局域网浏览器访问**：手机和平板可访问 Windows 程序的管理页面；模块必须插在 Windows 电脑上，电脑保持运行。
- **iPhone/iPad 远程客户端（实验性，暂停新增开发）**：已有版本通过局域网发现 Windows 主机、扫码配对并保存连接信息；同样依赖 Windows 主机。
- **网络面板**：Windows 网卡状态、IPv4、网关、DHCP、驱动版本和本次运行的收发流量；按卡的今日、近 7 天和账单周期流量统计（可设账单日、额度并导出 CSV）；可修复已验证设备的 Windows ECM 驱动。
- **eSIM 管理**：自动发现并按 EID 去重多个 eUICC 空间，支持本地分类备注；在所选 EID 内列出 Profile、启用、停用、改昵称、下载、处理通知，并在双重确认后删除未启用 Profile。
- **短信**：读取收件箱、发送 UCS2/PDU 中文和长短信、提取常见 4–8 位验证码，并显示存储容量；满仓时可逐条确认删除。
- **电话**：监控来电、拨号、接听、挂断、来电号码和 DTMF，支持逗号延时分机号及 Windows 麦克风/扬声器分别选择；为精确匹配的 QDC507GLEFM21 提供带备份、读回和固定哈希验证的一次性 ADB/UAC 声音向导。
- **USSD**：发送余额或运营商服务代码。
- **AT 工具**：执行诊断指令，危险写入默认受限制。
- **USB 网卡模式**：对已验证的兼容设备切换 `usbnet=0/1`。
- **原始模块初始化**：对已验证的 `2CA3:4006` 先只读检查，再分两步转换为 `2C7C:0125 + usbnet=1`。
- **异常设备救援**：只读收集 USB、驱动、COM、网卡和 AT 基线。

## 电脑、手机和平板访问

Windows 本机直接使用桌面窗口。同一可信 Wi-Fi 下的手机、平板或其他电脑仍可使用浏览器访问“系统”页显示的局域网地址。

桌面版第一次运行会为当前 Windows 用户生成一个随机控制密码，并只保存在应用数据目录。它会在以后启动时继续使用，让 iPhone/iPad 配对一次后无需每次重扫。源码版 Start-Web-Console.cmd 仍为每次启动生成临时密码。

### 手机怎么连

1. 把模块插到 Windows，打开助手并保持运行。让手机和电脑接入同一可信局域网。**局域网访问默认关闭**：在助手顶部打开「连接手机 / 平板」，点击「开启局域网访问」。同一窗口可以随时关闭，或重置配对密码。
2. 在 Windows 助手「系统」页找到**局域网地址**（含端口）。在安卓浏览器或 iPhone/iPad 的 Safari 输入这个地址，按提示输入控制密码。地址由你的电脑决定，不是统一网址。
3. 已安装实验性 App 的用户可改用扫码：打开 Windows 顶部「连接手机 / 平板」，再用 **App 内的扫码按钮**配对。配对后的管理页面来自 Windows；通常更新电脑端并重新连接即可看到新版页面。

手机能远程操作电脑端已开放的功能，但通话声音留在 Windows。模块直插手机能上网，不等于 App 能读短信或管理 eSIM。

**127.0.0.1** 永远表示当前设备自己，不能把电脑上的本机地址原样输入手机。不要把管理端口映射到公网或无认证隧道。

## 多张 EID、eSIM 套餐和流量

### 支持哪些卡

**本项目只处理标准入口和已经适配的厂商入口。未知私有入口不猜、不自动切底层芯片。** 不保证所有品牌、所有“双芯片 / 双 EID”卡都能读全。当前已经用 ESTK 双 EID 卡实测两个空间及其中的套餐；适配规则不包含某个用户的卡号或 EID，换另一张兼容卡会读取它自己的信息。

- **已读取**：该 EID 成功返回了套餐列表。列表为空才显示 0 个套餐。
- **读取失败**：通信或列表查询没有成功，不能据此说卡里没有套餐。先确认模块连接、串口没有被其他软件占用。
- **暂不支持**：卡片需要本项目尚未适配的管理入口或私有芯片切换方式。程序不会为了试读而重置卡片、猜测指令或修改网络模式。

只读到一个 EID 时，页面显示的是“本次已读到一个”，不代表这张卡只能有一个。普通实体 SIM 没有 eSIM 套餐库，也不能按多 EID 卡管理。

### 最简单的用法

1. 插上模块，打开 Windows 软件，等待自动识别。无需填写 COM 口或 AID。
2. 点击 **eSIM**，选择要查看的卡片空间。这个动作只切换页面的管理目标，不会切套餐。
3. 使用某个套餐时，点击 **切换到此套餐**，核对目标后确认。改名、卡号、删除放在 **更多操作与卡号** 中。
4. 首页可以直接进入短信、电话、eSIM、网络。进入短信页会开启定时读取；接打电话的声音仍受设备和运营商能力限制，不能承诺首次插入就有声音。
5. 保持软件运行。检测到串口变化或 SIM 标识变化后，会清除上一张卡的页面数据并重新读取。后台窗口恢复前台后继续检测；暂时的通信失败不会被当作“卡片已空”。必要时可手动点击 **自动扫描**。

删除套餐、下载套餐、改 USB 模式等仍保留明确确认；自动识别不执行这些写操作。

打开软件的 **eSIM** 页，点击 **刷新全部 EID**。程序会分别查询 ESTK 的 **SE0、SE1** 专用入口，以及标准入口、已知兼容入口和本机验证过的私有入口。扫描期间请等候，不要同时用其他工具占用模块串口。

每个读到的 EID 单独显示，下面是该空间内已启用和未启用的套餐。可点击空间的 **管理** 查看套餐，再点击 **改名** 标为“长期卡”或“测试卡”。选中一个空间仅改变管理目标，不会自动启用它的套餐；切换套餐仍须点击套餐按钮并确认。

“已读取套餐列表 2/2”表示本次发现的两个 EID 都成功返回了列表；“套餐未读取”表示查询失败，不等于空卡。只有成功返回空列表才显示 0 个套餐。同一个 EID 通过多个入口返回时会合并，不会重复算成多张卡。界面展示实际读取结果，不保证发现卡片所有隐藏空间。

分类备注只保存在本机 `.local` 目录，不会写入 eSIM 卡。如果卡内有第三个或更多空间，数量不会被限制为两个，但仍须使用标准或已有适配入口。高级区域的私有 AID 选项是历史诊断功能，不属于普通用户流程，不代表对未知厂商或隐藏空间的兼容承诺。

ESTK SE0/SE1 的协议标识来自 [ESTK 官方 OpenEUICC 厂商定义](https://github.com/estkme-group/openeuicc/blob/master/app-common/src/main/java/im/angry/openeuicc/util/Vendors.kt)。本项目独立实现扫描流程，使用原有 lpac；双空间改动已增加模拟测试，具体卡片与固件仍需实测。

需要注意：多 SE/eUICC 卡的其他空间如果被厂商私有切换器隐藏，Windows 模块只暴露一个入口时，软件不能安全地靠猜测找出其余 EID。此时页面会如实显示已访问数量，不会执行来源不明的切卡写指令。套餐商 App 中的订单、尚未下载的套餐和 bootstrap 身份也不等于可管理的 EID/Profile。

套餐剩余流量通常保存在套餐商账户服务器中，不在 eUICC Profile 标准字段里。因此仅凭卡片无法可靠显示 Airalo、Roamless、RedteaGO 等套餐余额，需要分别接入套餐商官方 API。网络页只按 Windows 实际收发量统计，不冒充运营商余额。

网络页的“当前下载/上传”是连续采样计算的平均速度；首次读取会短暂显示“正在采样速度”。只统计当前 USB 网卡，不计入电脑 Wi-Fi 的流量，但包含与模块本地网关的通信。“本次下载/上传”从本次页面首次有效采样开始，重新打开页面、计数重置或统计来源变化时重新计数。模块直插手机或平板时的流量不在此统计范围内。Windows 性能计数只在网卡名称精确且唯一匹配时使用；无法取得可信计数时显示原因，不把未知数据显示成 0。

**流量统计。** 网络页的“流量统计”按天累计本机网卡计数，显示今日、近 7 天、账单周期和全部用量；可填账单日（1–31）和套餐额度（GB），查看本卡账单周期已用比例。每张卡分开记账，可按卡查看周期用量，也可以导出含逐日收发明细的 CSV。账本只保存在本机浏览器，约保留 400 天，清理浏览器数据会丢失；首次见到某张卡、换网卡或计数回退时从新的基线开始，不会把未知来源算到上一张卡。数值仍来自本机网卡计数（含本地流量），不是运营商侧统计。
## Windows 原生模式与 VoHive 模式

| 用途 | 模块模式 | 电脑侧接口 |
| --- | --- | --- |
| Windows 直接联网和使用本软件 | `usbnet=1`（ECM） | Quectel ECM 有线网卡 |
| Linux / VoHive | `usbnet=0`（QMI） | `qmi_wwan` / `cdc-wdm` |

两种网络模式不能同时工作。切换 `usbnet` 会重启并重新枚举模块；Windows 用户保持 `usbnet=1`，只有明确准备把模块交给 Linux/VoHive 时才切到 `usbnet=0`。

排错按固定顺序进行：先看 USB 身份，再看 COM/AT 口，然后检查 SIM、LTE 注册、PDP，最后检查 Windows ECM 网卡、DHCP、IPv4 和网关。前一层未通过时，不要重复写 VID/PID、APN 或 `usbnet`。

## Windows ECM 驱动修复

当模块已经是 `2C7C:0125 + usbnet=1`、蜂窝侧已联网，但 Windows 仍显示网卡断开或拿不到 IPv4 时，打开“网络”页检查驱动。仅当程序精确发现 `USB\VID_2C7C&PID_0125&MI_04` 时，才会开放“安装或修复官方驱动”。

确认后，程序会请求 Windows 管理员授权，从 Quectel 官方地址下载 ECM V1.0 驱动包，核对内置 SHA256 和数字签名，备份当前 Quectel 驱动，再安装已验证的 `Quectel ECM Adapter 19.0.33.201`。项目仓库和安装包不内置该驱动。驱动已正确安装时按钮只检查状态，不重复修改；目标接口不存在、校验失败或签名无效时立即停止。


## QDC507 接打电话和声音

拨号、接听、挂断、来电号码和 DTMF 仍使用 AT 指令，不需要开启 ADB。双向声音是另一条链路，本版本为已验证的 `QDC507 / QDC507GLEFM21` 增加了引导式实验功能。

第一次使用声音时，在“电话”页按顺序操作：

先展开“通话设置”，点击“刷新状态”。如果显示 **IMS 已关闭**，点击“启用 VoLTE”并确认。程序只为已验证的 QDC507GLEFM21 保存当前模块的 IMS 基线，然后启用 IMS、读回核对并重启；保留 APN、ECM、eSIM 套餐和运营商 MBN。需要撤销时点击“恢复 IMS 备份”。**语音配置开启不代表运营商注册或稳定通话已验证。**

1. 点击“下载语音文件”。程序只把固定 MaVo commit 的 6 个文件下载到本机，并逐个核对大小和 SHA-256，不会改模块。页面显示下载文件名与进度；连接失败可重试，已校验文件会保留复用。
2. 点击“打开 ADB 和声音”。程序重新读取型号、固件、IMEI 和七位 `usbcfg`，保存本地备份，保留 VID/PID 与已有 DIAG、NMEA、AT、Modem、ECM 功能，只把 ADB、UAC 两位设为 1。这个持久写入会再次确认并重启模块。
3. 如果页面显示“需要驱动”，从 [Zadig 官网](https://zadig.akeo.ie/) 打开工具，只给 `QDC507 ADB MI_06` 子接口绑定 WinUSB。不要替换复合设备本体、ECM 网卡、AT、NMEA、Modem 或音频接口。
4. 选择 Windows 麦克风和扬声器；使用耳机时选对应耳机，先调低系统音量。可点“准备通话声音”提前检查，也可以直接拨号或接听：程序先准备匹配临时驱动，接通后自动建立声音桥，不再每次要求另点“启动声音”。如果自动连接失败，页面显示错误，原“启动声音”按钮可手动重试。

“恢复最近 USB 备份”只对同一 IMEI 和 VID/PID 开放，会把七位 USB 配置恢复到写入前的精确值并重启模块。QADBKEY 授权本身可能是持久的，恢复 USB 位不能撤销它。

这个流程只对精确匹配的固件开放，不会套到未知模块。内核模块只临时加载，不写 boot、MTD、DIAG 或 EDL；模块重启后会清除。声音链路仍取决于运营商语音/VoLTE、模块 DSP 固件、Windows 音频设备和麦克风权限，首次请用短通话验证。局域网手机和平板能控制电话，但声音必须在插着模块的 Windows 电脑上启动。

普通实体 SIM 通常没有可管理的 EID。没有发现 eSIM 空间不影响网络、短信和电话入口；若插的是 eSIM 卡但入口未知，软件如实显示暂不支持，不猜测或切换私有空间。

**想试 Windows 原生声音？** 在桌面版“电话”页勾选“Windows 原生声音（实验）”，下次在本机接通电话时生效。安装版和免安装版都内置 Go/WASAPI 引擎，不需要另装 Go 或 Node.js。默认仍使用原有声音方式。原生程序正常退出并确认启动失败时可回退，通话中断不会自动重拨。建议先用耳机；原生模式没有浏览器的回声消除。如果不适合你的设备，通话结束后取消勾选即可。手机和平板上的网页没有此开关。

**能上网，为什么电话显示“语音待确认”？** LTE 数据和语音服务不是一回事。先在“电话 → 通话设置”里刷新状态。若显示 IMS 已启用，但 VoLTE 未就绪或 IMS 连接未激活，不要反复开启 IMS 或下载语音文件。请核实套餐是否支持当前位置的语音和漫游通话。没有读到连接状态不等于未激活。

开启“自动接入声音”后，Windows 本机拨打或接听前会检查临时语音环境，接通时再核对一次。模块重启或校准失效后会按需重新准备，不会自动改写 IMS、USB 模式或重启模块。若准备期间检测到换卡或切换串口，请确认设备后重新操作。

**接通几秒就断，怎么查看？** 看电话页的“上次通话”：

- “接通约几秒”按助手观察到的通话状态估算，不是运营商计费时长。“未观察到接通”也可能是通话短于两次状态查询的间隔。
- “麦克风”是本机采集的信号，“模块传入”是模块送到电脑的信号。检测到声音不表示对方一定听到了。没有采样时显示不可用，不判为静音。摘要不录音，换卡后清空。
- “模块原因码”来自结束后只读查询的 `AT+CEER`。模块没有明确原因时，不能判断是哪一方挂断。手机或平板远程操作不会把 Windows 上的通话声音传到手机。
- 展开“通话时间线”，按相对时间查看模块状态、本机声音建立和声音变化。只有声音故障之后发起的新查询仍确认通话中，才提示声音先出问题。短暂静音不等于断线。

## 原始模块与风险

`2CA3:4006` 不是所有 DJI 模块必然相同的出厂身份。初始化功能先读取设备自己的 `ATI`、固件、`usbnet` 和 `usbcfg`，不会把网上固定参数盲写到未知设备。已经能够正常联网的模块不要执行初始化或恢复写入。

## 当前边界

- 当前以一台 Windows 电脑管理一个活动模块为主，多模块并发调度仍在计划中。
- VoHive 的代理池、Linux 网络命名空间和 VoWiFi/IMS 实验依赖 Linux 驱动及网络栈，当前 Windows 版不提供虚假按钮。
- 短信、USSD 和漫游数据最终取决于固件、运营商及套餐权限。
- 电话控制需要 SIM/套餐支持语音或 VoLTE；能拨号不等于一定有声音。QDC507 声音向导只在用户确认后修改 ADB/UAC，并按需临时加载固定哈希运行时；未知固件不会开放。该声音路线仍属实验功能。
- iPhone/iPad 直插独立管理尚未实现；现有实验性远程客户端依赖 Windows，通话声音也仍在 Windows 端处理。直接 USB 管理的可行性和设备支持范围需分别验证。
- 本项目独立实现，没有复制 DJOneHub、VoHive 或 NetXD 的代码。

## 相关路线与致谢

本项目是 Windows 原生桌面方案，不需要 WSL、Hyper-V 或 Linux 虚拟机。需要 VoHive 时，可参考：

- [wlzh/dji-4g-vohive-mac](https://github.com/wlzh/dji-4g-vohive-mac)：macOS + UTM + Linux USB 直通路线。
- [LeiyuG/dji-vohive-hyperv](https://github.com/LeiyuG/dji-vohive-hyperv)：Windows + Hyper-V + usbipd-win 路线。
- [estkme-group/lpac](https://github.com/estkme-group/lpac)：本项目 eUICC Profile 读取与管理所使用的开源 LPA。
- [cr-zhichen/DJOneHubNative](https://github.com/cr-zhichen/DJOneHubNative)：QDC507 模块研究与公开行为参考。
- [moluncn/mavo](https://github.com/moluncn/mavo)：按固定 commit 下载并校验的可选 QDC507 语音运行时来源。
- [Zadig](https://zadig.akeo.ie/) / [libwdi](https://github.com/pbatard/libwdi)：Windows ADB 子接口的 WinUSB 工具。

本项目独立实现，没有复制上述项目或 VoHive 的代码；文档吸收了它们在模式选择、重新枚举和逐层排错方面的公开经验。

## 从源码运行和构建

只有从源码构建的开发者需要安装 [Node.js LTS](https://nodejs.org/) 和 [Go 1.26 或更高版本](https://go.dev/dl/)。Windows x64 构建会先测试、编译原生语音助手，不依赖 C 编译器。

```powershell
npm install
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows\install-lpac.ps1
npm run build:helpers
npm test
npm run desktop
npm run build
```

推送 `v*` 标签后，GitHub Actions 会自动构建 Windows 安装版、免安装版和 SHA256 校验文件。iOS 工作流仅构建实验性远程客户端，构建成功不表示支持模块直插。开发者测试见 [iOS 状态与实验性远程客户端](docs/iOS安装说明.md)。

开发者另见 [Tauri 实验版说明](lab/tauri/README.md)。

## DJI 4G Assistant for Windows (x64)

Download the **Setup** installer or **Portable** executable from [Releases](https://github.com/Northfish0311/DJI-4G-Assistant/releases). Plug the USB modem into your Windows PC. A phone or tablet is optional.

Windows x64 releases bundle the optional Go/WASAPI audio engine. Enable **Windows native audio (experimental)** in Calls on the desktop. The browser path remains the default. The call timeline shows observed events, not proof of network failure or delivery of audio to the remote phone.

DJI 4G Assistant is the single maintained all-in-one Windows desktop app for compatible DJI Cellular Dongle, Baiwang/QDC507, and Quectel USB LTE devices. Download an installer or portable EXE from [Releases](https://github.com/Northfish0311/DJI-4G-Assistant/releases), plug in the device, and open the app. It detects the AT port and reads the basic device state automatically; **Auto Scan** is only needed when you want to run the checks again.

It includes diagnostics, Windows network and driver status, guarded official ECM driver repair, a dynamic multi-EID eSIM library, UCS2/PDU SMS with storage warnings and per-message deletion, call control, and an experimental guided QDC507GLEFM21 audio path. The audio setup pins and verifies an on-demand MaVo runtime, preserves existing USB functions, backs up and reads back `usbcfg`, and requires confirmation before enabling ADB/UAC. Android and iOS users can open the Windows console in a browser on the same trusted LAN. Android 7.0 or later can also use the [0.2.1 test APK](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/android-remote-v0.2.1/DJI-4G-Remote-Android-0.2.1-test.apk) for QR pairing. The [iOS 1.0.3 prerelease](https://github.com/Northfish0311/DJI-4G-Assistant/releases/tag/ios-remote-v1.0.3) includes an unsigned IPA that requires signing before installation. Neither companion manages a modem plugged directly into the phone or tablet. Windows hosts the modem and handles USB call audio. Provider data allowance still requires a provider API.

## License

MIT. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
