# Security / 安全说明

DJI 4G Assistant 可能读取 IMSI、ICCID、EID、短信、APN、运营商状态和本机网络地址。

- 只从本仓库 Releases 下载 EXE，并核对 SHA256。
- 桌面版默认只监听本机；局域网访问须在「连接手机 / 平板」中手动开启。怀疑密码泄露时在同一窗口重置。
- 仅在可信局域网使用。桌面版为当前 Windows 用户持久保存随机控制密码，源码启动器每次运行生成临时密码。
- 控制 API 只从 `x-console-token` 请求头验证密码；URL 查询参数不会作为 API 密码。每个来源地址在 60 秒内连续输错 20 次后会收到 `429`，等待限流窗口结束或使用正确密码解除计数。
- 直接运行 `npm start` 默认只监听 `127.0.0.1`；非本机监听必须设置非空 `CONSOLE_TOKEN`，否则拒绝启动。密码不等于传输加密，局域网 HTTP 仍只适合可信网络。
- iPhone/iPad 配对二维码和深链接包含局域网地址及控制密码，等同于管理钥匙；不要截图公开或转发。iOS App 配对后将密码保存在 Apple Keychain。
- Windows 的 Bonjour 广播不包含控制密码，配对 API 仍要求已有认证。
- 不要把端口发布到公网或无认证隧道。
- 未签名 IPA 只能使用自己的 Apple ID 或开发者证书签名。不要把 Apple ID、密码、证书或私钥提交到仓库、Issue 或聊天。
- 不要在公开 Issue、截图或聊天中泄露激活码、EID、ICCID、IMSI、IMEI 和短信。
- EID 本地备注、已验证私有 AID 和 USB 备份保存在 `.local` 或应用数据目录，不要上传。
- eSIM、短信删除和模块写入即使经过确认也可能不可恢复。
- eSIM 写入在同一个串口任务内重新核对 EID 和通话状态；无法确认时停止。操作过程中仍不能换卡或拔插模块。超时先刷新核对结果，不自动重试写入。
- Windows ECM 驱动修复需要管理员权限，只对精确匹配接口开放，并在下载校验、签名验证和旧驱动备份后执行。
- 危险 AT 默认受限；开发者只有保存基线后才应设置 `ALLOW_DANGEROUS_AT=1`。
- 拨号、接听、挂断会直接控制模块，可能产生运营商费用。
- QDC507 声音设置只对精确固件开放。写入前备份并读回，QADBKEY 挑战和响应会脱敏；授权可能持久存在。
- Zadig 只能绑定 `QDC507 ADB MI_06` 子接口。替换复合设备、ECM、AT、NMEA、Modem 或音频驱动可能让设备失联。
- 可选语音运行时按需从固定 MaVo commit 下载并核对 SHA-256，不包含在 EXE 中；内核模块临时加载，模块重启后清除。
- 声音桥只在 Windows 本机检测到匹配 USB 音频端点后开放，启动时才请求麦克风，挂断后自动停止。

报告漏洞时请删除全部真实 SIM/eSIM 标识、IMEI、激活码和短信正文。

## 请求和异常处理

- JSON 写入接口只接受对象；非法 JSON、`null`、数组和其他顶层类型返回 `400`。请求体上限为 20 KiB，按实际接收的字节数计算，超过时返回 `413` 并关闭该连接。分块传输的中文按完整 UTF-8 数据解码。
- 格式错误不会回显原始请求、激活码或短信正文；未预期异常返回统一 `500`，诊断日志仅记录错误类别或代码。
- AT 工具默认仅开放明确支持的只读查询。未列入的指令会被拒绝；换行、控制字符和分号拼接在高级模式下也不允许。短信、电话、套餐管理继续走各自受保护的专用接口。
- 不采用“全局捕获致命异常后仅打印日志并继续工作”的补丁。启动监听失败由 `startServer` 返回失败，PowerShell 子进程启动失败在操作边界处理。
- 串口和语音队列的恢复处理只影响内部队列尾部；原始失败仍传给调用者，后续任务不因前一项失败而永久阻塞。
- `innerHTML` 的动态文本和属性必须转义；不能仅根据出现次数判断存在注入漏洞。修改短信、eSIM 或通话模板时应同时检查动态字段和恶意输入测试。

## English

The desktop app listens locally by default. Enable LAN access only from the "Phones / tablets" dialog and only on a trusted LAN; reset the pairing password there if it may be exposed. Control API requests accept the password only in the `x-console-token` header, not as a URL query parameter. Twenty failed attempts from one source address within 60 seconds are throttled with HTTP `429`. Pairing QR codes and deep links contain the control password and must be treated as secrets. Never expose the console port publicly. Treat activation codes, ICCIDs, IMSIs, EIDs, IMEIs, SMS, and local USB backups as secrets. Destructive profile and modem actions can be irreversible. Bind WinUSB only to the verified QDC507 ADB child interface.
