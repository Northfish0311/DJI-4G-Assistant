# 大疆 4G 助手 2.0.2 · Windows 64 位

先退出旧版。[安装版（推荐）](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v2.0.2/DJI-4G-Assistant-Setup-2.0.2-x64.exe) 与[免安装版](https://github.com/Northfish0311/DJI-4G-Assistant/releases/download/v2.0.2/DJI-4G-Assistant-Portable-2.0.2-x64.exe) 二选一，功能相同。

## 这版改了什么

### 更严格的「通话空闲」检查

2.0.1 的操作前检查只看 `AT+CLCC` 和 `AT+CPAS` 能不能读。现在要求 **`AT+CPAS` 明确返回 0（就绪）** 才放行：

- `+CPAS` 1–5（不可用、未知、响铃、通话中、休眠）→ `CALL_ACTIVE`
- `AT+CPAS` 缺失、回复不对或没有成功确认 → `CALL_STATUS_UNAVAILABLE`
- 拨号时如果被拦截，通话页会显示专门的提示（「模块正在振铃或通话，请先结束通话」/「无法确认模块已空闲」），不再是底层的 modem 文案
- IMS 开关、USB 语音设置等线路现在也会附带 `AT+CPAS` 检查；被拦截时返回 409

### 发布流程

- 构建与发布拆成两个 job：Windows 构建完成后由 Linux job 发布
- 新增**可选的 minisign 签名**：配置了 `MINISIGN_SECRET_KEY_B64` Secret 且仓库里有 `docs/minisign.pub` 时，会对 `SHA256SUMS.txt` 签名并上传 `SHA256SUMS.txt.minisig`；**没配密钥时照旧只发布 SHA256SUMS**（本版就是这种情况）
- 新增校验文档 `docs/RELEASE-VERIFY.md`

### 文档

新增 `docs/ARCHITECTURE.md`（架构与数据流）、`docs/TROUBLESHOOTING.md`（常见问题排查）、`docs/RELEASE-TEMPLATE.md`（发布说明模板）、`docs/手机端-可借鉴点.md`（仅设计记录，未实现）。README 加了链接。

## 升级 / 回退注意

先退出正在运行的助手再升级，避免两个版本同时占用串口。本版不涉及本地设置迁移。不要为升级自动修改模块、SIM 或 eSIM 配置。

## 验证方式

- `npm run check`：35 个 JS 文件，0 错误
- 全量测试 **377 项，376 通过**；唯一失败是 Tauri 实验目录的 sandbox 删除测试（环境问题）
- 新增：`callIdleFailure` 要求 CPAS 明确为 0 的用例；拨号被拦截不发 `ATD`；通话页被拦截时显示专门提示的 UI 用例
- 新工作流 YAML 已解析校验（`windows` → `publish`，publish 有 `contents: write`）

## 验证边界

**minisign 的实际签名步骤没有跑过**（当前未配置私钥/公钥，走的是无签名分支）。**没有在真机上实际制造通话来验证新的拦截**，靠单元测试覆盖。同样未做手机真机扫码配对、回执核对。

Edge 或 Windows 可能提示文件不常见。请只从本仓库 Releases 下载；下载后可用发布页的 `SHA256SUMS.txt` 校验。
