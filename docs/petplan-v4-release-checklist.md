# PetPlan V4 正式定稿验收清单

更新日期：2026-07-29

## 出厂范围

- 保留本地优先定位，不加入账号、云同步、社区或重型 AI。
- 保留现有任务时间模型：新任务时间只写入 `plannedTime`，旧 `time/reminderTime` 字段仅用于历史数据迁移兼容。
- 重点完成任务、计划、课表导入、通知、设置与数据治理的核心闭环。
- 正式版本标识为 `4.0.0`，Android `versionCode` 为 `4`。

## 已收口能力

- 今日页：新增、编辑、删除、完成、重新待做、开始、延期、稍后提醒、明天预览、任务历史。
- 每天任务：继续使用 `repeatRule = 'daily'`，每天显示，完成后次日恢复待做。
- 无时间任务：`plannedTime = null` 时数据层会关闭提醒配置，并且通知层不会安排提醒。
- 通知：创建、编辑、完成、延期、稍后提醒、删除、恢复备份和清空数据时会取消旧提醒并重排当前提醒。
- 通知规则：`plannedTime = null`、已完成任务不会进入提醒计划；普通任务只安排未来一次性提醒；每天任务安排每日提醒。
- 计划页：新增计划、手动编排任务列表、编辑计划、完成/恢复计划、删除计划、重新关联已有任务、查看关联任务进度。
- 计划关系：计划进度按现有关联任务实时计算，缺失任务不会撑高总数，删除任务会同步清理计划关联；计划生成的子任务会保留 `sourcePlanId`，计划改名后仍能继续作为原计划子任务编辑。
- 课表导入：统一为文件导入，支持 `.xls`、`.xlsx`、`.html`、`.csv`、文字型 `.pdf` 进入预览，扫描型 PDF 提示改用图片识别。
- 设置页：显示本机数据统计，支持通知权限检查、导出 V4 JSON 备份、恢复备份、清空本地数据、隐私与版本说明。
- 备份恢复：只接受 V4 备份结构，恢复时清理旧通知 ID，恢复后由当前设备重新安排提醒。
- 旧数据兼容：旧课程缺少导入来源字段时会补默认值；旧任务会从 `date/time/reminderTime` 兼容到 `plannedDate/plannedTime`。

## 真机验收

- Android 真机新增今天、明天、每天任务，确认今日页和明天预览显示正确。
- 选择 `20:30`、`00:00`、不选时间三种任务，确认保存值和提醒行为正确。
- 完成每天任务后当天显示已完成，第二天打开后恢复待做。
- 编辑任务时间、日期、提醒分钟后，确认旧提醒取消，新提醒重排。
- 删除任务、删除计划、清空数据前确认弹窗正常出现。
- 导出备份后恢复，确认课程、任务、计划、反馈和设置回到备份状态。
- 选择广东岭南 `.xls` 课表，确认不出现 `Unknown encoding: gb18030`，能进入导入预览。

## 已验证

- `npm run typecheck` 通过。
- `npm run check:v4` 通过。
- `npm run check:v4` 已覆盖岭南 HTML 课表解析样例和 GB18030 解码路径静态检查。
- `npm run check:v4` 已覆盖稍后提醒会取消旧任务提醒并安排新的 `task-snooze` 通知路径。
- `npm run check:v4` 已覆盖设置页通知权限检查、导出失败、恢复失败和清空失败反馈。
- `npm run check:course-import:v4` 通过，已用现场生成的 GB18030 编码岭南 HTML `.xls` 字节样本验证解码和解析链路。
- `npm run prepare:android-course-fixture:v4` 已加入 Android 文件选择器课表样本准备入口，会生成 `dist/android/PetPlan-v4-lingnan-gb18030-fixture.xls`，并在连接单台 Android 真机时推送到手机 `Download/PetPlan-v4-lingnan-gb18030-fixture.xls`。
- `npm run check:task-rules:v4` 通过，已覆盖每天任务次日恢复待做、普通明天任务不在今天显示、`plannedTime = null` 自动关闭提醒。
- `npm run check:notification-rules:v4` 通过，已覆盖无时间任务不排提醒、完成任务不排提醒、普通任务未来一次性提醒、每天任务每日提醒和 `00:00` 边界。
- `npm run check:plan-rules:v4` 通过，已覆盖计划进度、缺失任务过滤、删除任务后的计划关联清理，以及计划改名后通过 `sourcePlanId` 继续识别生成子任务。
- `npm run check:legacy:v4` 通过，已覆盖旧课程默认字段、旧任务时间字段兼容、无时间旧任务关闭提醒。
- `npm run check:ui:v4` 通过，已覆盖核心页面共享主题、空状态、导入预览、键盘避让和设置说明入口。
- `npm run check:backup-rules:v4` 通过，已覆盖 V4 备份格式校验、恢复课程/任务时清理旧通知 ID、无时间任务恢复后关闭提醒。
- `npm run check:android-env` 已加入 Android 出厂环境检查；使用临时 JDK 17 可通过，当前仅提示未连接 Android 设备。
- `npm run check:android-device:v4` 已加入 Android 真机连接状态检查；`npm run reconnect:android-device:v4` 可尝试自动恢复 `offline` 连接；`npm run wait:android-device:v4` 可等待手机端 USB 调试授权。当前完成审计不把历史设备报告当作本轮验收通过证据。
- `npm run check:factory-local:v4` 通过，已串联类型检查、V4 静态门禁、课表导入、Android 文件选择器课表样本准备、每天任务、通知规则、计划关系、旧数据兼容、UI 一致性、备份恢复和 Android 环境检查；`npm run check:factory:v4` 留给真机验收阶段运行。
- `npm run audit:release:v4` 已生成结构化发布审计报告：`dist/android/PetPlan-v4-release-audit.json`。
- `npm run audit:completion:v4` 已生成需求级完成度审计报告：`dist/android/PetPlan-v4-completion-audit.json`；本地可证明需求已通过，真实 `.xls`、通知触达、OCR 和更多学校样本继续标记为人工门槛。
- V4 正式发布说明已生成：`docs/petplan-v4-release-notes.md`，并已纳入发布审计。
- `npm run check:release-docs:v4` 通过，已确认发布说明、验收清单、审计报告中的当前 Release APK SHA256 保持一致。
- 发布审计报告当前记录 `installedMatchesRelease = false`，表示新 Release APK 尚未由人工安装到真机；当前完成审计仍以 `releaseReady: false` 为准，直到真实文件选择器、通知触达、锁屏可见和 OCR 真图样本完成验收。
- `android/gradlew.bat --version` 可运行，当前 Gradle 为 9.3.1。
- 已用 Adoptium Temurin JDK 17.0.19 在临时目录验证 `npm run check:android-env` 可通过；当前仅提示未连接 Android 设备。
- 已创建 ASCII 构建副本 `C:\Users\ADMIN\petplan-v4-build-copy` 并验证 `npm ci` 可复现安装依赖。
- 已在 ASCII 构建副本中使用临时 JDK 17 成功执行 `android\gradlew.bat :app:assembleDebug --console=plain`。
- Debug APK 已生成：`C:\Users\ADMIN\petplan-v4-build-copy\android\app\build\outputs\apk\debug\app-debug.apk`。
- 项目内 Debug APK 已生成：`dist/android/PetPlan-v4-debug.apk`。
- Debug APK 元数据为 `applicationId = com.petplan`、`versionCode = 4`、`versionName = 4.0.0`。
- Debug APK SHA256：`B3AB78FC63D20AF6B6923194C02E575E8A8BF3679BB21419DE356BFA3D973DAC`。
- `npm run build:android:debug:v4` 可从 ASCII 构建副本复现 Debug APK 并复制回项目 `dist/android`。
- Release APK 已生成：`dist/android/PetPlan-v4-release.apk`。
- Release APK 元数据为 `applicationId = com.petplan`、`variantName = release`、`versionCode = 4`、`versionName = 4.0.0`。
- Release APK 已在安全权限收敛、错误信息脱敏、课程导入文件大小限制、APK 原生库与 JS bundle 压缩、关闭未使用 GIF 支持、课程导入门禁、任务规则、通知规则、计划关系规则、备份恢复规则和旧数据兼容规则收口后重新生成，当前 SHA256：`0B9A6EA45C963211F61CACF1251E9B9B10B6FFE94CC2DC4F35CD71639CF42D54`。
- Release APK 当前大小：`23,766,424` bytes；ABI 列表：`arm64-v8a`。相比上一版减少约 24.9 MB。
- `npm run build:android:release:v4` 可从 ASCII 构建副本复现 Release APK 并复制回项目 `dist/android`。
- `npm run install:android:release:v4` 已加入真机安装入口，并已升级为同时校验版本号和已安装 APK SHA256。
- `npm run install:android:release:v4` 在普通 `adb install` 失败后会自动尝试 `/data/local/tmp + pm install` fallback，并把两条安装路径的原始输出写入安装报告。
- `npm run smoke:android:release:v4` 和 `npm run smoke:android:time:v4` 已加入已安装 APK SHA256 前置校验，避免旧包误通过最新包验收。
- 历史安装报告显示 Android 真机 `V2203A` 曾安装 Release APK，系统识别 `com.petplan` 为 `versionCode = 4`、`versionName = 4.0.0`，已安装 APK SHA256 为 `FB908D85434D962F17AA3031490567C9D836675AECC95CA7A845D8BCC7101FDC`。
- 历史安装报告显示 `adb install` 输出 `Success`，目标 APK 哈希和当时已安装哈希一致；本轮仍需重新由人工验收确认最新安装状态。
- 已验证新版烟测保护生效：当真机安装包 SHA256 仍为 `6116CFA25962DA90FFA1CDAD16BCF024F5FED50D47C23D9E2436596E8819EA88`、本地 Release APK SHA256 不一致时，`npm run smoke:android:release:v4` 会拒绝继续验收。
- 历史 `npm run smoke:android:release:v4` 报告显示 `com.petplan/.MainActivity` 处于前台 `mResumed=true`，且启动日志无崩溃关键字；当前完成审计仍需人工重新确认。
- 历史真机启动烟测报告路径：`dist/android/PetPlan-v4-release-device-smoke-report.txt`。
- 历史真机首屏截图路径：`dist/android/PetPlan-v4-release-device-home.png`。
- 历史真机任务业务流报告覆盖新增无时间任务、键盘弹出时保存按钮可见、保存后今日任务数增加、完成任务、重新待做；当前完成审计仍需人工重新确认。
- 历史真机任务业务流报告路径：`dist/android/PetPlan-v4-release-device-task-flow-report.txt`。
- 历史真机任务业务流截图路径：`dist/android/PetPlan-v4-release-device-task-flow.png`。
- 历史真机编辑/延期/删除报告覆盖编辑任务、保存修改、延期到明天、删除确认弹窗；当前完成审计仍需人工重新确认。
- 历史真机编辑/延期/删除确认报告路径：`dist/android/PetPlan-v4-release-device-edit-defer-delete-report.txt`。
- 历史真机编辑/延期/删除确认截图路径：`dist/android/PetPlan-v4-release-device-edit-defer-delete.png`。
- 历史真机时间选择器报告显示原生时间选择器可打开，并且选择确认后 `19:00` 可回填到任务弹窗；当前完成审计仍需人工重新确认。
- 历史真机时间选择器报告路径：`dist/android/PetPlan-v4-release-device-timepicker-report.txt`。
- 历史真机精确时间报告显示原生时间选择器保存精确值 `20:30`，保存后今日页显示 `V4Exact2030` 和 `20:30`；当前完成审计仍需人工重新确认。
- 历史真机精确时间保存报告路径：`dist/android/PetPlan-v4-release-device-time-save-report.txt`。
- `npm run smoke:android:time:v4` 已加入真机精确时间保存验收入口。
- 历史真机午夜时间报告显示原生时间选择器保存边界值 `00:00`，保存后今日页显示 `V4Exact0000` 和 `00:00`；当前完成审计仍需人工重新确认。
- 历史真机午夜时间保存报告路径：`dist/android/PetPlan-v4-release-device-time-save-0000-report.txt`。
- `npm run smoke:android:midnight:v4` 已加入真机午夜时间保存验收入口。
- 历史真机文件选择器报告显示样本 `Download/PetPlan-v4-lingnan-gb18030-fixture.xls` 可进入导入预览，识别 2 条候选课程，且未出现 `Unknown encoding: gb18030`；当前完成审计仍需人工重新确认真实选择器和原始学校文件。
- 历史真机课表导入选择器报告路径：`dist/android/PetPlan-v4-release-device-course-import-report.txt`。
- 历史真机课表导入预览截图路径：`dist/android/PetPlan-v4-release-device-course-preview.png`。
- `npm run smoke:android:course-import:v4` 已加入真机课表导入选择器验收入口。
- Web 预览 `http://localhost:19006` 返回 200。
- Web 首页可渲染，控制台 0 个错误。

## 仍需真机确认

- 当前环境存在 `C:\Users\ADMIN\AppData\Local\Android\Sdk\platform-tools\adb.exe`；历史报告曾记录 Android 真机 `V2203A` 可通过 ADB 访问并完成当时 Release 安装与烟测，当前完成审计仍需人工重新确认最新安装和烟测状态。
- 系统默认 Java 仍为 JDK 11；使用临时 JDK 17 可通过 Android 环境检查。
- 单独运行 `npm run check:android-env` 会因系统默认 Java 11 失败；`npm run check:factory:v4` 会自动使用临时 JDK 17 并通过 Android 环境检查。
- Debug 构建过程中存在非阻塞警告：Android SDK XML 版本提示、`NODE_ENV` 未指定时 Expo CLI 使用默认环境、部分原生依赖使用过时 API。
- Android 真机手动通过系统文件选择器选择广东岭南原始 `.xls` 课表，并确认能进入导入预览。
- Android 真机已用 `Download/PetPlan-v4-lingnan-gb18030-fixture.xls` 验证文件选择器和 GB18030 导入预览链路；该样本不替代广东岭南原始 `.xls` 的最终人工验收。
- Android 系统通知是否按设备厂商策略准时触达。
- OCR 图片课表识别在开发构建里的稳定性。
- 多个真实学校课表样本的解析准确率。
