# PetPlan V4 Manual Acceptance

Updated: 2026-07-28

This checklist is for the user-run real-device pass. It is intentionally not executed by `npm run check:factory-local:v4`.

## Before Starting

- Run `npm run check:factory-local:v4` and confirm it passes.
- Use an Android development or release build that matches the current local APK.
- Keep this checklist separate from local checks: local checks prove code paths and fixtures; this pass proves real Android behavior.

## Task Time And Reminder Checks

- Create a task for today with no time.
  - Expected: `plannedTime` is saved as `null`.
  - Expected: no system reminder is scheduled for that task.
- Create a task for today with a normal time, for example `20:30`.
  - Expected: Android native time picker opens.
  - Expected: Today page shows `20:30` after save.
  - Expected: system notification appears in notification shade and on lock screen at the scheduled time.
- Create a task with `00:00`.
  - Expected: Android native time picker saves `00:00`.
  - Expected: Today page shows `00:00`.
  - Expected: reminder behavior matches the task reminder setting.
- Edit a task time.
  - Expected: old reminder is canceled.
  - Expected: new reminder is scheduled from current task data.
- Complete, restore to todo, delete, and defer a timed task.
  - Expected: reminders are canceled before rescheduling or removal.
  - Expected: no stale notification remains for completed or deleted tasks.

## Plan And Today Sync

- Create a plan named `导数`.
- Add at least two manual child tasks.
  - One child task should use today's date.
  - One child task should use another date.
  - One timed child task should turn its task reminder off.
- Save the plan.
  - Expected: each child becomes a real task titled `导数-内容`.
  - Expected: the child with task reminder off stays related to the plan but does not schedule a system reminder.
  - Expected: the today-dated child appears on Today.
  - Expected: Today card shows `来自：导数`.
- Complete, defer, restore, and delete the today child task from Today.
  - Expected: plan progress changes in real time.
  - Expected: deferred task stays related to the original plan.
  - Expected: deleted task is removed from the plan relationship.

## File Import

- Use `文件导入` with a real `.xls` or `.xlsx` timetable.
  - Expected: result enters preview first.
  - Expected: nothing is written to the timetable before final confirmation.
- Use the Guangdong Lingnan GB18030 `.xls` sample or original school export.
  - Expected: no `Unknown encoding: gb18030` error.
  - Expected: candidates appear in preview.
- Use `.csv` and text-based `.pdf` samples.
  - Expected: candidates appear in preview.
- Use a scanned/image-only PDF.
  - Expected: app clearly tells the user to use image recognition.

## Image Recognition

- Pick a real timetable screenshot through image recognition.
  - Expected: confirmation panel opens.
  - Expected: original image thumbnail is visible.
  - Expected: OCR text summary is visible.
  - Expected: each candidate starts as `待确认`.
- Try final import with pending or incomplete candidates.
  - Expected: import is blocked.
- Confirm a complete candidate.
  - Expected: status changes to `已确认`.
- Edit a candidate and save.
  - Expected: status changes to `已确认`.
- Delete an incorrect candidate.
  - Expected: candidate disappears from preview and is not imported.
- Final import only after all remaining candidates are complete and confirmed.
  - Expected: imported courses appear in timetable.

## Final Result

- Mark `releaseReady` as complete only after all required real-device items above are verified.
- Until then, `dist/android/PetPlan-v4-completion-audit.json` should keep `releaseReady: false`.
