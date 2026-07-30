# PetPlan

PetPlan 是一款本地优先的学习计划与课程提醒应用。它把课程表、今日任务、计划执行、学习统计和陪伴伙伴放在一个简单的移动端工作流中，帮助用户把“知道要做什么”变成“今天完成了什么”。

本仓库是 PetPlan 的完整跨平台工程，也是 iPhone/TestFlight 发布准备仓库；Android V4 的源码、构建脚本和回归能力会继续保留。

## 项目展示

PetPlan 将每日执行、任务安排、课程导入和本地陪伴整合在一个轻量的移动端工作流中：

| 今日执行 | 任务与进度 |
| --- | --- |
| ![PetPlan 今日执行页面](petplan-device-home.png) | ![PetPlan 任务进度页面](petplan-brand-home.png) |

| 课程导入预览 | 课程与提醒体验 |
| --- | --- |
| ![PetPlan 课程导入预览](petplan-course-import-preview.png) | ![PetPlan 今日安排页面](petplan-course-cleanup-check.png) |

课程导入会先展示识别结果、冲突数量和可优化信息，用户确认后再写入本地课程表；任务与课程数据默认保存在设备本地。

## 产品特点

- **今日执行**：查看当天课程和任务，支持开始、完成、推迟、重新安排。
- **计划管理**：创建日计划、周计划和长期计划，并关联已有任务。
- **课表导入**：支持 `.xls`、`.xlsx`、`.html`、`.csv`、文字型 PDF 和图片 OCR；导入后可在课程页修正。
- **本地提醒**：课程和任务提醒由 Android、iOS 本地通知负责，不依赖云端账号。
- **学习统计**：记录任务完成情况、学习时长、连续执行和成就。
- **星绒伙伴**：蓝白星星兔「星绒」根据本地学习状态陪伴成长。
- **数据可控**：数据保存在设备本地，支持手动备份、恢复和清空。

## 技术栈

- Expo SDK 57
- React Native 0.86
- TypeScript
- React Navigation
- `expo-sqlite`
- `expo-notifications`
- `@react-native-ml-kit/text-recognition`
- `xlsx`、`read-excel-file`
- Hermes JavaScript 引擎

## 项目结构

```text
├── App.tsx                 # 应用入口和导航
├── src/
│   ├── screens/            # 今日、计划、课程、伙伴、我的
│   ├── components/         # 可复用界面组件
│   ├── context/            # 应用状态和数据操作
│   ├── lib/                # SQLite 与本地数据层
│   ├── services/           # 导入、通知、规则、统计
│   ├── types/              # 领域模型
│   └── utils/              # 日期等通用工具
├── assets/                 # 图标、启动图和伙伴资源
├── android/                # Android 原生工程与发布配置
├── ios/                    # 由 Expo prebuild/EAS 临时生成，不提交
├── scripts/                # 回归检查、构建和真机烟测脚本
└── docs/                   # 产品边界、发布和验收文档
```

## 本地运行

环境要求：Node.js 18+、npm、Android SDK 和 JDK 17。安装依赖：

```bash
npm install
npm run typecheck
npm run web
```

普通界面可以使用 Web 预览；通知、SQLite、系统文件选择器和 OCR 等原生能力需要 Android 或 iOS development build。

## iPhone / TestFlight

iOS V4 首版配置为：

- Bundle Identifier：`com.petplan`
- Version：`4.0.0`
- Build Number：`1`
- iPhone only：`supportsTablet: false`
- 最低 iOS：16.4（Expo SDK 57 要求，同时满足中文 OCR 模块的 iOS 15.5 下限）

安装依赖并执行本地准备检查：

```powershell
npm ci
npm run check:factory:apple:v4
npm run check:ios-prebuild:v4
```

Apple Developer 和 Expo 账号准备好后，先执行 `npx eas-cli init` 绑定 EAS 项目，再构建并上传 TestFlight：

```powershell
npm run build:ios:production:v4
npm run submit:ios:testflight:v4
```

Windows 上的 `check:ios-prebuild:v4` 会完成配置和原生依赖预检，但 Expo 不会在 Windows 生成 `ios/` 工程；真正的原生 prebuild 必须由 EAS 云构建证明。签名和 TestFlight 上传仍需要有效的 Apple Developer 账号。本仓库不会生成或提交伪造、未签名的 IPA。完整流程见 [`docs/ios-testflight-plan.md`](docs/ios-testflight-plan.md)，真机门槛见 [`docs/ios-testflight-acceptance.md`](docs/ios-testflight-acceptance.md)。

EAS 上传通过 `.easignore` 排除本地 `android/` 和生成的 `ios/`，云端使用 Continuous Native Generation；仓库中的 Android 原生工程继续用于现有本地 APK 构建和真机回归。

## Android 构建

准备 JDK 17 和 Android 环境后运行：

```powershell
npm run check:android-env
npm run build:android:release:v4
```

当前 Release APK 为 `arm64-v8a` 架构，并启用了原生库与 JavaScript bundle 压缩。APK 会生成到 `dist/android/`，该目录默认不提交到 GitHub。

连接并授权 Android 真机后，可继续运行：

```powershell
npm run install:android:release:v4
npm run smoke:android:release:v4
npm run smoke:android:time:v4
npm run smoke:android:course-import:v4
```

## 检查命令

提交前建议至少运行：

```powershell
npm run typecheck
npm run check:factory-local:v4
npm run check:release-docs:v4
```

`check:factory-local:v4` 会覆盖 TypeScript、课程导入、任务规则、通知规则、计划关系、备份恢复、旧数据兼容、UI 一致性和 Android 环境检查。真机通知、锁屏显示、文件选择器和 OCR 识别仍需要实际设备验收。

## 数据与安全边界

- PetPlan 默认不接入账号、云同步或远程 AI 服务。
- 课程、任务、计划、反馈和伙伴状态保存在本地 SQLite；Web 预览使用浏览器本地存储。
- 应用不在源码中保存 API 密钥、密码或令牌。
- Android release 禁止系统自动备份应用数据；用户需要通过应用内备份功能主动导出数据。
- 导入课程文件限制为 10 MB，备份文件限制为 5 MB，以降低恶意文件造成的内存和解析压力。
- `xlsx` 上游依赖目前仍存在无修复版本的安全公告，因此导入文件大小和来源应保持可控。

## 当前状态

Android V4 的安装、时间保存和课程导入已经完成目标真机烟测。iOS 本地配置和预构建检查可以在 Windows 完成，但 TestFlight 发布仍需 Apple Developer 账号、EAS 云构建和 iPhone 真机验收。

Android 后续发布仍需确认：

1. Release APK 安装和 SHA256 对比；
2. 通知栏、锁屏和不同厂商的通知策略；
3. 真实课表文件选择与导入；
4. OCR 图片识别和课程页修正；
5. 备份恢复后的提醒重排。

详细边界见 [`docs/`](docs/)、[`docs/petplan-v4-current-boundary.md`](docs/petplan-v4-current-boundary.md) 和 [`docs/petplan-v4-manual-acceptance.md`](docs/petplan-v4-manual-acceptance.md)。

## License

Private — All rights reserved.
