// i18n strings for the console UI. Loaded before the app shards (core.js ... init.js).
// Keep every key in sync with the `t()` helper and the data-i18n attributes in index.html.
const copy = {
  en: {
    callStatePending: "Confirming call status. Existing audio is preserved; you can still hang up.",
    trafficWaiting: "Measuring speed...", trafficCountersUnavailable: "This adapter is not reporting usable traffic counters.", trafficActive: "Live USB adapter statistics", trafficScope: "USB adapter traffic only, including local traffic. Not your plan balance.",
    conversations: "Conversations", newMessage: "New message", searchMessages: "Search number or message", noMatchingThreads: "No matching conversations", conversationMessage: "1 message", conversationMessages: "{count} messages", newMessageHint: "Enter a recipient and write your first message below.", discardSmsDraft: "Discard the current draft and change conversation?",
    commonTasks: "Everyday tasks", moreProfile: "More options & card details", moreTools: "More", deviceDetails: "Device details", backToConversations: "Back to conversations", networkDetails: "Connection details",
    cardConnecting: "Reading module and SIM...", cardNotConnected: "Waiting for the module",
    usbWithoutAt: "USB modem detected, but no AT port responded. Check the serial driver or close other modem tools.",
    cardChanged: "SIM changed. Reading the new card...", cardRemoved: "SIM or module disconnected. Previous card data cleared.",
    actionDone: "{action} completed.", actionFailed: "{action} failed. Check the connection or open the log.",
    estkSpace: "ESTK space {index}",
    profilesReadFailed: "Profiles not read",
    inventoryReadStatus: "Profile lists read: {loaded}/{count} EID spaces.",
    estkReadStatus: "ESTK SE0 / SE1 entries responding: {count}/2.",
    advanced: "Advanced", console: "Console",
    carrier: "Carrier", radio: "Radio", online: "Online", registered: "Registered", noNetwork: "No network data", registrationHome: "Home network", registrationRoaming: "Roaming", registrationSearching: "Searching", registrationDenied: "Registration denied", registrationUnknown: "Not registered",
    title: "DJI 4G Assistant for Windows", hostLocal: "Manage the module connected to this Windows PC.",
    idle: "Idle", running: "Running", checking: "Checking", starting: "Starting", at: "AT",
    autoScan: "Auto Scan", automatic: "Auto", switchToChinese: "中文", switchToEnglish: "English",
    pairIos: "Connect Phone / Tablet", iosCompanion: "Mobile Companion", pairingTitle: "Connect Phone or Tablet", pairingScanTitle: "Scan once in the DJI 4G Assistant app", pairingDescription: "The Android and iOS apps discover this Windows computer automatically. The QR code securely adds the address and control token.", sameNetwork: "Trusted local network", windowsHost: "Windows host", pairingLoading: "Preparing a secure pairing code...", pairingReady: "Ready to scan.", pairingFailed: "Pairing is unavailable: {error}", pairingQrAlt: "DJI 4G Assistant pairing QR code", copyPairingLink: "Copy pairing link", pairingCopied: "Pairing link copied.", done: "Done", close: "Close", pairingSecurity: "Anyone with this code can control the connected module. Only scan it on a trusted network and never publish it online.",
    overview: "Overview", networkCenter: "Network", esim: "eSIM", sms: "SMS", atLab: "AT Lab", system: "System",
    calls: "Calls", dialAndAnswer: "Dial & Answer", callPageSubtitle: "Enter a number and tap Call", monitorCalls: "Monitor Calls", stopCallMonitor: "Stop Monitor", checkCallCapabilities: "Check Audio", callNumberPlaceholder: "Enter phone number", callReadyFeedback: "Enter a number to call.", advancedDetails: "Advanced details", callSending: "Sending to the module...", dialAccepted: "Dial command accepted. Waiting for the network.", answerAccepted: "Call answered.", hangupAccepted: "Call ended.", dtmfAccepted: "Key sent.", callRejected: "The module rejected the call. This SIM or network may not support voice.", callRequestFailed: "The call request failed.",
    callIdle: "Ready", noActiveCall: "No active voice call", waitingForCall: "Waiting for a call", answerCall: "Answer", hangupCall: "Hang Up", dtmfPlaceholder: "DTMF 0-9 * #", sendDtmf: "Send DTMF",
    audioBridge: "Audio bridge", rawPcm: "Raw PCM", windowsAudio: "Windows audio", audioNotConnected: "Not connected", startAudio: "Start Audio", stopAudio: "Stop Audio", audioBridgeActive: "Connected", audioBridgeUnavailable: "USB call audio is unavailable.", audioPermissionFailed: "Windows audio access failed.", audioNeedsCall: "Start or answer a call first.", audioEndpointMissing: "The module audio input/output was not found.", notChecked: "Not checked", dialer: "Dialer", dialCall: "Call",
    callCapabilities: "Call Capability", atCallControl: "AT call control", available: "Available", callerId: "Caller ID", voiceAudioBridge: "Voice audio bridge", experimental: "Experimental", audioBridgeReady: "Ready", pcmInterfaceOnly: "PCM interface only", enableCallerId: "Enable Caller ID",
    recentCalls: "Recent Calls", thisSession: "This session", noCallHistory: "No call activity yet.", callActive: "Connected", callHeld: "On hold", callDialing: "Dialing", callAlerting: "Ringing", callIncoming: "Incoming call", callWaiting: "Call waiting", callDisconnected: "Ended",
    incomingCall: "Incoming", outgoingCall: "Outgoing", callId: "Call {id}", numberUnavailable: "Number unavailable", callerIdOn: "Enabled", callerIdOff: "Disabled", supported: "Supported", unsupported: "Unavailable", audioDeviceFound: "Audio device found", noStandardAudio: "No USB audio device",
    rawPcmReady: "QPCMV available", callControlsLocked: "Call controls are locked on this local server.", invalidCallNumber: "Enter a phone number using digits and an optional leading +.", invalidDtmf: "Enter DTMF digits using 0-9, * or #.",
    confirmDial: "Call {number} now?",
    moduleVoiceRuntime: "QDC507 runtime", qpcmvBlocked: "AT route blocked by firmware", voiceSetupTitle: "Call Audio Setup", voiceSetupSubtitle: "One-time module setup, then audio starts after a call connects.", voiceStepRuntime: "Verified runtime", voiceStepRuntimeHint: "Download the pinned QDC507 runtime and verify every SHA-256.", voiceStepUsb: "Module audio interfaces", voiceStepUsbHint: "Preserve VID/PID and existing functions; enable only ADB and UAC with a local backup.", voiceStepPrepare: "Temporary voice route", voiceStepPrepareHint: "Optionally prepare now; Start Audio also does this automatically. A module restart clears it.", statusPending: "Not checked", downloadVoiceRuntime: "Download runtime", enableVoiceUsb: "Enable ADB + audio", prepareVoiceRuntime: "Prepare calls", restoreVoiceUsb: "Restore latest USB backup", refreshVoiceSetup: "Refresh status", runtimeMissing: "Not downloaded", runtimeDownloaded: "Verified", usbSetupNeeded: "Not enabled", usbDriverNeeded: "Driver needed", usbReady: "Ready", runtimePrepared: "Prepared", runtimeNotPrepared: "Not prepared", adbDriverNeeded: "ADB driver needed", openZadig: "Open official Zadig page", zadigNote: "Use Zadig only on the QDC507 ADB MI_06 child interface. Never replace the composite parent, ECM, AT, NMEA, modem or audio interfaces.", voiceSetupWaiting: "Run a status check to begin.", voiceSetupReady: "Call audio is ready on this Windows computer.", voiceSetupLocalOnly: "Call audio runs on this Windows computer. Phones and tablets on the LAN can control calls but cannot carry the Windows USB audio.", voiceSetupUnsupported: "This automatic audio setup only supports the verified QDC507GLEFM21 firmware.", confirmVoiceDownload: "Download the pinned MaVo QDC507 runtime and verify its SHA-256 files?", confirmVoiceUsb: "This permanently authorizes module ADB, preserves VID/PID and existing USB functions, enables only ADB/UAC, saves a local backup and restarts the module. Restoring USB flags cannot revoke QADBKEY authorization. Continue?", confirmVoicePrepare: "Load the verified temporary voice drivers into module memory? A module restart clears them.", confirmVoiceRestore: "Restore the latest local USB backup for this exact module IMEI and VID/PID? The module will restart; persistent QADBKEY authorization may remain.", voiceActionFailed: "Voice setup failed.", voiceActionDone: "Voice setup step completed.", audioRouteFailed: "The module voice route could not start.",
 confirmAnswer: "Answer this call?", confirmHangup: "End this call?", confirmDtmf: "Send these DTMF digits?", confirmCallerId: "Enable caller ID reporting on the module?", callsMonitoring: "Monitoring", callsPaused: "Paused", callStatus: "Call status", observedAt: "Observed {time}",
    currentDevice: "Current Device", waitingScan: "Waiting for scan", insertScan: "Insert the dongle, then run Auto Scan.",
    csq: "CSQ", usb: "USB", atPort: "AT Port", network: "Network", sim: "SIM", unknown: "Unknown",
    esimLibrary: "eSIM Library", eidsNotLoaded: "EIDs not loaded", eidsSummary: "{count} EID space(s) found", detectedSpaces: "Detected spaces", chooseEid: "Choose an EID to manage", automaticDiscovery: "Automatic discovery", probeSummary: "{count} EID(s) · {checked} AID(s) checked", refreshAllEids: "Refresh all EIDs", selectedEid: "Selected EID", noEidSelected: "No EID selected", notSelected: "Not selected", manageEid: "Manage", selected: "Selected", activeProfiles: "Active profiles", selectEidFirst: "Select an EID first.", defaultEidLabel: "eUICC space {index}", eidSpaceLabel: "Local label", renameEid: "Rename", eidLabelPrompt: "Enter a local label for this EID, or leave blank to clear it.", eidLabelSaved: "EID label saved.", privateAid: "Private ISD-R AID", privateAidDescription: "Only use an AID supplied by the card maker when a private eUICC space is not enumerable. It is validated read-only before being remembered.", privateAidPlaceholder: "32-character hexadecimal AID", addAndVerify: "Add & Verify", privateAidHint: "This does not switch profiles or change USB settings.", invalidAid: "Enter a valid hexadecimal ISD-R AID.", confirmAddAid: "Validate this private AID with a read-only EID query?", aidAdded: "Private AID verified and remembered.", targetEid: "Target: {label}",
    euiccInfo: "eUICC Info", eid: "EID", installedProfiles: "Stored profiles", availableMemory: "Free memory", pendingProfiles: "Pending downloads", profileSource: "Profile Sources", profileSourceNote: "Enabled and disabled profiles stored on this EID are listed. Provider app orders are not card profiles.", checkPendingProfiles: "Check Pending", discoveryNotChecked: "GSMA SM-DS has not been checked.", noPendingProfiles: "No pending profiles found on GSMA SM-DS.", pendingProfileSummary: "{count} pending source(s) found", chipInfoUnavailable: "eUICC info unavailable.",
    profilesNotLoaded: "Profiles not loaded", profilesSummary: "{count} profiles · {active} active", switchProfile: "Switch to this plan", currentProfile: "In use", inactiveProfile: "Not active", trafficBalance: "Plan balance", trafficUnavailable: "Provider API required", profileClassLabel: "Profile type", iccidLabel: "ICCID", quickActions: "Quick Actions", deviceCheck: "Device Check", findAt: "Find AT", moduleStatus: "Module Status", esimProfiles: "eSIM Profiles",
    refresh: "Refresh", runScanRefresh: "Run Auto Scan or Refresh.", profileControls: "Profile Controls",
    profileControlDescription: "Enable and disable are real eSIM operations. They are blocked until the local server is started with profile write actions enabled.",
    profileWritesLocked: "Read-only mode: profile writes are locked.", profileWritesEnabled: "Profile writes are enabled on this local server. Confirm each action before it runs.",
    profileDownload: "Download New Profile", download: "Download", activationCodePlaceholder: "LPA:1$sm-dp-plus.example$matching-id",
    profileDownloadDescription: "Paste the complete LPA activation code supplied with a plan you own. This adds a profile; it does not delete existing profiles.", profileDownloadLocked: "Profile download is locked on this local server.", profileDownloadEnabled: "Profile download is enabled. The activation code is not saved or logged.", confirmDownload: "Download this new eSIM profile to the card? Existing profiles will not be deleted.", invalidActivationCode: "Enter the complete LPA:1 activation code from your eSIM provider.",
    profileNickname: "Profile name", save: "Save", confirmNickname: "Save this profile name to the eSIM?", nicknameLocked: "Profile name changes are locked on this local server.", nicknameEnabled: "Profile names can be changed on this local server.", invalidNickname: "Enter a profile name of up to 64 characters.",
    profileNotifications: "Profile Notifications", noNotifications: "No notification data loaded.", noPendingNotifications: "No pending eSIM notifications.", processNotifications: "Process Pending Notifications", profileNotificationsLocked: "Notification processing is locked on this local server.", profileNotificationsEnabled: "Pending notifications can be sent and cleared on this local server.", confirmNotifications: "Send and clear all pending profile notifications?", notificationsParseError: "Notification data could not be parsed: {error}",
    rescueScan: "Rescue Diagnose", rescueDescription: "If another tool changed the module and Windows no longer recognizes it, run Rescue Diagnose first. It only reads USB, ports, drivers, AT and network state.",
    stockSetup: "Original Module Setup", stockSetupDescription: "For a new 2CA3:4006 DJI/Baiwang module: inspect first, then convert only after confirmation.", stockProbe: "Inspect Original USB", stockConvert: "Convert to Quectel", stockUsbnet: "Finish USB Ethernet", stockSetupLocked: "Original-module setup is available here. Each change needs a separate confirmation.", stockSetupEnabled: "Original-module setup is enabled. Each change needs a separate confirmation.", confirmStockConvert: "This changes a stock module from 2CA3:4006 to 2C7C:0125. Type CONVERT to continue.", confirmStockUsbnet: "This sets usbnet=1 and restarts the converted module. Type USBNET to continue.",
    smsInbox: "SMS Inbox",
    smsStorageUsage: "Module storage {used}/{total}", smsStorageFull: "SMS storage is full ({used}/{total}). New messages may be dropped. Delete an old message you no longer need.", smsStorageNearFull: "SMS storage is nearly full ({used}/{total}).", deleteSms: "Delete", confirmDeleteSms: "Delete message {index} from module storage? This cannot be undone.", smsDeleted: "Message deleted. Inbox capacity has been refreshed.", smsDeleteLocked: "SMS deletion is locked on this local server.", purgeSms: "Clear old SMS", purgeKeepPrompt: "How many of the newest messages should stay in the module? (1-50)", purgeKeepInvalid: "Enter a whole number between 1 and 50.", confirmPurgeSms: "Delete every message except the newest {keep} from module storage? This cannot be undone.", smsPurged: "Removed {purged} message(s); {kept} kept.", smsPurgeNothing: "Nothing to clear: the module holds {kept} message(s).",
 readSms: "Read SMS", noSms: "No SMS loaded.", smsUnread: "Unread", smsRead: "Read", smsSent: "Sent", smsUnsent: "Unsent", smsFrom: "From", smsMessageNumber: "Message {value}", sendSms: "Send SMS", recipient: "Recipient", message: "Message", smsSendLocked: "SMS sending is locked on this local server.", smsSendEnabled: "SMS sending is enabled. Carrier charges may apply.", confirmSms: "Send this SMS now?", invalidSms: "Enter a phone number or service number and a message.", startPolling: "Auto Refresh", stopPolling: "Stop Refresh", safeAtConsole: "Safe AT Console", baseline: "Baseline", send: "Send",
    signal: "Signal", readonlyAtHint: "Read-only AT commands are allowed. Configuration writes remain blocked by default.",
    howWorks: "How It Works", githubPage: "GitHub page:", githubPageDetail: "project documentation and the UI source.", localConsole: "Local console:", localConsoleDetail: "each computer runs its own server. Use it on Windows itself or from a phone, tablet, or another computer on the same LAN.", hardwareScope: "Hardware scope:", hardwareScopeDetail: "this console only controls the DJI / Quectel module plugged into this computer.",
    connection: "Connection", consoleToken: "Console Token", ports: "Ports", device: "Device", module: "Module", windowsNetwork: "Windows Network", liveLog: "Live Log", clear: "Clear",
    ipadUrl: "Web console URL: {url}", moduleIp: "Module IP {ip}", adapterDisconnected: "Adapter present, Windows disconnected", adapterPresent: "Adapter present",
    quectelDetected: "Quectel detected", revision: "Revision {value}", active: "Active", enable: "Enable", disable: "Disable",
    unnamed: "Unnamed", noProfileData: "No profile data. Check that lpac.exe is available.", noProfiles: "No eSIM profiles found.",
    profileParseError: "Profile data could not be parsed: {error}", smsEmpty: "SMS read succeeded. The modem storage is currently empty.", noSmsData: "SMS could not be read. Check the AT port and live log.",
    tokenRequired: "Console token required.", timedOut: "Timed out. The module or Windows serial driver did not answer.",
    scanTimedOut: "Timed out; continuing with the next check.", atTimedOut: "AT request timed out.",
    scanProgress: "Scan {current}/{total}", locked: "Profile writes are locked on the server.", confirmProfile: "{action} this eSIM profile? The module may briefly lose network service.",
    networkDescription: "Live Windows adapter status and session traffic.", networkTraffic: "Live Traffic", adapterStatus: "Adapter", downloadSpeed: "Download speed", uploadSpeed: "Upload speed", sessionDownload: "Session download", sessionUpload: "Session upload", gateway: "Gateway", noAdapter: "No compatible USB LTE adapter found.",
    driver: "Driver", ecmDriver: "Windows ECM Driver", driverChecking: "Checking", driverNoData: "Run a network refresh to inspect the driver.", driverReady: "Ready", driverOutdated: "Needs repair", driverMissing: "Not detected", driverUnsupportedDetail: "No verified 2C7C:0125 ECM interface is connected.", driverReadyDetail: "Signed Quectel ECM driver {version} · {ip}", driverOutdatedDetail: "Windows is using {name} {version}; install the verified ECM driver.", repairDriver: "Install or repair official driver", driverRepairHint: "For the verified 2C7C:0125 ECM interface only. Windows will request administrator approval.", driverRepairLocked: "Driver repair is available in the Windows desktop app.", confirmDriverRepair: "Download and install the verified Quectel ECM driver? Type ECMDRIVER to continue.", driverRepairSuccess: "The ECM driver is ready and Windows has refreshed the adapter.", driverRepairFailed: "The ECM driver repair did not complete.",
    usbMode: "USB Mode", usbModeDescription: "Mode 0 keeps management interfaces available; mode 1 exposes the verified USB Ethernet mode. The module restarts after a change.", managementMode: "Management mode", ethernetMode: "USB Ethernet mode", usbModeRisk: "Only use this on the verified 2C7C:0125 module. Switching causes a temporary disconnect.", confirmUsbMode: "Switch to usbnet={mode}? Type {confirm} to continue.", usbModeLocked: "USB mode switching is locked.",
    ussd: "USSD", ussdDescription: "Query a carrier balance or service menu when the SIM and network support USSD.", query: "Query", ussdEnabled: "USSD requests may be billed or unsupported while roaming.", ussdLocked: "USSD is locked.", invalidUssd: "Enter a code such as *100#.", confirmUssd: "Send this USSD request now?",
    deleteProfile: "Delete", deleteIrreversible: "Deleting an eSIM profile cannot be undone.", confirmDeleteProfile: "Delete this profile permanently? Type DELETE to continue.", otpCode: "Verification code", copyCode: "Copy code", copied: "Copied",
  },
  zh: {
    callStatePending: "正在确认通话状态，暂时保留声音连接；仍可点击挂断。",
    trafficWaiting: "正在采样速度…", trafficCountersUnavailable: "此网卡暂未返回有效流量计数。", trafficActive: "正在统计 USB 网卡流量", trafficScope: "仅统计电脑经过此 USB 网卡的流量，含局域网通信；不代表套餐剩余流量。",
    conversations: "会话", newMessage: "新建短信", searchMessages: "搜索号码或短信内容", noMatchingThreads: "没有匹配的会话", conversationMessage: "1 条短信", conversationMessages: "{count} 条短信", newMessageHint: "在下方填写收件人，开始新的对话。", discardSmsDraft: "切换会话会放弃当前草稿，是否继续？",
    commonTasks: "常用操作", moreProfile: "更多操作与卡号", moreTools: "更多", deviceDetails: "设备详情",
    cardConnecting: "正在识别模块和卡片…", cardNotConnected: "等待连接模块",
    usbWithoutAt: "已检测到 USB 模块，但 AT 串口未响应。请检查串口驱动，或关闭其他占用模块的软件。",
    cardChanged: "卡片已变化，正在读取新卡…", cardRemoved: "卡片或模块已断开，已清除上一张卡的数据。",
    actionDone: "{action}完成。", actionFailed: "{action}未完成，请检查连接或展开日志。",
    estkSpace: "ESTK 空间 {index}",
    profilesReadFailed: "套餐未读取",
    inventoryReadStatus: "已读取套餐列表：{loaded}/{count} 个 EID 空间。",
    estkReadStatus: "ESTK SE0 / SE1 专用入口已响应：{count}/2。",
    advanced: "\u9ad8\u7ea7\u8bbe\u7f6e", console: "\u63a7\u5236\u53f0",
    carrier: "运营商", radio: "无线制式", online: "已联网", registered: "已注册", noNetwork: "暂无网络数据", registrationHome: "本地注册", registrationRoaming: "漫游注册", registrationSearching: "正在搜索", registrationDenied: "注册被拒绝", registrationUnknown: "未注册",
    title: "大疆 4G 助手 · Windows 版", hostLocal: "管理连接在这台 Windows 电脑上的模块。",
    idle: "空闲", running: "运行中", checking: "检查中", starting: "开始扫描", at: "AT 指令",
    autoScan: "自动扫描", automatic: "自动", switchToChinese: "中文", switchToEnglish: "English",
    pairIos: "连接手机 / 平板", iosCompanion: "移动端客户端", pairingTitle: "连接手机或平板", pairingScanTitle: "在 DJI 4G Assistant App 中扫码一次", pairingDescription: "Android 和 iOS App 都会自动发现这台 Windows 电脑，二维码会安全添加管理地址和控制密码。", sameNetwork: "可信局域网", windowsHost: "Windows 主机", pairingLoading: "正在生成安全配对码...", pairingReady: "配对码已就绪，请用 App 扫描。", pairingFailed: "暂时无法配对：{error}", pairingQrAlt: "DJI 4G Assistant 配对二维码", copyPairingLink: "复制配对链接", pairingCopied: "配对链接已复制。", done: "完成", close: "关闭", pairingSecurity: "拿到此配对码的人可以控制已连接的模块。只在可信网络中扫码，绝对不要把二维码或链接公开到网上。",
    overview: "概览", networkCenter: "网络", esim: "eSIM", sms: "短信", atLab: "AT 工具", system: "系统",
    calls: "电话", dialAndAnswer: "接打电话", callPageSubtitle: "输入号码，点拨打即可", monitorCalls: "监听来电", stopCallMonitor: "停止监听", checkCallCapabilities: "检查音频", callNumberPlaceholder: "请输入电话号码", callReadyFeedback: "输入号码后点“拨打”。", advancedDetails: "高级信息", callSending: "正在发送给模块...", dialAccepted: "模块已接受拨号，正在等待网络响应。", answerAccepted: "已接听。", hangupAccepted: "通话已结束。", dtmfAccepted: "按键已发送。", callRejected: "模块拒绝拨号，当前 SIM 或网络可能不支持语音。", callRequestFailed: "拨号请求失败。",
    callIdle: "可以拨号", noActiveCall: "当前没有语音通话", waitingForCall: "等待来电或输入号码", answerCall: "接听", hangupCall: "挂断", dtmfPlaceholder: "DTMF 0-9 * #", sendDtmf: "发送按键",
    audioBridge: "音频桥接", rawPcm: "原始 PCM", windowsAudio: "Windows 声音", audioNotConnected: "未连接", startAudio: "启动声音", stopAudio: "停止声音", audioBridgeActive: "已连接", audioBridgeUnavailable: "当前没有可用的 USB 通话音频。", audioPermissionFailed: "Windows 音频访问失败。", audioNeedsCall: "请先拨通或接听电话。", audioEndpointMissing: "没有找到模块的音频输入和输出端点。", notChecked: "未检查", dialer: "拨号盘", dialCall: "拨打",
    callCapabilities: "通话能力", atCallControl: "AT 呼叫控制", available: "可用", callerId: "来电号码", voiceAudioBridge: "语音音频桥", experimental: "实验中", audioBridgeReady: "可以连接", pcmInterfaceOnly: "只有 PCM 接口", enableCallerId: "启用来电显示",
    recentCalls: "最近通话", thisSession: "仅本次运行", noCallHistory: "还没有通话记录。", callActive: "通话中", callHeld: "已保持", callDialing: "正在拨号", callAlerting: "对方振铃", callIncoming: "有来电", callWaiting: "来电等待", callDisconnected: "已结束",
    incomingCall: "来电", outgoingCall: "去电", callId: "通话 {id}", numberUnavailable: "号码未知", callerIdOn: "已启用", callerIdOff: "未启用", supported: "支持", unsupported: "不可用", audioDeviceFound: "发现音频设备", noStandardAudio: "没有 USB 声卡",
    rawPcmReady: "QPCMV 可用", callControlsLocked: "本地服务没有开放电话控制。", invalidCallNumber: "请输入数字组成的电话号码，可以在开头使用 +。", invalidDtmf: "按键只能包含 0-9、* 或 #。",
    confirmDial: "现在拨打 {number} 吗？",
    moduleVoiceRuntime: "QDC507 语音运行时", qpcmvBlocked: "固件已裁剪 AT 音频路由", voiceSetupTitle: "通话声音设置", voiceSetupSubtitle: "第一次完成模块准备，以后电话接通后点“启动声音”即可。", voiceStepRuntime: "校验语音文件", voiceStepRuntimeHint: "下载固定版本的 QDC507 运行时，并逐个核对 SHA-256。", voiceStepUsb: "打开模块音频接口", voiceStepUsbHint: "保留 VID/PID 和已有功能，只打开 ADB、UAC，并先保存本地备份。", voiceStepPrepare: "准备临时语音路由", voiceStepPrepareHint: "可提前准备；点“启动声音”时也会自动完成。模块重启后会自动清除。", statusPending: "尚未检查", downloadVoiceRuntime: "下载语音文件", enableVoiceUsb: "打开 ADB 和声音", prepareVoiceRuntime: "准备通话声音", restoreVoiceUsb: "恢复最近 USB 备份", refreshVoiceSetup: "刷新状态", runtimeMissing: "尚未下载", runtimeDownloaded: "校验通过", usbSetupNeeded: "尚未打开", usbDriverNeeded: "需要驱动", usbReady: "已经就绪", runtimePrepared: "准备完成", runtimeNotPrepared: "尚未准备", adbDriverNeeded: "需要安装 ADB 驱动", openZadig: "打开 Zadig 官网", zadigNote: "Zadig 只能选择 QDC507 ADB MI_06 子接口。绝对不要替换复合设备本体、ECM 网卡、AT、NMEA、Modem 或音频接口。", voiceSetupWaiting: "先点“刷新状态”开始检查。", voiceSetupReady: "这台 Windows 电脑已经可以桥接通话声音。", voiceSetupLocalOnly: "声音在连接模块的 Windows 电脑上处理；同一局域网的手机和平板可以控制电话，但不能直接承载 Windows 的 USB 声音。", voiceSetupUnsupported: "自动声音设置只支持已经验证的 QDC507GLEFM21 固件。", confirmVoiceDownload: "下载固定版本的 MaVo QDC507 语音文件，并核对每个文件的 SHA-256 吗？", confirmVoiceUsb: "这会永久授权模块 ADB；程序会保留 VID/PID 和已有 USB 功能，只打开 ADB/UAC，先保存本地备份，再重启模块。恢复 USB 位不能撤销 QADBKEY 持久授权。确定继续吗？", confirmVoicePrepare: "把已校验的语音驱动临时加载到模块内存吗？模块重启后会自动清除。", confirmVoiceRestore: "为当前相同 IMEI 和 VID/PID 的模块恢复最近一份 USB 备份吗？模块会重启，QADBKEY 持久授权可能仍然保留。", voiceActionFailed: "语音设置失败。", voiceActionDone: "这一步已经完成。", audioRouteFailed: "模块通话声音路由启动失败。",
 confirmAnswer: "接听这个电话吗？", confirmHangup: "结束这个电话吗？", confirmDtmf: "发送这些 DTMF 按键吗？", confirmCallerId: "启用模块的来电号码上报吗？", callsMonitoring: "正在监听", callsPaused: "已暂停", callStatus: "通话状态", observedAt: "记录于 {time}",
    currentDevice: "当前设备", waitingScan: "等待扫描", insertScan: "插入模块后点击自动扫描。",
    csq: "信号", usb: "USB", atPort: "AT 端口", network: "网络", sim: "SIM", unknown: "未知",
    esimLibrary: "eSIM 卡库", eidsNotLoaded: "尚未读取 EID", eidsSummary: "自动发现 {count} 个 EID 空间", detectedSpaces: "已发现的存储空间", chooseEid: "选择一个 EID 进行管理", automaticDiscovery: "自动识别", probeSummary: "发现 {count} 个 EID · 已检查 {checked} 个 AID", refreshAllEids: "刷新全部 EID", selectedEid: "当前管理的 EID", noEidSelected: "尚未选择 EID", notSelected: "未选择", manageEid: "管理", selected: "已选择", activeProfiles: "已启用套餐", selectEidFirst: "请先选择一个 EID。", defaultEidLabel: "eUICC 空间 {index}", eidSpaceLabel: "本地分类名称", renameEid: "改名", eidLabelPrompt: "输入这个 EID 的本地分类名称，留空可清除。", eidLabelSaved: "EID 分类名称已保存。", privateAid: "私有 ISD-R AID", privateAidDescription: "只有卡商明确提供私有 AID、且该空间无法自动枚举时才使用。程序会先做只读 EID 验证，再记住它。", privateAidPlaceholder: "32 位十六进制 AID", addAndVerify: "添加并验证", privateAidHint: "此操作不会切换套餐，也不会修改 USB 设置。", invalidAid: "请输入有效的十六进制 ISD-R AID。", confirmAddAid: "现在用只读 EID 查询验证这个私有 AID 吗？", aidAdded: "私有 AID 已验证并记住。", targetEid: "目标：{label}",
    euiccInfo: "eUICC 信息", eid: "EID 卡片编号", installedProfiles: "卡内套餐", availableMemory: "剩余空间", pendingProfiles: "待下载套餐", profileSource: "套餐来源", profileSourceNote: "这里只显示当前 EID 卡内已启用和已停用的套餐；套餐商 App 中的订单不会自动变成卡内套餐。", checkPendingProfiles: "检查待下载", discoveryNotChecked: "尚未检查 GSMA SM-DS。", noPendingProfiles: "GSMA SM-DS 没有发现待下载套餐。", pendingProfileSummary: "发现 {count} 个待下载来源", chipInfoUnavailable: "无法读取 eUICC 信息。",
    profilesNotLoaded: "尚未读取套餐", profilesSummary: "共 {count} 个套餐 · {active} 个启用", switchProfile: "切换到此套餐", currentProfile: "正在使用", inactiveProfile: "未启用", trafficBalance: "套餐余量", trafficUnavailable: "eUICC 不提供，需套餐商接口", profileClassLabel: "Profile 类型", iccidLabel: "ICCID", quickActions: "快捷操作", deviceCheck: "检查设备", findAt: "查找 AT 口", moduleStatus: "模块状态", esimProfiles: "eSIM 套餐",
    refresh: "刷新", runScanRefresh: "请先自动扫描或刷新。", profileControls: "套餐操作",
    profileControlDescription: "启用和停用会真实写入 eSIM 卡，每次操作前都会再次确认。",
    profileWritesLocked: "只读模式：套餐写入已锁定。", profileWritesEnabled: "本地服务已允许套餐写入，每次执行前仍需确认。",
    profileDownload: "下载新套餐", download: "下载", activationCodePlaceholder: "粘贴完整的 LPA:1$... 激活码",
    profileDownloadDescription: "粘贴你自己购买套餐提供的完整 LPA 激活码。此操作只新增 Profile，不会删除已有套餐。", profileDownloadLocked: "本地服务未开放套餐下载。", profileDownloadEnabled: "已开放套餐下载，激活码不会保存或写入日志。", confirmDownload: "确定把这个新 eSIM 套餐下载到卡里吗？已有套餐不会被删除。", invalidActivationCode: "请输入套餐商提供的完整 LPA:1$... 激活码。",
    profileNickname: "套餐名称", save: "保存", confirmNickname: "确定把这个名称写入 eSIM 吗？", nicknameLocked: "套餐名称修改已锁定。", nicknameEnabled: "本地服务已允许修改套餐名称。", invalidNickname: "请输入不超过 64 个字符的套餐名称。",
    profileNotifications: "套餐通知", noNotifications: "尚未读取通知。", noPendingNotifications: "没有待处理的 eSIM 通知。", processNotifications: "处理待发送通知", profileNotificationsLocked: "通知处理已锁定。", profileNotificationsEnabled: "本地服务可发送并清理待处理通知。", confirmNotifications: "确定发送并清理全部待处理通知吗？", notificationsParseError: "通知数据解析失败：{error}",
    rescueScan: "异常设备救援", rescueDescription: "如果模块被其他工具改动后无法识别，请先运行异常设备救援。它只读取 USB、端口、驱动、AT 和网络状态，不会写入模块。",
    stockSetup: "原始模块设置", stockSetupDescription: "适用于原始 2CA3:4006 DJI/Baiwang 模块：先检查，确认后再转换。", stockProbe: "检查原始 USB", stockConvert: "转换为 Quectel", stockUsbnet: "完成 USB 网卡设置", stockSetupLocked: "原始模块设置可在这里进行，每一次改动都需要单独确认。", stockSetupEnabled: "已开放原始模块设置，每一次改动都需要单独确认。", confirmStockConvert: "这会把原始模块从 2CA3:4006 改为 2C7C:0125。输入 CONVERT 继续。", confirmStockUsbnet: "这会设置 usbnet=1 并重启模块。输入 USBNET 继续。",
    smsInbox: "短信收件箱",
    smsStorageUsage: "模块短信容量 {used}/{total}", smsStorageFull: "模块短信仓库已满（{used}/{total}），新短信可能无法写入。请确认后删除一条不再需要的旧短信。", smsStorageNearFull: "模块短信仓库快满了（{used}/{total}）。", deleteSms: "删除", confirmDeleteSms: "确定从模块中删除第 {index} 条短信吗？删除后无法恢复。", smsDeleted: "短信已删除，收件箱容量已经刷新。", smsDeleteLocked: "本地服务没有开放短信删除。", purgeSms: "清理旧短信", purgeKeepPrompt: "保留最新的几条短信？（1-50）", purgeKeepInvalid: "请输入 1 到 50 之间的整数。", confirmPurgeSms: "确定删除除最新 {keep} 条以外的全部短信吗？删除后无法恢复。", smsPurged: "已清理 {purged} 条，保留 {kept} 条。", smsPurgeNothing: "无需清理：模块里共有 {kept} 条短信。",
 readSms: "读取短信", noSms: "尚未读取短信。", smsUnread: "未读", smsRead: "已读", smsSent: "已发送", smsUnsent: "未发送", smsFrom: "来自", smsMessageNumber: "短信 {value}", sendSms: "发送短信", recipient: "收件号码", message: "短信内容", smsSendLocked: "短信发送已锁定。", smsSendEnabled: "已开放短信发送，运营商可能收费。", confirmSms: "确定现在发送这条短信吗？", invalidSms: "请输入手机号或运营商服务号码，并填写短信内容。", startPolling: "自动刷新", stopPolling: "停止刷新", safeAtConsole: "安全 AT 工具", baseline: "读取基线", send: "发送",
    signal: "信号", readonlyAtHint: "只允许执行只读 AT 指令，配置写入默认保持关闭。",
    howWorks: "工作方式", githubPage: "GitHub 页面：", githubPageDetail: "查看项目说明、使用教程和界面源码。", localConsole: "本地控制台：", localConsoleDetail: "每台电脑都会运行自己的管理服务；可以在本机使用，也可以从同一局域网内的手机、平板或其他电脑打开。", hardwareScope: "硬件范围：", hardwareScopeDetail: "这里只管理插在当前电脑上的大疆或兼容 Quectel 模块。",
    connection: "连接", consoleToken: "控制台密码", ports: "端口", device: "设备", module: "模块", windowsNetwork: "Windows 网卡", liveLog: "实时日志", clear: "清空",
    ipadUrl: "网页管理地址：{url}", moduleIp: "模块 IP {ip}", adapterDisconnected: "已发现网卡，但 Windows 未连接", adapterPresent: "已发现网卡",
    quectelDetected: "已发现 Quectel", revision: "版本 {value}", active: "已启用", enable: "启用", disable: "停用",
    unnamed: "未命名", noProfileData: "没有读取到套餐数据，请检查 lpac.exe 是否可用。", noProfiles: "没有找到 eSIM 套餐。",
    profileParseError: "套餐数据解析失败：{error}", smsEmpty: "短信读取成功，模块当前没有已保存的短信。", noSmsData: "短信读取失败，请检查 AT 端口和实时日志。",
    tokenRequired: "需要输入控制台密码。", timedOut: "请求超时，模块或 Windows 串口驱动没有响应。",
    scanTimedOut: "本项超时，继续检查下一项。", atTimedOut: "AT 请求超时。",
    scanProgress: "扫描 {current}/{total}", locked: "服务器已锁定套餐写入。", confirmProfile: "确定要{action}这个 eSIM 套餐吗？模块网络可能短暂中断。",
    networkDescription: "查看 Windows 网卡状态、实时速度和本次运行流量。", networkTraffic: "实时流量", adapterStatus: "网卡", downloadSpeed: "当前下载", uploadSpeed: "当前上传", sessionDownload: "本次下载", sessionUpload: "本次上传", gateway: "网关", noAdapter: "没有发现兼容的 USB 4G 网卡。",
    driver: "驱动", ecmDriver: "Windows ECM 驱动", driverChecking: "检查中", driverNoData: "刷新网络状态后会自动检查驱动。", driverReady: "已就绪", driverOutdated: "需要修复", driverMissing: "未检测到", driverUnsupportedDetail: "当前没有连接已验证的 2C7C:0125 ECM 接口。", driverReadyDetail: "Quectel ECM 签名驱动 {version} · {ip}", driverOutdatedDetail: "Windows 当前使用 {name} {version}，需要安装已验证的 ECM 驱动。", repairDriver: "安装或修复官方驱动", driverRepairHint: "仅用于已验证的 2C7C:0125 ECM 接口，Windows 会请求管理员授权。", driverRepairLocked: "驱动修复只能在 Windows 桌面版中执行。", confirmDriverRepair: "下载并安装已验证的 Quectel ECM 驱动吗？输入 ECMDRIVER 继续。", driverRepairSuccess: "ECM 驱动已就绪，Windows 网卡已刷新。", driverRepairFailed: "ECM 驱动修复没有完成。",
    usbMode: "USB 模式", usbModeDescription: "模式 0 保留管理接口；模式 1 使用已验证的 USB 有线网卡。切换后模块会重启。", managementMode: "管理模式", ethernetMode: "USB 网卡模式", usbModeRisk: "只用于已经确认是 2C7C:0125 的模块，切换时网络会短暂中断。", confirmUsbMode: "确定切换到 usbnet={mode} 吗？输入 {confirm} 继续。", usbModeLocked: "USB 模式切换已锁定。",
    ussd: "USSD 查询", ussdDescription: "当 SIM 和运营商网络支持时，可查询余额或运营商服务菜单。", query: "查询", ussdEnabled: "漫游时 USSD 可能不支持，也可能产生费用。", ussdLocked: "USSD 查询已锁定。", invalidUssd: "请输入类似 *100# 的 USSD 代码。", confirmUssd: "确定现在发送这条 USSD 查询吗？",
    deleteProfile: "删除", deleteIrreversible: "删除 eSIM 套餐后无法恢复。", confirmDeleteProfile: "确定永久删除这个套餐吗？输入 DELETE 继续。", otpCode: "验证码", copyCode: "复制验证码", copied: "已复制",
  },
};

Object.assign(copy.en, {"draftKept":"Draft kept for this conversation until this page closes","draftLabel":"Draft","unreadCount":"{count} unread","smsShortcut":"Ctrl + Enter to review and send","smsConfirmDescription":"Review the recipient and message. Carrier charges may apply.","smsSending":"Sending to {number}…","smsSentTo":"Sent to {number}. This confirms module acceptance, not delivery.","smsSendFailedDraft":"Send failed. Your draft is still here; try again.","sentThisSession":"Sent in this session","copyCodeFailed":"Could not copy. Select the code and copy it manually.","pauseSmsRefresh":"Pause refresh","resumeSmsRefresh":"Resume refresh","smsRefreshing":"Checking for new messages…","smsLastSynced":"Auto refresh · Updated {time}","smsSyncPaused":"Refresh paused · Updated {time}","smsRefreshFailed":"Refresh failed · Existing messages kept","smsNotSynced":"Messages have not been refreshed","retry":"Retry","cancelAction":"Cancel","deviceConnected":"Connected · {port}","callConnectFirst":"Connect the module before placing a call.","callReadOnly":"Call control unavailable","callChecking":"Checking call status","callInProgressHint":"Use the controls below for this call.","cardChangedRetry":"The card changed. Review the current card and try again.","viewEidHint":"Selecting an EID only changes what you view. Enabling a profile is a separate action.","confirmTarget":"Target EID","profileNameLabel":"Profile","profileActionDone":"{action} completed. Profile list refreshed.","profileActionFailed":"The profile operation failed. Refresh the list before retrying.","viewProfiles":"View profiles","viewing":"Viewing","callNumberLabel":"Phone number","fillNumber":"Use number","dismissFeedback":"Dismiss message"});
Object.assign(copy.zh, {"draftKept":"草稿已保留在当前会话，关闭页面后清除","draftLabel":"草稿","unreadCount":"{count} 条未读","smsShortcut":"Ctrl + Enter 预览并发送","smsConfirmDescription":"请核对收件号码和内容。发送可能产生运营商费用。","smsSending":"正在发送给 {number}…","smsSentTo":"已提交给模块发送：{number}。这不是送达回执。","smsSendFailedDraft":"发送失败，草稿已保留，可以重试。","sentThisSession":"本次会话发送","copyCodeFailed":"复制失败，请选中验证码后手动复制。","pauseSmsRefresh":"暂停刷新","resumeSmsRefresh":"恢复刷新","smsRefreshing":"正在检查新短信…","smsLastSynced":"自动刷新中 · 更新于 {time}","smsSyncPaused":"已暂停刷新 · 更新于 {time}","smsRefreshFailed":"刷新失败 · 已保留现有短信","smsNotSynced":"尚未刷新短信","retry":"重试","cancelAction":"取消","deviceConnected":"已连接 · {port}","callConnectFirst":"连接模块后才可拨号。","callReadOnly":"电话控制未开放","callChecking":"正在检查通话状态","callInProgressHint":"使用下方按钮控制当前通话。","cardChangedRetry":"卡片已变化，请核对当前卡片后重试。","viewEidHint":"选择 EID 只改变查看的卡片空间；启用套餐需要单独操作。","confirmTarget":"目标 EID","profileNameLabel":"套餐","profileActionDone":"{action}已完成，套餐列表已刷新。","profileActionFailed":"套餐操作失败，请刷新列表确认状态后重试。","viewProfiles":"查看套餐","viewing":"当前查看","callNumberLabel":"电话号码","fillNumber":"填入号码","dismissFeedback":"关闭提示"});

Object.assign(copy.en, {callReadFailed: "Could not refresh call status. The last known state is kept; retrying automatically.", callStatusUncertain: "Call status unavailable"});
Object.assign(copy.zh, {callReadFailed: "通话状态刷新失败，已保留上次状态，稍后自动重试。", callStatusUncertain: "暂时无法确认通话状态"});
Object.assign(copy.en, {moduleTemperature: "Temperature"});
Object.assign(copy.zh, {moduleTemperature: "模块温度"});
Object.assign(copy.zh, {backToConversations: "返回会话列表", networkDetails: "连接详情"});
Object.assign(copy.en, {noService: "No service", networkStatusUnavailable: "Network status unavailable", addressAssigned: "IP assigned", cellularConnected: "Cellular data connected"});
Object.assign(copy.zh, {noService: "无服务", networkStatusUnavailable: "网络状态待确认", addressAssigned: "已获得 IP", cellularConnected: "蜂窝数据已连接"});
Object.assign(copy.en, {profileSwitchVerified: "Profile switched and the live ICCID/IMSI check passed.", profileSwitchNetworkPending: "Profile ICCID switched; the mobile network is still registering.", profileSwitchPending: "The profile command completed, but the live ICCID has not changed yet. No automatic restart was performed; refresh before retrying."});
Object.assign(copy.zh, {profileSwitchVerified: "套餐已切换，当前 ICCID 和 IMSI 核对通过。", profileSwitchNetworkPending: "当前 ICCID 已切换，移动网络仍在注册。", profileSwitchPending: "切换命令已完成，但当前 ICCID 还没有变化。程序没有自动重启模块，请稍后刷新确认后再操作。"});
Object.assign(copy.en, {callNumberPlaceholder: "Number, optionally ,,extension#", invalidCallNumber: "Enter a phone number, optionally followed by commas and extension keys.", postDialWaiting: "Main call started. Extension keys will send after the call connects.", postDialSending: "Call connected. Sending extension keys once…", postDialComplete: "Extension keys sent.", postDialFailed: "Extension keys were not confirmed and were not retried.", postDialLabel: "Post-dial extension"});
Object.assign(copy.zh, {callNumberPlaceholder: "电话号码，可选 ,,分机号#", invalidCallNumber: "请输入电话号码；需要分机时可在号码后加逗号和分机按键。", postDialWaiting: "主号码已拨出，接通后会自动发送分机按键。", postDialSending: "电话已接通，正在单次发送分机按键…", postDialComplete: "分机按键已发送。", postDialFailed: "分机按键未确认成功，程序没有自动重试。", postDialLabel: "分机按键"});
Object.assign(copy.en, {callMicrophone: "Microphone", callSpeaker: "Speaker", refreshAudioDevices: "Refresh devices", audioDevicesReady: "Audio devices refreshed.", microphoneOption: "Microphone {index}", speakerOption: "Speaker {index}"});
Object.assign(copy.zh, {callMicrophone: "麦克风", callSpeaker: "扬声器", refreshAudioDevices: "刷新设备", audioDevicesReady: "音频设备已刷新。", microphoneOption: "麦克风 {index}", speakerOption: "扬声器 {index}"});
Object.assign(copy.en, {"replyTo":"Reply to {number}","writeMessage":"Write a message…","replyMessage":"Write a reply…","chooseEidCompact":"View card space","compactProfiles":"{count} profiles · {active} enabled","callNextReady":"Enter or paste a number in the dialer. Incoming calls appear here.","callNextLocked":"You can view call status. Calling and answering require call control to be enabled on the local service.","callNextDisconnected":"Connect the module by USB, then scan to find it.","callNextWaiting":"The next call status check will run automatically.","callFocusDialer":"Enter a number","callRetryStatus":"Check again","voiceSummaryUnknown":"Check audio before your first call","voiceSummaryReady":"Ready · Start audio after the call connects","voiceSummaryRuntime":"Next: download the verified audio files","voiceSummaryUsb":"Next: set up the module audio interface","voiceSummaryPrepare":"Ready to prepare · Start Audio can do this for you","voiceSummaryUnsupported":"Automatic audio setup is unavailable for this module","voiceSummaryRemote":"Audio runs on the connected Windows computer"});
Object.assign(copy.zh, {"replyTo":"回复给 {number}","writeMessage":"输入短信内容…","replyMessage":"输入回复内容…","chooseEidCompact":"查看卡片空间","compactProfiles":"{count} 个套餐 · {active} 个已启用","callNextReady":"在拨号盘输入或粘贴号码。有来电时，这里会显示接听按钮。","callNextLocked":"当前可以查看通话状态。拨号和接听需要先在本地服务中开放电话控制。","callNextDisconnected":"用 USB 连接模块，再扫描查找设备。","callNextWaiting":"正在等待下一次自动状态检查。","callFocusDialer":"输入号码","callRetryStatus":"重新检查","voiceSummaryUnknown":"首次通话前，检查声音是否就绪","voiceSummaryReady":"声音已就绪 · 接通后可启动","voiceSummaryRuntime":"下一步：下载已校验的语音文件","voiceSummaryUsb":"下一步：设置模块声音接口","voiceSummaryPrepare":"可准备声音 · 接通后也可自动完成","voiceSummaryUnsupported":"当前模块不支持自动声音设置","voiceSummaryRemote":"声音由连接模块的 Windows 电脑处理"});
Object.assign(copy.en, {trafficNotSynced: "Not refreshed", trafficRefreshing: "Refreshing", trafficUpdated: "Updated {time}", trafficRefreshFailed: "Refresh failed · Last sample kept"});
Object.assign(copy.zh, {trafficNotSynced: "尚未刷新", trafficRefreshing: "正在刷新", trafficUpdated: "更新于 {time}", trafficRefreshFailed: "刷新失败 · 保留上次采样"});
Object.assign(copy.en, {localConsoleUrl: "This computer only: {url}", noLanConsoleUrl: "Local address: {url} · No shared LAN", pairingUnavailable: "Pairing unavailable", pairingRetry: "Refresh pairing code", pairingLocalOnly: "This service accepts connections only on this PC. Open the Windows desktop app to pair your phone or tablet.", pairingNoLan: "No suitable LAN connection. Connect this PC and your phone to the same trusted Wi-Fi or wired LAN, then refresh. The USB modem's internet connection alone cannot pair your phone."});
Object.assign(copy.zh, {localConsoleUrl: "仅本机访问：{url}", noLanConsoleUrl: "本机地址：{url} · 暂无共享局域网", pairingUnavailable: "暂时无法配对", pairingRetry: "刷新配对码", pairingLocalOnly: "当前服务只允许这台电脑访问。请打开 Windows 桌面版，再连接手机或平板。", pairingNoLan: "没有找到可供手机连接的局域网。请让电脑和手机接入同一可信 Wi-Fi 或有线局域网，再点击刷新。仅通过 USB 模块上网不能让手机连接到电脑。"});
Object.assign(copy.en, {
  atCommand: "AT command", atReady: "Ready", atSending: "Waiting for {command}...", atSucceeded: "{command} completed", atFailed: "{command} failed. See the response below.",
  logFollow: "Follow latest", logLatest: "Jump to latest", copyLog: "Copy log", logEmpty: "No logs yet", logCount: "{count} entries", logLimited: "{count} recent entries · Older logs cleared", logPending: "{count} new entries", logPaused: "Reading history", logLive: "Following latest", logCopied: "Copied. Check for personal data before sharing.", logCopyFailed: "Copy unavailable. Select log text and copy manually.", logTruncated: "[Entry shortened]",
  trafficStale: "Speed unavailable. Connection details and totals are from the last successful sample.", trafficDisconnected: "USB adapter disconnected. Waiting for a new connection."
});
Object.assign(copy.en, {finishCallFirst: "Finish the call before scanning or changing card profiles.", eidChangedWrite: "The target card changed. Nothing was written. Refresh profiles and confirm again.", eidVerifyFailed: "The target EID could not be verified. Nothing was written.", callVerifyFailed: "Call state could not be verified. No eSIM write was performed.", writeFailed: "The operation did not complete. Your input was kept; check the log before retrying.", writeUnknown: "The response timed out. The operation may still be running. Your input was kept; refresh the card before retrying.", writeDone: "Operation completed.", callQueued: "Call control submitted. Waiting for the current serial operation to finish...", atIncomplete: "No final OK response from the module. Success is not confirmed."});
Object.assign(copy.zh, {
  atCommand: "AT 指令", atReady: "等待输入指令", atSending: "正在等待 {command} 返回…", atSucceeded: "{command} 已完成", atFailed: "{command} 未成功，请查看下方返回结果。",
  logFollow: "跟随最新", logLatest: "跳到最新", copyLog: "复制日志", logEmpty: "暂无日志", logCount: "{count} 条记录", logLimited: "保留最近 {count} 条 · 较早日志已清理", logPending: "{count} 条新记录", logPaused: "正在阅读历史记录", logLive: "正在跟随最新记录", logCopied: "已复制，分享前请检查个人信息。", logCopyFailed: "无法直接复制，请选中日志文字后手动复制。", logTruncated: "[此条记录过长，已截短]",
  trafficStale: "实时速率暂不可用；连接信息和累计流量保留最后一次成功采样。", trafficDisconnected: "USB 网卡已断开，等待重新连接。"
});
Object.assign(copy.zh, {finishCallFirst: "请先结束通话，再扫描或修改卡片套餐。", eidChangedWrite: "目标卡已变化，本次未写入。请刷新套餐列表后重新确认。", eidVerifyFailed: "无法核对目标 EID，本次未写入。", callVerifyFailed: "无法核对通话状态，本次未执行 eSIM 写入。", writeFailed: "操作未完成，输入内容已保留；请查看日志后再重试。", writeUnknown: "等待结果超时，后台操作可能仍在执行。输入已保留，请刷新卡片确认结果，勿立即重复提交。", writeDone: "操作已完成。", callQueued: "通话操作已提交，正在等待当前串口任务结束…", atIncomplete: "模块没有返回最终 OK，暂不能确认成功。"});
Object.assign(copy.en, {readUnavailable: "No valid response. Previous data was kept; refresh to verify.", readHttpFailed: "The service returned HTTP {status}.", writeRefreshFailed: "The write succeeded, but the list could not be refreshed. Showing previous data; refresh before another operation. Do not repeat the write.", writeTargetChanged: "The write response arrived after the selected card changed. Refresh that card to verify the result; do not repeat the operation.", writeUnknown: "The write result could not be confirmed. It may still be running. Your input was kept; refresh the card before retrying."});
Object.assign(copy.zh, {readUnavailable: "未读到有效结果，已保留上次数据；请重新刷新确认。", readHttpFailed: "服务返回 HTTP {status}，本次读取失败。", writeRefreshFailed: "写入已成功，但列表刷新失败。当前显示上次数据，请刷新确认，勿重复写入。", writeTargetChanged: "写入回复到达时，所选卡片已变化。请回到目标卡刷新核对结果，勿重复操作。", writeUnknown: "未能确认写入结果，后台操作可能仍在执行。输入已保留，请刷新卡片确认结果，勿立即重复提交。"});
Object.assign(copy.en, {smsNoConversations: "No conversations"});
Object.assign(copy.zh, {smsNoConversations: "暂无会话"});
Object.assign(copy.en, {automaticCallAudio: "Connect audio automatically"});
Object.assign(copy.zh, {automaticCallAudio: "自动接入声音"});
Object.assign(copy.en, {searchProfiles: "Search name, provider or ICCID", clearSearch: "Clear search", profileStatusFilter: "Profile status", allProfiles: "All profiles", profileFilterCount: "{visible} / {total} profiles", noMatchingProfiles: "No profiles match these filters.", newSmsMessages: "{count} new messages"});
Object.assign(copy.zh, {searchProfiles: "搜索名称、运营商或 ICCID", clearSearch: "清除搜索", profileStatusFilter: "套餐状态", allProfiles: "全部套餐", profileFilterCount: "显示 {visible} / {total} 个套餐", noMatchingProfiles: "没有符合当前筛选条件的套餐。", newSmsMessages: "{count} 条新短信"});
Object.assign(copy.en, {smsThreadCount: "{total} conversations", smsSearchCount: "{visible} / {total} conversations"});
Object.assign(copy.zh, {smsThreadCount: "共 {total} 个会话", smsSearchCount: "找到 {visible} / {total} 个会话"});

Object.assign(copy.en, {
  chipInfoUnavailable: "No manageable eSIM space was found. Physical SIM features are unaffected; an eSIM card may have an unsupported management interface.",
  cardReadyNoEuicc: "SIM detected. No manageable eSIM space found.",
  voiceSetupTitle: "Call Setup", voiceStepNetwork: "Voice network", enableIms: "Enable VoLTE", restoreIms: "Restore IMS backup",
  voiceNetworkUnknown: "Voice network status has not been checked.", imsDisabled: "IMS is off", imsEnabled: "IMS enabled", imsDefault: "Carrier defaults",
  voiceImsDisabled: "The module has IMS disabled. Enable VoLTE before retrying the call.", voiceLteMissing: "LTE is not registered. Restore the SIM network connection first.",
  voiceVolteMissing: "The modem has not reported VoLTE ready.", voiceImsInactive: "The IMS data connection is inactive. VoLTE calls may fail.",
  voiceServicePending: "Voice service unconfirmed",
  routeWindows: "Windows default routes", routeDestinations: "Routes to sample destinations",
  routeScope: "Local route lookup only. A proxy may use another path. This does not test connectivity or measure data charges.",
  sendingCardChanged: "SIM changed. Nothing was sent or dialed. Check the active SIM first.",
  sendingCardUnknown: "Cannot verify the sending SIM. Refresh the module before trying again.",
  smsCardPartial: "SIM verification failed. Stopped after {submitted}/{total} parts. Check before resending.",
  audioCallChanged: "The active call could not be confirmed. Local audio stopped. Check the call before retrying.",
  windowsVoice: "Windows native audio (experimental)", voiceTimeline: "Call timeline",
  traceAudioStart: "Starting audio", traceRoute: "Modem voice route ready", traceNative: "Windows WASAPI connected",
  traceBrowser: "Browser audio connected", traceFallback: "Native audio did not start. Trying browser audio.",
  traceAudioStop: "Audio stopped", traceAudioFault: "Local audio unavailable", traceIdle: "Modem confirmed idle",
  traceModemOn: "Signal from modem", traceModemQuiet: "Modem input quiet", traceMicOn: "Microphone signal", traceMicQuiet: "Microphone quiet",
  traceOverflow: "Audio queue full. Old samples dropped.",
  traceAudioFirst: "The modem still reported an active call after the audio fault.",
  traceIdleFirst: "The modem reported idle with no prior audio fault detected.",
  traceUnclear: "Not enough evidence to establish what ended first.",
  voiceVolteAndImsInactive: "VoLTE is not ready and the IMS connection is inactive. Mobile data may still work.",
  voiceNetworkUnverified: "VoLTE is enabled. IMS registration and voice service are not confirmed.",
  callLastReport: "Last call", callNoConnectionObserved: "No connection observed", callObservedTime: "Connected for about {seconds} s",
  callSignalDetected: "signal detected", callSignalAbsent: "no signal detected", callSignalReport: "Microphone: {mic} · From modem: {modem}",
  callAudioInterrupted: "The call ended while audio was connecting.", callAudioNotObserved: "No local audio connection observed.",
  callEndReading: "Checking the end reason…", callEndCode: "Modem code: {reason}", callNoEndCode: "No specific end reason reported.",
  confirmEnableIms: "Save this module's IMS setting, enable IMS/VoLTE and restart? Data will disconnect briefly. APN, eSIM profiles, USB mode and carrier profile are preserved. This does not guarantee carrier voice support.",
  confirmRestoreIms: "Restore the IMS backup for this exact module and restart? Data will disconnect briefly.",
  voiceWorking: "Setting up calls...", voiceDownloadStarting: "Connecting to the download server...", voiceDownloadProgress: "Downloading {file} · {percent}%",
  voiceReconnecting: "Settings saved. Module restarting; wait for it to reconnect.", voiceDownloadNetwork: "Download failed: GitHub could not be reached. Retry; verified files will be reused.",
  voiceDownloadIntegrity: "Download failed verification. No module setting was changed.", voiceDownloadStorage: "Could not save voice files. Check free disk space and app permissions.", voiceFailureReason: "Call rejected: {reason}",
  callAudioPreparing: "Preparing call audio...", callAudioConnecting: "Call connected. Connecting audio...", callEndedReason: "Call ended. Module reason: {reason}", callEndReadFailed: "Call ended. The module's end reason could not be read.",
  voiceSummaryReady: "Audio ready · Connects automatically for calls you dial or answer here", voiceSummaryPrepare: "Audio files ready · Temporary drivers are prepared before dialing or answering",
});
Object.assign(copy.zh, {
  chipInfoUnavailable: "未发现可管理的 eSIM 空间。普通实体 SIM 的功能不受影响；若是 eSIM 卡，管理入口可能暂不支持。",
  cardReadyNoEuicc: "SIM 已识别，未发现可管理的 eSIM 空间。",
  voiceSetupTitle: "通话设置", voiceStepNetwork: "语音网络", enableIms: "启用 VoLTE", restoreIms: "恢复 IMS 备份",
  voiceNetworkUnknown: "尚未检查语音网络。", imsDisabled: "IMS 已关闭", imsEnabled: "IMS 已启用", imsDefault: "随运营商配置",
  voiceImsDisabled: "模块关闭了 IMS。先启用 VoLTE，再重试拨号。", voiceLteMissing: "尚未注册 LTE 网络，请先恢复 SIM 网络连接。",
  voiceVolteMissing: "模块尚未报告 VoLTE 就绪。", voiceImsInactive: "IMS 数据连接尚未激活，VoLTE 通话可能失败。",
  voiceServicePending: "语音待确认",
  routeWindows: "Windows 默认出口", routeDestinations: "查看指定地址的选路",
  routeScope: "仅查询本机路由表。使用代理的应用可能走其他出口，结果不代表网络可达或套餐扣费。",
  sendingCardChanged: "SIM 卡已更换，未发送或拨号。请先核对当前套餐。",
  sendingCardUnknown: "无法核对当前 SIM 卡，已取消操作。请刷新模块状态后再试。",
  smsCardPartial: "无法核对原卡，已停止发送。已提交 {submitted}/{total} 段，请先核实再重发。",
  audioCallChanged: "无法确认仍为同一通电话，已停止本机声音。请核对通话状态后再试。",
  windowsVoice: "Windows 原生声音（实验）", voiceTimeline: "通话时间线",
  traceAudioStart: "开始连接声音", traceRoute: "模块语音通路就绪", traceNative: "Windows WASAPI 已连接",
  traceBrowser: "浏览器声音已连接", traceFallback: "原生声音启动失败，尝试使用浏览器声音。",
  traceAudioStop: "已停止本机声音", traceAudioFault: "本机声音通路异常", traceIdle: "模块确认通话已结束",
  traceModemOn: "模块传入声音", traceModemQuiet: "模块传入静音", traceMicOn: "麦克风检测到声音", traceMicQuiet: "麦克风安静",
  traceOverflow: "声音积压，已丢弃最早的采样。",
  traceAudioFirst: "声音通路异常后，模块仍报告通话已接通。",
  traceIdleFirst: "模块已报告通话结束，此前未检测到声音通路故障。",
  traceUnclear: "证据不足，无法判断通话与声音哪个先断开。",
  voiceVolteAndImsInactive: "VoLTE 未就绪，IMS 连接未激活。仍可能正常上网。",
  voiceNetworkUnverified: "模块已启用 VoLTE，尚不能确认 IMS 注册和通话服务是否正常。",
  callLastReport: "上次通话", callNoConnectionObserved: "未观察到接通", callObservedTime: "接通约 {seconds} 秒",
  callSignalDetected: "检测到声音", callSignalAbsent: "未检测到声音", callSignalReport: "麦克风：{mic} · 模块传入：{modem}",
  callAudioInterrupted: "声音还在连接时，通话就结束了。", callAudioNotObserved: "未观察到本机声音连接。",
  callEndReading: "正在读取结束原因…", callEndCode: "模块原因码：{reason}", callNoEndCode: "模块未提供明确的结束原因。",
  confirmEnableIms: "先保存当前模块的 IMS 设置，再启用 IMS/VoLTE 并重启吗？网络会短暂中断；保留 APN、eSIM 套餐、USB 模式和运营商配置。此操作不保证运营商语音一定可用。",
  confirmRestoreIms: "为当前这一个模块恢复已保存的 IMS 设置并重启吗？网络会短暂中断。",
  voiceWorking: "正在设置通话…", voiceDownloadStarting: "正在连接下载服务器…", voiceDownloadProgress: "正在下载 {file} · {percent}%",
  voiceReconnecting: "设置已保存，模块正在重启，请等待重新连接。", voiceDownloadNetwork: "下载失败：无法连接 GitHub。可重新下载，已校验的文件不会重复下载。",
  voiceDownloadIntegrity: "语音文件校验失败，未修改模块设置。", voiceDownloadStorage: "语音文件无法保存，请检查磁盘空间和软件权限。", voiceFailureReason: "拨号被拒绝：{reason}",
  callAudioPreparing: "正在准备通话声音…", callAudioConnecting: "电话已接通，正在连接声音…", callEndedReason: "通话已结束，模块原因码：{reason}", callEndReadFailed: "通话已结束，暂未读到模块的结束原因。",
  voiceSummaryReady: "声音已就绪 · 本页拨打或接听后自动连接", voiceSummaryPrepare: "语音文件已就绪 · 拨打或接听前准备临时驱动",
});

Object.assign(copy.zh, {
  smsSubmitted: "已提交", smsSentTo: "已提交给模块：{number}。尚无送达回执。",
  smsRejected: "模块拒绝发送：{reason}。已确认提交 {submitted}/{total} 段。草稿已保留。",
  smsBeforeSubmit: "下一段未提交。已确认提交 {submitted}/{total} 段。请检查模块连接，草稿已保留。",
  smsUnknownParts: "未收到完整的发送确认。已确认提交 {submitted}/{total} 段。草稿已保留，请先核实再重发。",
  smsUnknown: "无法确认短信是否已提交。草稿已保留，请先核实再重发。",
  smsCms310: "未检测到 SIM 卡", smsCms330: "短信中心地址未知", smsCms331: "无网络服务",
  smsCms332: "网络超时", smsCms500: "模块未给出具体原因",
});
Object.assign(copy.en, {
  smsSubmitted: "Submitted", smsSentTo: "Submitted to the modem for {number}. Delivery is not confirmed.",
  smsRejected: "Modem rejected the SMS: {reason}. Confirmed segments: {submitted}/{total}. Draft kept.",
  smsBeforeSubmit: "The next segment was not submitted. Confirmed: {submitted}/{total}. Check the connection. Draft kept.",
  smsUnknownParts: "Incomplete submission reply. Confirmed segments: {submitted}/{total}. Draft kept; check before resending.",
  smsUnknown: "SMS submission could not be confirmed. Draft kept; check before resending.",
  smsCms310: "SIM not detected", smsCms330: "Unknown SMS centre address", smsCms331: "No network service",
  smsCms332: "Network timed out", smsCms500: "No specific reason reported",
});
Object.assign(copy.zh, {
  measuredAdapter:"正在统计的网卡", defaultIpv4:"Windows 默认 IPv4 出口", routeAbsent:"无默认路由", routeKindModule:"模块", routeKindWifi:"Wi-Fi", routeKindVpn:"VPN/代理虚拟网卡", routeKindEthernet:"有线网卡", routeUnavailable:"暂时无法读取", routeTie:"同优先级：{names}",
  privacyMode:"隐私演示模式", privacyModeHint:"开启后本页遮挡号码、短信内容、来电显示和卡号；只读操作不受影响。", privacyOn:"已开启，本页敏感信息已遮挡",heroEgress:"上网出口",heroRegistration:"模块注册",heroCard:"当前卡",deviceDiagnostics:"设备诊断（串口 / USB）",notDetected:"未检测",trafficLedger:"流量统计",trafficToday:"今日",traffic7d:"近 7 天",trafficCycle:"账单周期",trafficAll:"全部",trafficBillingDay:"账单日",trafficAllowance:"额度 (GB)",trafficExportCsv:"导出 CSV",trafficPerCard:"按卡明细",trafficNoData:"暂无数据",unknownCard:"未知卡",trafficCycleSince:"自 {date} 起",trafficAllowanceState:"本卡账单周期已用 {used} / {limit}（{percent}）",trafficLedgerHint:"本机按网卡计数估算，含本地流量；不是运营商侧统计。", revealIds:"显示卡号", hideIds:"隐藏卡号", olderSms:"更早的短信（还有 {count} 条）", micSignal:"麦克风输入", modemSignal:"模块返回声音", audioSignal:"有信号", audioQuiet:"暂未测到声音", meterUnavailable:"无法测量",
  apiVersionMismatch:"当前页面需要 API {expected}，电脑端是 {app}（API {api}）。请先强制刷新页面；仍然提示就升级两端的程序。", preferWifi:"优先使用 Wi-Fi", restoreRoute:"恢复原优先级", routeWorking:"正在检查 Windows 网络设置…",
  routeSaved:"已核对大疆网卡的优先级。实际默认出口见上方；Wi-Fi 断开时仍可能使用 4G。", routeRestored:"已恢复这块网卡原先的自动或手动优先级。",
  blockData:"禁止大疆流量", unblockData:"允许大疆流量", dataBlocked:"已停用这张大疆 USB 网卡，Wi-Fi 断开也不会回落到它。", dataAllowed:"已重新启用这张大疆 USB 网卡。",
  lockStatusChecking:"正在读取大疆网卡状态…", lockStatusBlocked:"电脑到大疆 USB 网卡的网络通道已停用；短信串口状态需另行确认。", lockStatusAllowed:"大疆 USB 网卡已启用，是否被用作互联网出口请查看上方默认路由。", lockStatusAbsent:"未检测到支持的大疆 ECM 网卡。", lockStatusUnknown:"暂时无法确认网卡状态；不要假设流量保护已生效。",
  checkSmsPort:"检查短信串口", smsPortCheckIdle:"只读检查 AT+CPMS?；不读取或删除短信正文。串口应答不代表新短信已送达。", smsPortCheckWorking:"正在只读检查短信串口…", smsPortCheckReady:"AT+CPMS? 已应答，短信控制口可用；这不等于运营商新短信已送达。", smsPortCheckNoStorage:"AT 已应答，但未返回短信存储信息；没有读取短信正文。", smsPortCheckNoAt:"没有可用的 AT 串口，未执行检查。", smsPortCheckTimeout:"短信串口检查超时；网卡阻止状态仍以网卡状态行为准。", smsPortCheckFailed:"未能确认短信串口状态；没有发送或删除短信。",
  routeResult10:"请先插入支持的 Quectel ECM 大疆模块；没有修改设置。", routeResult11:"检测到多个匹配的模块，仅保留要设置的那一个后再试。",
  routeResult12:"请先连接有 IPv4 默认路由的 Wi-Fi。", routeResult13:"这块网卡没有可恢复的备份。", routeResult14:"网卡在操作期间发生变化，请重新检查连接。",
  routeResult15:"已取消，没有修改设置。", routeResult16:"当前设置与备份或上次设置不符，已停止以免覆盖手动改动。", routeResult17:"设置未成功，本次修改已回退。",
  routeResult18:"无法确认已完全回退。备份仍在，请接回同一网卡后点“恢复原优先级”。", routeResult19:"另一个网络优先级操作正在进行。", routeResult20:"当前网卡配置不受支持，不能安全继续。", routeResult21:"未能确认操作结果。请检查连接、管理员权限和当前优先级。", routeResult22:"模块正在通话或振铃，请先结束当前通话再操作；设置没有修改。", routeResult23:"暂时无法确认模块是否空闲，请稍后重试；设置没有修改。"
});
Object.assign(copy.en, {
  measuredAdapter:"Measured adapter", defaultIpv4:"Windows default IPv4 route", routeAbsent:"No default route", routeKindModule:"module", routeKindWifi:"Wi-Fi", routeKindVpn:"VPN/proxy adapter", routeKindEthernet:"Ethernet", routeUnavailable:"Unavailable", routeTie:"Equal priority: {names}",
  privacyMode:"Privacy demo mode", privacyModeHint:"Masks numbers, message text, caller ID and card numbers on this page. Read-only module access is unaffected.", privacyOn:"On — sensitive details are masked on this page",heroEgress:"Egress",heroRegistration:"Registration",heroCard:"Current card",deviceDiagnostics:"Device diagnostics (serial / USB)",notDetected:"Not detected",trafficLedger:"Traffic usage",trafficToday:"Today",traffic7d:"Last 7 days",trafficCycle:"Billing cycle",trafficAll:"All time",trafficBillingDay:"Billing day",trafficAllowance:"Allowance (GB)",trafficExportCsv:"Export CSV",trafficPerCard:"Per card",trafficNoData:"No data yet",unknownCard:"Unknown card",trafficCycleSince:"since {date}",trafficAllowanceState:"Current card used {used} / {limit} this cycle ({percent})",trafficLedgerHint:"Estimated from this PC adapter counters, including local traffic. Not the carrier count.", revealIds:"Show numbers", hideIds:"Hide numbers", olderSms:"Earlier messages ({count} more)", micSignal:"Microphone input", modemSignal:"Audio from modem", audioSignal:"Signal present", audioQuiet:"No signal detected", meterUnavailable:"Unavailable",
  apiVersionMismatch:"This page expects console API {expected} but the computer runs {app} with API {api}. Hard-refresh the page; if it persists, upgrade the app on both sides.", preferWifi:"Prefer Wi-Fi", restoreRoute:"Restore original priority", routeWorking:"Checking Windows network settings…",
  routeSaved:"Dongle metrics verified. See the default route above. Windows may still use 4G if Wi-Fi disconnects.", routeRestored:"Original interface metrics restored.",
  blockData:"Block dongle data", unblockData:"Allow dongle data", dataBlocked:"This dongle adapter is disabled, even if Wi-Fi disconnects.", dataAllowed:"This dongle adapter is enabled again.",
  lockStatusChecking:"Reading dongle adapter state…", lockStatusBlocked:"The PC-to-dongle network adapter is disabled. SMS serial status must be checked separately.", lockStatusAllowed:"The dongle network adapter is enabled. Check the default route above to see whether it carries internet traffic.", lockStatusAbsent:"No supported DJI ECM adapter is detected.", lockStatusUnknown:"Adapter state is unknown. Do not assume traffic blocking is active.",
  checkSmsPort:"Check SMS serial", smsPortCheckIdle:"Read-only AT+CPMS? check; SMS bodies are not read or deleted. A serial reply does not prove a new SMS was delivered.", smsPortCheckWorking:"Checking the SMS serial port (read-only)…", smsPortCheckReady:"AT+CPMS? replied; the SMS control port is responding. This does not confirm carrier delivery of a new SMS.", smsPortCheckNoStorage:"AT replied, but no SMS storage details were returned. No SMS body was read.", smsPortCheckNoAt:"No usable AT port is known; no check was sent.", smsPortCheckTimeout:"The SMS serial check timed out. See the adapter status separately.", smsPortCheckFailed:"Could not confirm the SMS serial status. No SMS was sent or deleted.",
  routeResult10:"Connect a supported Quectel ECM dongle first. No settings changed.", routeResult11:"Connect only the intended dongle.", routeResult12:"Connect Wi-Fi with an IPv4 default route first.",
  routeResult13:"No saved settings for this adapter.", routeResult14:"The adapter changed. Check the connection.", routeResult15:"Cancelled. No settings changed.",
  routeResult16:"Settings differ from the backup or last applied preference. Stopped to protect manual changes.", routeResult17:"Could not apply the preference. Changes were rolled back.",
  routeResult18:"Could not confirm rollback. The backup was kept; reconnect the same adapter and restore.", routeResult19:"Another priority change is in progress.",
  routeResult20:"Unsupported interface configuration.", routeResult21:"Could not verify the result. Check the adapter, administrator permission and current priority.", routeResult22:"The module is in a call or ringing. Finish the call before continuing; nothing was changed.", routeResult23:"Could not confirm the module is idle. Try again shortly; nothing was changed."
});
Object.assign(copy.en, {lanLocale: "en", lanOn: "LAN access is on", lanBadgeHint: "Devices on this network can connect to this PC. Turn it off on public networks or temporary hotspots.", lanOff: "LAN access is off", lanEnable: "Turn on LAN access", lanDisable: "Turn off LAN access", lanReset: "Reset pairing password", lanFailed: "The change did not complete. Try again.", lanBusy: "Finish the current operation or call first.", pairingLanOff: "LAN access is off. Turn it on below to connect a phone or tablet."});
Object.assign(copy.zh, {lanLocale: "zh", lanOn: "局域网访问已开启", lanBadgeHint: "同一局域网内的设备可以连接这台电脑。在公共网络或临时热点下建议关闭。", lanOff: "局域网访问已关闭", lanEnable: "开启局域网访问", lanDisable: "关闭局域网访问", lanReset: "重置配对密码", lanFailed: "没有改成功，请重试。", lanBusy: "请先等当前操作或通话结束。", pairingLanOff: "局域网访问已关闭，点击下方按钮开启后即可连接手机或平板。"});
Object.assign(copy.en, {callBusyBeforeAction: "The module is ringing or in a call. Finish the call first; no action was taken.", callIdleUnknown: "Could not confirm the module is idle. No action was taken. Refresh and try again."});
Object.assign(copy.zh, {callBusyBeforeAction: "模块正在振铃或通话，请先结束通话；本次未执行操作。", callIdleUnknown: "无法确认模块已空闲，本次未执行操作。请刷新后重试。"});
Object.assign(copy.en, {
  remoteSipGateway: "Remote Phone (SIP Gateway)", remoteSipGatewayHint: "Use a SIP client on your phone through this Windows PC. Requires ALLOW_SIP_GATEWAY and SIP_GATEWAY_* settings. Use only a trusted LAN or Tailscale; never expose SIP/RTP to the internet.",
  remoteSipState: "Gateway state", remoteSipListen: "SIP / RTP", remoteSipRegistered: "Registered phones", remoteSipCall: "SIP call state",
  remoteSipAudioFailed: "Audio could not start. Check the module audio devices. The call may still be active.",
  remoteSipAudioStopFailed: "Audio did not stop cleanly. Check the audio bridge.",
  remoteSipAudioLost: "The audio bridge exited. Checking the call before reconnecting.",
  remoteSipNoFrames: "No audio frames in either direction in the last 5 seconds.",
  remoteSipNoPhone: "No audio frames from the phone in the last 5 seconds.",
  remoteSipNoModule: "No audio frames from the module in the last 5 seconds.",
  remoteSipNotEnabled: "Off", remoteSipMissingConfig: "Configuration incomplete", remoteSipStopped: "Configured, not running", remoteSipRunning: "Running",
  remoteSipNotEnabledHint: "Set ALLOW_SIP_GATEWAY=1 and the SIP_GATEWAY_* variables before starting the app. See docs/REMOTE-VOICE-GATEWAY.md.",
  remoteSipConfigHint: "Fix the missing setting, then restart.", remoteSipStatusFailed: "Could not read SIP gateway status.", remoteSipIdle: "Idle", remoteSipSignalingOnly: "Signaling only (audio disabled)",
});
Object.assign(copy.zh, {
  remoteSipGateway: "手机远程（SIP 网关）", remoteSipGatewayHint: "用手机上的 SIP 客户端经这台 Windows 电脑接打电话。需要设置 ALLOW_SIP_GATEWAY 和 SIP_GATEWAY_*；仅限可信局域网或 Tailscale，切勿把 SIP/RTP 暴露到公网。",
  remoteSipState: "网关状态", remoteSipListen: "SIP / RTP", remoteSipRegistered: "已注册手机", remoteSipCall: "SIP 通话",
  remoteSipAudioFailed: "声音未连接，请检查模块音频设备。电话可能仍在通话中。",
  remoteSipAudioStopFailed: "声音未正常关闭，请检查音频桥接状态。",
  remoteSipAudioLost: "音频桥接意外退出，正在复核通话后重连。",
  remoteSipNoFrames: "最近 5 秒，手机和模块均无音频数据。",
  remoteSipNoPhone: "最近 5 秒未收到手机端的音频数据。",
  remoteSipNoModule: "最近 5 秒未收到模块端的音频数据。",
  remoteSipNotEnabled: "未启用", remoteSipMissingConfig: "配置不完整", remoteSipStopped: "已配置，未运行", remoteSipRunning: "运行中",
  remoteSipNotEnabledHint: "设置 ALLOW_SIP_GATEWAY=1 和 SIP_GATEWAY_* 环境变量后再启动，详见 docs/REMOTE-VOICE-GATEWAY.md。",
  remoteSipConfigHint: "请补全缺失的配置并重启。", remoteSipStatusFailed: "读取 SIP 网关状态失败。", remoteSipIdle: "空闲", remoteSipSignalingOnly: "仅信令（未启用音频）",
});
Object.assign(copy.en, {
  remoteSipNotEnabledHint: "Enable it below and save, or set ALLOW_SIP_GATEWAY=1 and SIP_GATEWAY_* before starting. See docs/REMOTE-VOICE-GATEWAY.md.",
  remoteSipEnabledLabel: "Enable SIP gateway", remoteSipUser: "SIP username", remoteSipPassword: "SIP password (6+ characters)",
  remoteSipPasswordKeep: "Leave blank to keep the saved password for the same user.",
  remoteSipHost: "Listen address (IPv4)", remoteSipPort: "SIP port", remoteSipAdvertise: "Address to advertise to the phone (optional)",
  remoteSipCom: "AT serial port", remoteSipRtpPort: "RTP port (0 = automatic)", remoteSipAudio: "Use module call audio",
  remoteSipFormHint: "Saving stops and restarts the gateway. The password is kept only in this computer's app data folder.",
  remoteSipSave: "Save & apply", remoteSipSaving: "Applying...", remoteSipSaved: "Saved. The gateway settings were applied.", remoteSipSaveFailed: "Could not apply the SIP gateway settings.",
});
Object.assign(copy.zh, {
  remoteSipNotEnabledHint: "在下方启用并保存，或在启动前设置 ALLOW_SIP_GATEWAY=1 和 SIP_GATEWAY_*；详见 docs/REMOTE-VOICE-GATEWAY.md。",
  remoteSipEnabledLabel: "启用 SIP 网关", remoteSipUser: "SIP 用户名", remoteSipPassword: "SIP 密码（至少 6 位）",
  remoteSipPasswordKeep: "留空则沿用同一用户已保存的密码。",
  remoteSipHost: "监听地址（IPv4）", remoteSipPort: "SIP 端口", remoteSipAdvertise: "向手机公布的地址（可选）",
  remoteSipCom: "AT 串口", remoteSipRtpPort: "RTP 端口（0 = 自动）", remoteSipAudio: "使用模块通话音频",
  remoteSipFormHint: "保存会立即停止并重启网关。密码只保存在这台电脑的应用数据目录。",
  remoteSipSave: "保存并应用", remoteSipSaving: "正在应用…", remoteSipSaved: "已保存，SIP 网关设置已应用。", remoteSipSaveFailed: "无法应用 SIP 网关设置。",
});
Object.assign(copy.en, {
  remoteSipQuick: "One-click enable (recommended)", remoteSipQuickStop: "Turn off remote gateway",
  remoteSipQuickHint: "It generates a username/password and picks a local IPv4 automatically. Enter the credentials shown into your phone SIP client.",
  remoteSipQuickDone: "Enabled. In your phone SIP client use server {host}:{port}, username {user}, password {password}, UDP, PCMU/8000. Use the same trusted LAN or Tailscale; never expose this port to the internet.",
  remoteSipQuickStopped: "Remote SIP gateway turned off. Other features are unaffected.",
  remoteSipNoLanAddress: "No usable local IPv4 address was found. Connect Wi-Fi/Tailscale or fill the form manually.",
  remoteSipNoCom: "No AT serial port was found. Run Auto Scan / Find AT first or enter it manually.",
  remoteSipFindingCom: "Looking for the AT serial port...",
});
Object.assign(copy.zh, {
  remoteSipQuick: "一键开启（推荐）", remoteSipQuickStop: "关闭远程网关",
  remoteSipQuickHint: "会自动生成用户名和密码、自动选本机 IPv4。把下面显示的账号填进手机 SIP 客户端即可。",
  remoteSipQuickDone: "已开启。手机 SIP 客户端填：服务器 {host}:{port}，用户名 {user}，密码 {password}，传输 UDP，编码 PCMU/8000。手机需和这台电脑在同一可信局域网或 Tailscale；不要把端口暴露到公网。",
  remoteSipQuickStopped: "已关闭远程 SIP 网关，其他功能不受影响。",
  remoteSipNoLanAddress: "找不到可用的本机 IPv4 地址。请连接 Wi-Fi/Tailscale，或手动填写表单。",
  remoteSipNoCom: "找不到 AT 串口。请先点自动扫描，或手动填写 COM 口。",
  remoteSipFindingCom: "正在查找 AT 串口…",
});
