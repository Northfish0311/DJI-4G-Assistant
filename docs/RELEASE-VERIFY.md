# 发布包校验与签名

## 普通用户

从本仓库 Releases 下载安装包和同一版本的 `SHA256SUMS.txt`。在下载目录运行：

```powershell
Get-FileHash .\DJI-4G-Assistant-Setup-版本号-x64.exe -Algorithm SHA256
```

将结果与清单中对应文件比较。哈希相同只能证明与清单一致；若攻击者同时替换两者，单靠哈希无法证明来源。

若该版本还提供 `SHA256SUMS.txt.minisig`，可安装 minisign 后使用可信来源取得的仓库公钥验证清单：

```text
minisign -Vm SHA256SUMS.txt -x SHA256SUMS.txt.minisig -p minisign.pub
```

签名验证通过后仍须核对安装包 SHA256。公钥应从独立可信的仓库修订或维护者渠道确认；不要直接信任陌生附件中的公钥。此签名不等于 Windows Authenticode 代码签名，不能消除 SmartScreen 提示。

## 维护者启用可选签名

工作流在未设置 `MINISIGN_SECRET_KEY_B64` 时只发布哈希。启用前由维护者自行在安全环境生成 minisign 密钥对，公钥提交为 `docs/minisign.pub`，私钥不得提交到仓库。CI 使用无交互密码的私钥，因此须限制 Secret 和仓库写入权限，并安全保管离线备份。

将私钥文件的 Base64 内容存入仓库 Actions Secret `MINISIGN_SECRET_KEY_B64`，不要粘贴到日志或公开记录。发布时工作流先签名并用仓库公钥验证；密钥不匹配会阻止发布。尚未配置密钥时不会生成签名。

例如，在已安装 minisign 的可信 Windows 环境中，维护者可在仓库根目录运行：

```powershell
minisign -G -W -p .\docs\minisign.pub -s "$env:USERPROFILE\minisign.key"
```

`-W` 生成无密码私钥，供 CI 非交互签名。生成后先妥善保管私钥，再通过 GitHub 仓库 Settings → Secrets and variables → Actions 添加上述 Secret。只提交公钥；不要上传私钥或 Base64 内容。泄露时应撤销旧 Secret、轮换密钥，并通过可信渠道通知用户新公钥。

升级或回退前退出助手；备份需要保留的本地设置。不要同时运行两个版本，以免争用串口。软件升级不应自动修改模块配置；如果版本涉及设置迁移，先阅读对应发布说明。
