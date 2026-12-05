# iPhone / iPad 远程管理 v1.0.3（未签名测试版）

配合 Windows DJI 4G Assistant 使用。模块仍连接 Windows 电脑；iOS App 是远程配对客户端，不支持模块直插 iPhone 或 iPad 独立管理。

## 更新

- App 进入后台或非活跃状态时停止 Bonjour 局域网发现，回到前台后重新开始搜索。
- 不改变配对密码的 Keychain 保存方式、Windows 管理网页、模块操作和高风险操作确认。

## 验证范围

GitHub Actions 云端 Mac 流程会构建 iPhone/iPad 模拟器与未签名真机包，运行配对及恢复策略测试并生成配对页截图。未签名 IPA 必须由用户自行签名后安装。真机后台恢复、扫码、网络权限弹窗和实际模块操作仍需实机验证。

Windows 电脑必须保持运行，并与 iPhone/iPad 位于同一可信局域网。通话声音仍由 Windows 电脑处理。
