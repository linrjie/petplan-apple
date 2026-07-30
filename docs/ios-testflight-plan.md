# PetPlan V4 iOS / TestFlight 发布计划

## 当前边界

PetPlan 使用 Expo SDK 57、React Native、TypeScript 和本地 SQLite。iOS 版本与 Android 共用课程、任务、计划、备份和提醒数据模型，不单独维护另一套业务代码。

当前已完成：

- iOS Bundle Identifier：`com.petplan`
- Version：`4.0.0`
- Build Number：`1`
- `supportsTablet: false`
- iOS 16.4 最低版本
- EAS development、preview、production 和 submit profile
- iOS 原生时间选择器
- iOS 通知权限请求
- SQLite、通知、图片选择和 OCR 原生依赖预检

当前未完成且不能用本地静态检查替代：

- Apple Developer 账号与 App Store Connect 应用
- EAS 项目绑定和 Apple 签名
- EAS iOS 云构建
- TestFlight 上传
- iPhone 上的通知、SQLite、OCR 和升级验收

## 为什么最低版本是 iOS 16.4

`@react-native-ml-kit/text-recognition` 的 iOS Pod 明确要求 iOS 15.5，并包含中文识别模型；当前 Expo SDK 57 的构建属性插件要求至少 iOS 16.4。项目因此把 deployment target 固定为 16.4，同时满足两者并避免 Expo 配置解析或 CocoaPods 失败。

## 账号准备

需要：

1. 有效的 Expo 账号；
2. 有效的 Apple Developer Program 会员；
3. App Store Connect 中可创建应用的权限；
4. `com.petplan` 尚未被目标 Apple 团队占用。

如果 `com.petplan` 无法注册，应在第一次 Apple 签名构建前统一修改 Bundle Identifier。已经上传 TestFlight 后，不再随意更换。

证书、Provisioning Profile、Apple 登录凭据和 App Store Connect 密钥不得提交到 Git。

## 本地准备

```powershell
npm ci
npm run check:factory:apple:v4
npm run check:ios-prebuild:v4
```

`check:ios:v4` 检查 Expo/EAS 配置、iPhone-only 策略、SQLite 初始化源码、iOS 通知权限、系统时间选择器和 OCR Pod。

`check:ios-bundle:v4` 使用 Metro/Hermes 生成 iOS JavaScript bundle，验证 iOS 平台入口和依赖能够完成打包。输出位于被 Git 忽略的 `dist/ios-export/`，它不是 IPA。

`check:ios-prebuild:v4` 是平台感知门槛：

- Windows：执行配置和原生依赖预检，并明确提示真正的 iOS prebuild 等待 EAS 云构建；
- macOS/Linux：额外生成被 Git 忽略的临时 `ios/` 工程；
- 两种情况都不会生成可安装 IPA。

仓库保留 Android 原生工程用于已有 APK 构建和回归。`.easignore` 在云构建上传时排除 `/android` 和 `/ios`，因此 EAS 会根据 `app.json` 和 config plugins 重新生成原生工程。这样 iOS Bundle Identifier、最低系统版本、权限说明和插件配置才能进入实际 Xcode 工程。

## 绑定 EAS

账号准备好后：

```powershell
npx eas-cli login
npx eas-cli init
npx eas-cli whoami
```

`eas init` 会把实际 EAS `projectId` 写入 Expo 配置。只提交项目 ID，不提交令牌或 Apple 凭据。

## 构建与上传

内部设备构建：

```powershell
npm run build:ios:preview:v4
```

TestFlight production 构建：

```powershell
npm run build:ios:production:v4
```

上传最近选择的 production 构建：

```powershell
npm run submit:ios:testflight:v4
```

EAS 首次构建会要求选择 Apple 团队并创建或复用签名材料。构建成功只证明安装包生成，不等于 TestFlight 或真机验收通过。

## 版本策略

- 首次 TestFlight：Version `4.0.0`，Build Number `1`
- 同一版本修复重传：保持 `4.0.0`，递增 Build Number
- 对外缺陷修复：例如 Version `4.0.1`
- 新功能版本：例如 Version `4.1.0`

App Store Connect 不接受同一 Version 下重复的 Build Number。

## 原生能力边界

### SQLite

- 原生数据库名为 `petplan.db`
- 首次启动创建课程、任务、计划、设置等表
- Web 预览使用浏览器存储，不能作为 iOS SQLite 验收证据
- 中文课程名、教师、地点和备份恢复必须在 iPhone 上验证

### 通知

- iOS 请求声音和横幅权限
- Android 通知渠道只在 Android 创建
- 修改和删除任务时沿用现有的“取消旧通知后重排”流程
- iOS 不承诺 Android 闹钟、通知渠道或锁屏可见性完全一致

### OCR

- OCR 使用带 iOS Pod 的原生 ML Kit 模块
- React Native Directory 暂未标记该包已测试新架构，因此 Expo Doctor 对它使用定点例外
- 项目预检仍强制检查 iOS 源码、Podspec、中文模型和最低系统版本，不能用 Doctor 例外替代这些检查
- 中文模型会增加安装包体积
- Expo Go 不能作为 OCR 验收环境，必须使用 development/preview/production 原生构建
- OCR 构建失败时不得移除功能后宣称通过，应保留日志并处理 Pod 或 deployment target 问题

## Issue 记录

目标 GitHub 仓库当前限制创建 Issue，因此本文件和 `ios-testflight-acceptance.md` 暂时作为权威待办。仓库开放 Issue 后，可按“账号与签名、EAS 构建、TestFlight、iPhone 验收”拆分迁移，未实际创建前不声称已有 Issue。
