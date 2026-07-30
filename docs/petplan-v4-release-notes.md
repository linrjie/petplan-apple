# PetPlan V4 正式发布说明

更新日期：2026-07-29

## 版本信息

- 版本号：`4.0.0`
- Android `versionCode`：`4`
- Release APK：`dist/android/PetPlan-v4-release.apk`
- 当前 Release APK SHA256：`0B9A6EA45C963211F61CACF1251E9B9B10B6FFE94CC2DC4F35CD71639CF42D54`
- 发布审计报告：`dist/android/PetPlan-v4-release-audit.json`
- 完成度审计报告：`dist/android/PetPlan-v4-completion-audit.json`

## 出厂定位

PetPlan V4 是本地优先的学习计划与课表提醒工具。本版本目标是稳定出厂，不引入账号、云同步、多人协作、社区或重型 AI 功能。

## 核心能力

- 今日页：集中展示今天任务、明天预览、每天任务、课程焦点、任务历史。
- 任务闭环：支持创建、编辑、删除、完成、重新待做、开始、延期、稍后提醒。
- 时间模型：继续使用 `plannedDate`、`plannedTime`、`repeatRule`，不重做任务时间结构。
- 每天任务：使用 `repeatRule = 'daily'`，当天完成后保持完成态，次日恢复待做。
- 课表导入：统一为文件导入，支持 `.xls`、`.xlsx`、`.html`、`.csv`、文字型 `.pdf` 进入预览，扫描型 PDF 提示改用图片识别。
- 通知提醒：创建、编辑、完成、延期、稍后提醒、恢复备份、清空数据时，旧提醒会取消，新提醒按当前数据重排。
- 计划系统：支持“目标 + 任务列表”的手动编排、编辑、删除、完成/恢复、关联已有任务和进度复盘；计划生成的子任务会保留 `sourcePlanId`，避免计划改名后误判为手动关联任务。
- 设置与数据治理：支持通知权限检查、V4 JSON 备份导出、备份恢复、清空本地数据、隐私说明和版本说明。

## 本地出厂检查

出厂前运行：

```powershell
npm run check:factory:v4
```

准备 Android 文件选择器课表样本：

```powershell
npm run prepare:android-course-fixture:v4
```

该命令会生成 `dist/android/PetPlan-v4-lingnan-gb18030-fixture.xls`，并在连接单台 Android 真机时推送到手机 `Download/PetPlan-v4-lingnan-gb18030-fixture.xls`。这个文件用于验证 Android 文件选择器和 GB18030 `.xls` 导入链路，不替代真实广东岭南原始课表的最终人工确认。

生成需求级完成度审计：

```powershell
npm run audit:completion:v4
```

该命令会输出 `dist/android/PetPlan-v4-completion-audit.json`，把 V4 的任务、今日页、课表、通知、计划、设置、视觉和发布证据逐项映射到当前文件与报告；需要真机人工确认的门槛会标为 `manual_pending`，不会被当成本地已完成项。

检查 Android 真机连接状态：

```powershell
npm run check:android-device:v4
npm run reconnect:android-device:v4
npm run wait:android-device:v4
```

该命令会输出 `dist/android/PetPlan-v4-android-device-state-report.txt`。只有状态为 `device` 时，才继续安装最新 Release APK；`offline` 可先运行 `npm run reconnect:android-device:v4` 尝试重连，`unauthorized` 可运行 `npm run wait:android-device:v4` 后在 60 秒内于手机端允许 USB 调试授权。

该命令会串联：

- TypeScript 类型检查
- V4 静态门禁
- GB18030 岭南课表导入回归
- Android 文件选择器课表样本生成
- 每天任务恢复规则回归
- 通知规则回归
- 计划关系规则回归
- UI 一致性检查
- 备份恢复规则回归
- Android 环境检查
- Android 真机连接状态报告
- 发布审计报告生成
- 完成度审计报告生成

说明：单独运行 `npm run check:android-env` 需要当前终端 Java 为 JDK 17+；`npm run check:factory:v4` 会自动使用已准备的临时 JDK 17。

## Android 出厂流程

构建 Release APK：

```powershell
npm run build:android:release:v4
```

安装到真机：

```powershell
npm run install:android:release:v4
```

安装脚本会同时校验版本号和已安装 APK SHA256。若普通 `adb install` 失败，脚本会自动尝试 `/data/local/tmp + pm install` fallback，并把两条路径的输出写入安装报告。若手机弹出安装确认，需要在手机端点允许。

启动烟测：

```powershell
npm run smoke:android:release:v4
```

时间保存烟测：

```powershell
npm run smoke:android:time:v4
npm run smoke:android:midnight:v4
```

课表导入选择器烟测：

```powershell
npm run smoke:android:course-import:v4
```

烟测脚本会先校验真机安装包 SHA256 是否等于本地最新 Release APK，避免旧包误通过。

## 当前已知门槛

- 历史发布审计曾记录 Android 真机 `V2203A` 安装包 SHA256 与当时 Release APK 一致：`FB908D85434D962F17AA3031490567C9D836675AECC95CA7A845D8BCC7101FDC`；当前完成审计仍需人工重新确认最新安装状态。
- 历史真机启动烟测曾显示 `com.petplan/.MainActivity` 处于前台且启动日志无崩溃关键字；当前完成审计仍需人工重新确认。
- 历史真机时间保存烟测曾覆盖 `20:30` 和 `00:00` 原生时间选择器保存与显示；当前完成审计仍需人工重新确认。
- 历史真机课表导入选择器烟测曾覆盖 `Download/PetPlan-v4-lingnan-gb18030-fixture.xls` 进入导入预览、识别 2 条候选课程且未出现 `Unknown encoding: gb18030`；当前完成审计仍需人工重新确认真实选择器和原始学校文件。
- 真实广东岭南原始 `.xls` 仍需通过 Android 系统文件选择器手动导入确认预览；当前自动烟测只证明同类 GB18030 HTML `.xls` 样本链路稳定。
- Android 通知实际触达仍受设备厂商策略影响，需要真机等待验证。
- OCR 图片课表和更多真实学校课表样本需要后续样本验证。

## 回滚与恢复

- 如需恢复用户数据，使用设置页的“恢复备份”，选择 PetPlan V4 JSON 文件。
- 恢复时会清理备份中的旧通知 ID，提醒会按当前设备重新安排。
- 如需重新开始，使用设置页“清空本地数据”，执行前会取消已安排提醒，并恢复初始本地数据。
