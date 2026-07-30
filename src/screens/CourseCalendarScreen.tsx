import { useMemo, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { FileSpreadsheet, Image as ImageIcon, Pencil, Plus, Trash2, Upload } from 'lucide-react-native';

import { CourseFormModal } from '../components/CourseFormModal';
import { weekDays } from '../constants/course';
import { theme } from '../constants/theme';
import { createEmptyCourse, useAppData } from '../context/AppContext';
import {
  courseImportOptimizationCount,
  courseImportBlockReason,
  createImportBatchId,
  courseSectionLabel,
  draftIsComplete,
  draftIsConfirmed,
  draftToCourse,
  pickAndParseFileCourses,
  pickAndParseImageCourses,
  removeDraftsById,
  updateDraftFromEditedCourse,
  weekDayLabel,
} from '../services/courseImport';
import { normalizeCourseTimeRange } from '../services/courseRules';
import type { Course, CourseImportDraft } from '../types/models';
import { addDays, formatDateKey, formatMonthTitle, getWeekDates, getWeekDay, startOfWeek } from '../utils/date';

const rowHeight = 78;
const dayColumnWidth = 116;
type DraftFilter = 'all' | 'conflict' | 'duplicate' | 'incomplete';

function toggleId(list: string[], id: string) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

function draftGroupKey(draft: CourseImportDraft) {
  return `${draft.weekDay ?? 0}-${draft.startSection ?? 0}-${draft.endSection ?? 0}`;
}

function draftGroupTitle(draft: CourseImportDraft) {
  const day = draft.weekDay ? `周${weekDayLabel(draft.weekDay)}` : '星期待确认';
  const section =
    draft.startSection && draft.endSection ? `第 ${draft.startSection}-${draft.endSection} 节` : '节次待确认';
  return `${day} · ${section}`;
}

function draftIdentity(draft: CourseImportDraft) {
  return [
    draft.name.trim(),
    draft.weekDay ?? '?',
    draft.startSection ?? '?',
    draft.endSection ?? '?',
    draft.location?.trim() ?? '',
  ].join('|');
}

function draftHasConflict(draft: CourseImportDraft, drafts: CourseImportDraft[]) {
  if (!draft.weekDay || !draft.startSection || !draft.endSection) {
    return false;
  }
  return drafts.filter((item) => draftGroupKey(item) === draftGroupKey(draft)).length > 1;
}

function draftIsDuplicate(draft: CourseImportDraft, drafts: CourseImportDraft[]) {
  if (!draft.name.trim()) {
    return false;
  }
  return drafts.filter((item) => draftIdentity(item) === draftIdentity(draft)).length > 1;
}

export function CourseCalendarScreen() {
  const { courses, upsertCourse, removeCourse, importCourses, scheduleProfile, updateSectionTime } = useAppData();
  const { width } = useWindowDimensions();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<CourseImportDraft[] | null>(null);
  const [cellCourses, setCellCourses] = useState<{ title: string; courses: Course[] } | null>(null);
  const [editingSection, setEditingSection] = useState<number | null>(null);
  const [sectionStart, setSectionStart] = useState('');
  const [sectionEnd, setSectionEnd] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [activeDraftActionId, setActiveDraftActionId] = useState<string | null>(null);
  const [activeCourseActionId, setActiveCourseActionId] = useState<string | null>(null);
  const [draftMultiSelectMode, setDraftMultiSelectMode] = useState(false);
  const [courseMultiSelectMode, setCourseMultiSelectMode] = useState(false);
  const [draftFilter, setDraftFilter] = useState<DraftFilter>('all');
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const scheduleSections = scheduleProfile.sections;
  const compactTimetable = width < 430;
  const tableRowHeight = compactTimetable ? 70 : rowHeight;
  const tableDayColumnWidth = compactTimetable ? 86 : dayColumnWidth;
  const timeColumnWidth = compactTimetable ? 58 : 74;

  const weekDates = getWeekDates(selectedDate);
  const selectedWeekDay = getWeekDay(selectedDate);
  const selectedDayCourses = useMemo(
    () => courses.filter((course) => course.weekDay === selectedWeekDay).sort((a, b) => a.startSection - b.startSection),
    [courses, selectedWeekDay]
  );
  const selectedCellCourseCount = cellCourses?.courses.filter((course) => selectedCourseIds.includes(course.id)).length ?? 0;

  function openDraftEditor(draft: CourseImportDraft) {
    setEditingDraftId(draft.id);
    setEditingCourse(draftToCourse(draft, scheduleSections));
  }

  function openSectionEditor(section: number) {
    const time = scheduleSections.find((item) => item.section === section);
    if (!time) {
      return;
    }
    setEditingSection(section);
    setSectionStart(time.startTime);
    setSectionEnd(time.endTime);
  }

  async function saveSectionTime() {
    if (!editingSection) {
      return;
    }
    const timeRange = normalizeCourseTimeRange(sectionStart, sectionEnd);
    if (!timeRange) {
      Alert.alert('节次时间不正确', '请按 HH:mm 填写真实时间，并确保结束时间晚于开始时间。');
      return;
    }

    await updateSectionTime(editingSection, timeRange.startTime, timeRange.endTime);
    setEditingSection(null);
  }

  async function deleteCourseFromCell(courseId: string) {
    setActiveCourseActionId(null);
    setSelectedCourseIds([]);
    setCourseMultiSelectMode(false);
    setCellCourses(null);
    await removeCourse(courseId);
  }

  async function deleteSelectedCoursesFromCell() {
    const idsToDelete = cellCourses?.courses.filter((course) => selectedCourseIds.includes(course.id)).map((course) => course.id) ?? [];
    if (!idsToDelete.length) {
      return;
    }

    setActiveCourseActionId(null);
    setSelectedCourseIds([]);
    setCourseMultiSelectMode(false);
    setCellCourses(null);
    for (const courseId of idsToDelete) {
      await removeCourse(courseId);
    }
  }

  function addCourseInCurrentCell() {
    const base = cellCourses?.courses[0];
    if (!base) {
      return;
    }
    setEditingCourse({
      ...createEmptyCourse(),
      weekDay: base.weekDay,
      startSection: base.startSection,
      endSection: base.endSection,
      startTime: base.startTime,
      endTime: base.endTime,
      groupId: base.groupId,
      source: 'MANUAL',
      importStatus: null,
      importBatchId: null,
      isEdited: true,
      isConflict: false,
      importWarnings: [],
      sourceTemplate: 'manual',
    });
    setActiveCourseActionId(null);
    setSelectedCourseIds([]);
    setCourseMultiSelectMode(false);
    setCellCourses(null);
  }

  async function saveCourseFromModal(course: Course) {
    if (editingDraftId) {
      setDrafts((current) =>
        current?.map((draft) =>
          draft.id === editingDraftId ? updateDraftFromEditedCourse(draft, course) : draft
        ) ?? null
      );
      setEditingDraftId(null);
      setEditingCourse(null);
      return;
    }

    await upsertCourse(course);
    setEditingCourse(null);
  }

  async function startFileImport() {
    setImportStatus('正在打开文件选择器，请选择 .xls、.xlsx、.html、.csv 或 .pdf 课表文件...');
    try {
      const nextDrafts = await pickAndParseFileCourses();
      if (!nextDrafts.length) {
        setImportStatus('没有识别到课程。请确认选择的是学校导出的 .xls、.xlsx、.html、.csv 或文字型 .pdf 课表文件。');
        return;
      }
      setImportStatus(`已识别 ${nextDrafts.length} 条候选课程，请检查后确认导入。`);
      setActiveDraftActionId(null);
      setSelectedDraftIds([]);
      setDraftMultiSelectMode(false);
      setDraftFilter('all');
      setDrafts(nextDrafts);
    } catch (error) {
      const message = error instanceof Error ? error.message : '请稍后再试。';
      setImportStatus(`文件导入失败：${message}`);
      Alert.alert('文件导入失败', message);
    }
  }

  async function startImageImport() {
    setImportStatus('正在打开图片选择器...');
    try {
      const nextDrafts = await pickAndParseImageCourses();
      if (!nextDrafts.length) {
        setImportStatus('没有识别到课程。请换一张更清晰的课表图片，或使用手动添加。');
        return;
      }
      setImportStatus(`已识别 ${nextDrafts.length} 条图片候选，请检查后确认导入。`);
      setActiveDraftActionId(null);
      setSelectedDraftIds([]);
      setDraftMultiSelectMode(false);
      setDraftFilter('all');
      setDrafts(nextDrafts);
    } catch (error) {
      const message = error instanceof Error ? error.message : '请在手机开发构建中重试。';
      setImportStatus(`图片识别失败：${message}`);
      Alert.alert('图片识别失败', message);
    }
  }

  async function confirmImport() {
    if (!drafts?.length) {
      return;
    }

    const blockReason = courseImportBlockReason(drafts);
    if (blockReason) {
      Alert.alert(
        '候选课程信息不完整',
        '请先补齐课程名称、星期、节次和周数，再导入正式课程表。'
      );
      return;
    }

    const importBatchId = createImportBatchId();
    await importCourses(
      drafts.map((draft) =>
        draftToCourse(draft, scheduleSections, {
          requireComplete: true,
          importBatchId,
        })
      )
    );
    setActiveDraftActionId(null);
    setSelectedDraftIds([]);
    setDraftMultiSelectMode(false);
    setImportStatus(`已导入 ${drafts.length} 门课程。`);
    setDrafts(null);
  }

  if (drafts) {
    const currentDrafts = drafts;
    const filteredDrafts = currentDrafts.filter((draft) => {
      if (draftFilter === 'conflict') {
        return draftHasConflict(draft, currentDrafts);
      }
      if (draftFilter === 'duplicate') {
        return draftIsDuplicate(draft, currentDrafts);
      }
      if (draftFilter === 'incomplete') {
        return !draftIsComplete(draft);
      }
      return true;
    });
    const groupedDrafts = filteredDrafts.reduce<{ key: string; title: string; drafts: CourseImportDraft[] }[]>((groups, draft) => {
      const key = draftGroupKey(draft);
      const existing = groups.find((group) => group.key === key);
      if (existing) {
        existing.drafts.push(draft);
        return groups;
      }
      return [...groups, { key, title: draftGroupTitle(draft), drafts: [draft] }];
    }, []);
    const readyCount = currentDrafts.filter(draftIsComplete).length;
    const optimizationCount = courseImportOptimizationCount(currentDrafts);
    const imagePreviewUri = currentDrafts.find((draft) => draft.sourceImageUri)?.sourceImageUri ?? null;
    const ocrSummary = currentDrafts.find((draft) => draft.ocrSummary)?.ocrSummary ?? null;
    const selectedDraftCount = currentDrafts.filter((draft) => selectedDraftIds.includes(draft.id)).length;
    const conflictCount = currentDrafts.filter((draft) => draftHasConflict(draft, currentDrafts)).length;
    const duplicateCount = currentDrafts.filter((draft) => draftIsDuplicate(draft, currentDrafts)).length;
    const incompleteCount = currentDrafts.length - readyCount;
    const filters: { value: DraftFilter; label: string; count: number }[] = [
      { value: 'all', label: '全部', count: currentDrafts.length },
      { value: 'conflict', label: '同格冲突', count: conflictCount },
      { value: 'duplicate', label: '疑似重复', count: duplicateCount },
      { value: 'incomplete', label: '待补全', count: incompleteCount },
    ];

    function deleteSelectedDrafts() {
      const idsToDelete = currentDrafts.filter((draft) => selectedDraftIds.includes(draft.id)).map((draft) => draft.id);
      if (!idsToDelete.length) {
        return;
      }

      Alert.alert('删除预览课程', `确定从导入预览里删除 ${idsToDelete.length} 条已选课程吗？`, [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => {
            setActiveDraftActionId(null);
            setSelectedDraftIds([]);
            setDraftMultiSelectMode(false);
            setDrafts((current) => (current ? removeDraftsById(current, idsToDelete) : null));
            setImportStatus(`已删除 ${idsToDelete.length} 条已选课程。`);
          },
        },
      ]);
    }

    return (
      <View style={styles.screen}>
        <View style={styles.header}>
          <View>
            <Text style={styles.kicker}>导入预览</Text>
            <Text style={styles.title}>导入结果</Text>
          </View>
          <Pressable
            style={styles.ghostRoundButton}
            onPress={() => {
              setActiveDraftActionId(null);
              setSelectedDraftIds([]);
              setDraftMultiSelectMode(false);
              setDraftFilter('all');
              setDrafts(null);
            }}
          >
            <Text style={styles.ghostRoundText}>返回</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>已生成可用课程表</Text>
            <Text style={styles.noticeText}>
              已识别 {currentDrafts.length} 条课程，其中 {readyCount} 条可直接使用，{optimizationCount} 条课程信息可优化。导入后可在课程页继续修正。
            </Text>
            {imagePreviewUri ? <Image source={{ uri: imagePreviewUri }} style={styles.ocrThumbnail} /> : null}
            {ocrSummary ? <Text style={styles.rawText} numberOfLines={4}>OCR 原文摘要：{ocrSummary}</Text> : null}
            <Text style={styles.noticeText}>
              冲突课程会全部保留，导入后可打开课程详情页调整。
            </Text>
            {importStatus ? <Text style={styles.noticeStatus}>{importStatus}</Text> : null}
            <View style={styles.filterRow}>
              {filters.map((filter) => (
                <Pressable
                  key={filter.value}
                  style={[styles.filterButton, draftFilter === filter.value && styles.filterButtonActive]}
                  onPress={() => {
                    setActiveDraftActionId(null);
                    setSelectedDraftIds([]);
                    setDraftFilter(filter.value);
                  }}
                >
                  <Text style={[styles.filterText, draftFilter === filter.value && styles.filterTextActive]}>
                    {filter.label} {filter.count}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.selectionToolbar}>
              <Pressable
                style={[styles.selectionButton, draftMultiSelectMode && styles.selectionButtonActive]}
                onPress={() => {
                  setActiveDraftActionId(null);
                  setSelectedDraftIds([]);
                  setDraftMultiSelectMode((current) => !current);
                }}
              >
                <Text style={[styles.selectionButtonText, draftMultiSelectMode && styles.selectionButtonActiveText]}>
                  {draftMultiSelectMode ? '退出多选' : '多选删除'}
                </Text>
              </Pressable>
              {draftMultiSelectMode ? (
                <View style={styles.selectionCountPill}>
                  <Text style={styles.selectionCountText}>{`已选 ${selectedDraftCount} / 共 ${currentDrafts.length}`}</Text>
                </View>
              ) : null}
              {draftMultiSelectMode ? (
                <Pressable
                  style={[styles.selectionDangerButton, selectedDraftCount === 0 && styles.selectionButtonDisabled]}
                  disabled={selectedDraftCount === 0}
                  onPress={deleteSelectedDrafts}
                >
                  <Trash2 size={16} color={theme.colors.danger} />
                  <Text style={styles.selectionDangerText}>{`删除已选 ${selectedDraftCount}`}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {groupedDrafts.map((group) => (
            <View key={group.key} style={styles.draftGroup}>
              <Text style={styles.draftGroupTitle}>{group.title} · {group.drafts.length} 门</Text>
              {group.drafts.map((draft) => {
                const selected = selectedDraftIds.includes(draft.id);
                const showDelete = !draftMultiSelectMode && activeDraftActionId === draft.id;
                const needsCorrection = draft.needsReview || !draftIsComplete(draft) || !draftIsConfirmed(draft);
                return (
                  <View
                    key={draft.id}
                    style={[
                      styles.previewCard,
                      !draftIsComplete(draft) && styles.previewNeedsReview,
                      selected && styles.previewSelected,
                    ]}
                  >
                    <View style={styles.previewTop}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={draftMultiSelectMode ? (selected ? '取消选择课程' : '选择课程') : showDelete ? '隐藏删除' : '显示删除'}
                        style={styles.courseActionDotButton}
                        onPress={() => {
                          if (draftMultiSelectMode) {
                            setSelectedDraftIds((current) => toggleId(current, draft.id));
                            return;
                          }
                          setActiveDraftActionId((current) => (current === draft.id ? null : draft.id));
                        }}
                      >
                        <View style={[styles.courseActionDot, (showDelete || selected) && styles.courseActionDotActive]} />
                      </Pressable>
                      <View style={styles.previewMain}>
                        <Text style={styles.previewTitle}>{draft.name || '未识别课程名'}</Text>
                        <Text style={styles.previewMeta}>
                          周{draft.weekDay ? weekDayLabel(draft.weekDay) : '?'} ·{' '}
                          {draft.startSection && draft.endSection ? `第 ${draft.startSection}-${draft.endSection} 节` : '节次待确认'}
                        </Text>
                        <Text style={styles.previewMeta}>
                          {draft.location || '地点待补充'} · {draft.teacher || '老师可选'}
                        </Text>
                        <Text style={[styles.reviewHint, needsCorrection && styles.reviewHintWarn]}>
                          {needsCorrection ? '课程信息可优化' : '可直接使用'}
                        </Text>
                      </View>
                      <Text style={[styles.reviewStatus, !needsCorrection && styles.reviewStatusDone]}>
                        {needsCorrection ? '可优化' : '可用'}
                      </Text>
                      <View style={[styles.colorDot, { backgroundColor: draft.color ?? theme.colors.surfaceBlue }]} />
                    </View>
                    {draft.rawText ? <Text style={styles.rawText} numberOfLines={2}>原始文字：{draft.rawText}</Text> : null}
                    {!draftMultiSelectMode ? (
                      <View style={styles.previewActions}>
                        <Pressable style={styles.smallAction} onPress={() => openDraftEditor(draft)}>
                          <Pencil size={16} color={theme.colors.primaryDark} />
                          <Text style={styles.smallActionText}>编辑</Text>
                        </Pressable>
                        {showDelete ? (
                          <Pressable
                            style={styles.smallActionDanger}
                            onPress={() => {
                              setActiveDraftActionId(null);
                              setSelectedDraftIds((current) => current.filter((id) => id !== draft.id));
                              setDrafts((current) => (current ? removeDraftsById(current, [draft.id]) : null));
                            }}
                          >
                            <Trash2 size={16} color={theme.colors.danger} />
                            <Text style={styles.smallActionDangerText}>删除</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ))}

          <Pressable style={styles.importConfirmButton} onPress={confirmImport}>
            <Upload size={18} color="#FFFFFF" />
            <Text style={styles.importConfirmText}>立即导入</Text>
          </Pressable>
        </ScrollView>

        <CourseFormModal
          visible={Boolean(editingCourse)}
          title="修正课程"
          initialCourse={editingCourse}
          sections={scheduleSections}
          onClose={() => {
            setEditingCourse(null);
            setEditingDraftId(null);
          }}
          onSave={saveCourseFromModal}
        />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>课程日历</Text>
          <Text style={styles.title}>{formatMonthTitle(selectedDate)}</Text>
        </View>
        <Pressable style={styles.roundButton} onPress={() => setEditingCourse(createEmptyCourse())}>
          <Plus size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={styles.weekControls}>
        <Pressable style={styles.weekButton} onPress={() => setSelectedDate(addDays(startOfWeek(selectedDate), -7))}>
          <Text style={styles.weekButtonText}>上周</Text>
        </Pressable>
        <View style={styles.weekDays}>
          {weekDates.map((date, index) => {
            const selected = formatDateKey(date) === formatDateKey(selectedDate);
            const today = formatDateKey(date) === formatDateKey(new Date());
            return (
              <Pressable
                key={date.toISOString()}
                style={[styles.dayPill, selected && styles.dayPillSelected]}
                onPress={() => setSelectedDate(date)}
              >
                <Text style={[styles.dayText, selected && styles.dayTextSelected]}>{weekDays[index].label}</Text>
                <Text style={[styles.dateText, selected && styles.dayTextSelected]}>{date.getDate()}</Text>
                {today ? <View style={styles.todayDot} /> : null}
              </Pressable>
            );
          })}
        </View>
        <Pressable style={styles.weekButton} onPress={() => setSelectedDate(addDays(startOfWeek(selectedDate), 7))}>
          <Text style={styles.weekButtonText}>下周</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.importRow}>
          <Pressable style={styles.importButton} onPress={startFileImport}>
            <FileSpreadsheet size={18} color={theme.colors.primaryDark} />
            <Text style={styles.importText}>文件导入</Text>
          </Pressable>
          <Pressable style={styles.importButton} onPress={startImageImport}>
            <ImageIcon size={18} color={theme.colors.primaryDark} />
            <Text style={styles.importText}>图片识别</Text>
          </Pressable>
        </View>

        {importStatus ? (
          <View style={styles.importStatus}>
            <Text style={styles.importStatusText}>{importStatus}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>周视图</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.timetable}>
            <View style={styles.tableHeader}>
              <View style={[styles.timeHeaderCell, { width: timeColumnWidth }]} />
              {weekDays.map((day) => (
                <View key={day.value} style={[styles.dayHeaderCell, { width: tableDayColumnWidth }]}>
                  <Text style={styles.dayHeaderText}>周{day.label}</Text>
                </View>
              ))}
            </View>

            {scheduleSections.map((section) => (
              <View key={section.section} style={[styles.tableRow, { minHeight: tableRowHeight }]}>
                <Pressable style={[styles.timeCell, { width: timeColumnWidth }]} onPress={() => openSectionEditor(section.section)}>
                  <Text style={styles.sectionNumber}>第{section.section}节</Text>
                  <Text style={styles.sectionTime}>{section.startTime}</Text>
                  <Text style={styles.sectionTime}>{section.endTime}</Text>
                </Pressable>
                {weekDays.map((day) => {
                  const cellItems = courses
                    .filter((item) => item.weekDay === day.value && item.startSection === section.section)
                    .sort((a, b) => a.name.localeCompare(b.name));
                  const course = cellItems[0];
                  const isCovered = courses.some(
                    (item) =>
                      item.weekDay === day.value &&
                      item.startSection < section.section &&
                      item.endSection >= section.section
                  );

                  return (
                    <View key={`${section.section}-${day.value}`} style={[styles.courseCell, { width: tableDayColumnWidth, minHeight: tableRowHeight }]}>
                      {course ? (
                        <Pressable
                          style={[
                            styles.courseBlock,
                            compactTimetable && styles.courseBlockCompact,
                            {
                              backgroundColor: course.color,
                              height: tableRowHeight * (course.endSection - course.startSection + 1) - 8,
                            },
                          ]}
                          onPress={() =>
                            setCellCourses({
                              title: `周${day.label} · 第 ${section.section} 节`,
                              courses: cellItems,
                            })
                          }
                        >
                          <Text style={[styles.courseName, compactTimetable && styles.courseNameCompact]} numberOfLines={compactTimetable ? 3 : 2}>
                            {course.name}
                          </Text>
                          {!compactTimetable ? (
                          <Text style={[styles.courseMeta, compactTimetable && styles.courseMetaCompact]} numberOfLines={1}>
                            {course.teacher || '老师待补'}
                          </Text>
                          ) : null}
                          <Text style={[styles.courseMeta, compactTimetable && styles.courseMetaCompact]} numberOfLines={compactTimetable ? 2 : 1}>
                            {course.location || '地点待补'}
                          </Text>
                          <Text style={[styles.courseWeek, compactTimetable && styles.courseWeekCompact]} numberOfLines={compactTimetable ? 2 : undefined}>
                            {course.isConflict ? '时间冲突 · ' : cellItems.length > 1 ? `${cellItems.length} 门课程 · ` : ''}
                            {course.weekPattern ? `第${course.weekPattern}周` : `第${course.startWeek}-${course.endWeek}周`}
                          </Text>
                        </Pressable>
                      ) : isCovered ? (
                        <View />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>

        <View style={styles.todayCoursesCard}>
          <Text style={styles.sectionTitle}>今日课程提醒</Text>
          {selectedDayCourses.length ? (
            selectedDayCourses.map((course) => (
              <View key={course.id} style={styles.todayCourseItem}>
                <View style={[styles.colorDot, { backgroundColor: course.color }]} />
                <View style={styles.previewMain}>
                  <Text style={styles.previewTitle}>{course.name}</Text>
                  <Text style={styles.previewMeta}>
                    {course.startTime} · {courseSectionLabel(course)} · {course.location || '地点待补'}
                  </Text>
                </View>
                <Pressable style={styles.iconMini} onPress={() => setEditingCourse(course)}>
                  <Pencil size={16} color={theme.colors.primaryDark} />
                </Pressable>
                <Pressable
                  style={styles.iconMini}
                  onPress={() => {
                    removeCourse(course.id).catch((error) => {
                      Alert.alert('删除失败', error instanceof Error ? error.message : '请稍后再试。');
                    });
                  }}
                >
                  <Trash2 size={16} color={theme.colors.danger} />
                </Pressable>
              </View>
            ))
          ) : (
            <Text style={styles.noticeText}>这一天还没有课程，可以手动添加或导入课程表。</Text>
          )}
        </View>
      </ScrollView>

      <CourseFormModal
        visible={Boolean(editingCourse)}
        title={editingCourse?.name ? '编辑课程' : '添加课程'}
        initialCourse={editingCourse}
        sections={scheduleSections}
        onClose={() => setEditingCourse(null)}
        onSave={saveCourseFromModal}
      />

      <Modal
        visible={Boolean(cellCourses)}
        animationType="slide"
        transparent
        onRequestClose={() => {
          setActiveCourseActionId(null);
          setSelectedCourseIds([]);
          setCourseMultiSelectMode(false);
          setCellCourses(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.cellPanel}>
            <View style={styles.cellPanelHeader}>
              <View>
                <Text style={styles.kicker}>同格课程</Text>
                <Text style={styles.cellPanelTitle}>{cellCourses?.title}</Text>
              </View>
              <Pressable
                style={styles.ghostRoundButton}
                onPress={() => {
                  setActiveCourseActionId(null);
                  setSelectedCourseIds([]);
                  setCourseMultiSelectMode(false);
                  setCellCourses(null);
                }}
              >
                <Text style={styles.ghostRoundText}>关闭</Text>
              </Pressable>
            </View>

            {cellCourses ? (
              <View style={styles.selectionToolbar}>
                <Pressable
                  style={[styles.selectionButton, courseMultiSelectMode && styles.selectionButtonActive]}
                  onPress={() => {
                    setActiveCourseActionId(null);
                    setSelectedCourseIds([]);
                    setCourseMultiSelectMode((current) => !current);
                  }}
                >
                  <Text style={[styles.selectionButtonText, courseMultiSelectMode && styles.selectionButtonActiveText]}>
                    {courseMultiSelectMode ? '退出多选' : '多选删除'}
                  </Text>
                </Pressable>
                {courseMultiSelectMode ? (
                  <View style={styles.selectionCountPill}>
                    <Text style={styles.selectionCountText}>
                      {`已选 ${selectedCellCourseCount} / 共 ${cellCourses.courses.length}`}
                    </Text>
                  </View>
                ) : null}
                {courseMultiSelectMode ? (
                  <Pressable
                    style={[styles.selectionDangerButton, selectedCellCourseCount === 0 && styles.selectionButtonDisabled]}
                    disabled={selectedCellCourseCount === 0}
                    onPress={() => {
                      Alert.alert('删除课程', `确定删除 ${selectedCellCourseCount} 门已选课程吗？`, [
                        { text: '取消', style: 'cancel' },
                        {
                          text: '删除',
                          style: 'destructive',
                          onPress: () => {
                            deleteSelectedCoursesFromCell().catch((error) => {
                              Alert.alert('删除失败', error instanceof Error ? error.message : '请稍后再试。');
                            });
                          },
                        },
                      ]);
                    }}
                  >
                    <Trash2 size={16} color={theme.colors.danger} />
                    <Text style={styles.selectionDangerText}>{`删除已选 ${selectedCellCourseCount}`}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <ScrollView contentContainerStyle={styles.cellList}>
              {cellCourses?.courses.map((course) => {
                const selected = selectedCourseIds.includes(course.id);
                const showDelete = !courseMultiSelectMode && activeCourseActionId === course.id;
                return (
                  <View key={course.id} style={[styles.previewCard, selected && styles.previewSelected]}>
                    <View style={styles.previewTop}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={courseMultiSelectMode ? (selected ? '取消选择课程' : '选择课程') : showDelete ? '隐藏删除' : '显示删除'}
                        style={styles.courseActionDotButton}
                        onPress={() => {
                          if (courseMultiSelectMode) {
                            setSelectedCourseIds((current) => toggleId(current, course.id));
                            return;
                          }
                          setActiveCourseActionId((current) => (current === course.id ? null : course.id));
                        }}
                      >
                        <View style={[styles.courseActionDot, (showDelete || selected) && styles.courseActionDotActive]} />
                      </Pressable>
                      <View style={styles.previewMain}>
                        <Text style={styles.previewTitle}>{course.name}</Text>
                        <Text style={styles.previewMeta}>
                          {course.teacher || '老师待补'} · {course.location || '地点待补'}
                        </Text>
                        <Text style={styles.previewMeta}>
                          {course.startTime}-{course.endTime} · {course.weekPattern ? `第${course.weekPattern}周` : `第${course.startWeek}-${course.endWeek}周`}
                        </Text>
                        {course.importWarnings?.length ? (
                          <Text style={styles.reviewHintWarn}>
                            {course.importWarnings.map((warning) => warning.message).join(' · ')}
                          </Text>
                        ) : null}
                      </View>
                      <View style={[styles.colorDot, { backgroundColor: course.color ?? theme.colors.surfaceBlue }]} />
                    </View>
                    {course.rawText ? <Text style={styles.rawText} numberOfLines={2}>{course.rawText}</Text> : null}
                    {!courseMultiSelectMode ? (
                      <View style={styles.previewActions}>
                        <Pressable
                          style={styles.smallAction}
                          onPress={() => {
                            setActiveCourseActionId(null);
                            setSelectedCourseIds([]);
                            setCourseMultiSelectMode(false);
                            setEditingCourse(course);
                            setCellCourses(null);
                          }}
                        >
                          <Pencil size={16} color={theme.colors.primaryDark} />
                          <Text style={styles.smallActionText}>编辑</Text>
                        </Pressable>
                        {showDelete ? (
                          <Pressable
                            style={styles.smallActionDanger}
                            onPress={() => {
                              Alert.alert('删除课程', `确定删除「${course.name}」吗？`, [
                                { text: '取消', style: 'cancel' },
                                {
                                  text: '删除',
                                  style: 'destructive',
                                  onPress: () => {
                                    deleteCourseFromCell(course.id).catch((error) => {
                                      Alert.alert('删除失败', error instanceof Error ? error.message : '请稍后再试。');
                                    });
                                  },
                                },
                              ]);
                            }}
                          >
                            <Trash2 size={16} color={theme.colors.danger} />
                            <Text style={styles.smallActionDangerText}>删除</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}
              {cellCourses?.courses[0] ? (
                <Pressable
                  style={styles.importConfirmButton}
                  onPress={addCourseInCurrentCell}
                >
                  <Plus size={18} color="#FFFFFF" />
                  <Text style={styles.importConfirmText}>添加同时间课程</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(editingSection)} animationType="fade" transparent onRequestClose={() => setEditingSection(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.timePanel}>
            <Text style={styles.cellPanelTitle}>修改第 {editingSection} 节时间</Text>
            <TextInput
              value={sectionStart}
              onChangeText={setSectionStart}
              placeholder="开始，例如 08:10"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
            />
            <TextInput
              value={sectionEnd}
              onChangeText={setSectionEnd}
              placeholder="结束，例如 08:50"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
            />
            <View style={styles.previewActions}>
              <Pressable style={styles.smallAction} onPress={() => setEditingSection(null)}>
                <Text style={styles.smallActionText}>取消</Text>
              </Pressable>
              <Pressable style={styles.importConfirmButton} onPress={saveSectionTime}>
                <Text style={styles.importConfirmText}>保存时间</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    paddingTop: 18,
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kicker: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 13,
  },
  title: {
    color: theme.colors.text,
    fontSize: 25,
    fontWeight: '900',
    marginTop: 4,
  },
  roundButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  ghostRoundButton: {
    minWidth: 62,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  ghostRoundText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
  },
  weekControls: {
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  weekButton: {
    minWidth: 46,
    minHeight: 42,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  weekButtonText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 12,
  },
  weekDays: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  dayPill: {
    flex: 1,
    minHeight: 58,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  dayPillSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  dayText: {
    color: theme.colors.muted,
    fontWeight: '800',
    fontSize: 12,
  },
  dateText: {
    color: theme.colors.text,
    fontWeight: '900',
    marginTop: 2,
  },
  dayTextSelected: {
    color: '#FFFFFF',
  },
  todayDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.yellow,
    marginTop: 4,
  },
  content: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  importRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  importButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  importText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
  },
  importStatus: {
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceBlue,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
  },
  importStatusText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    lineHeight: 20,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 17,
  },
  timetable: {
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  tableHeader: {
    flexDirection: 'row',
    minHeight: 44,
    backgroundColor: theme.colors.surfaceBlue,
  },
  timeHeaderCell: {
    width: 74,
  },
  dayHeaderCell: {
    width: dayColumnWidth,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.border,
  },
  dayHeaderText: {
    color: theme.colors.text,
    fontWeight: '900',
  },
  tableRow: {
    flexDirection: 'row',
    minHeight: rowHeight,
    overflow: 'visible',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  timeCell: {
    width: 74,
    padding: 8,
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  sectionNumber: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 12,
  },
  sectionTime: {
    color: theme.colors.muted,
    marginTop: 2,
    fontSize: 11,
  },
  courseCell: {
    width: dayColumnWidth,
    minHeight: rowHeight,
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.border,
    overflow: 'visible',
  },
  courseBlock: {
    position: 'absolute',
    zIndex: 2,
    left: 5,
    right: 5,
    top: 4,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: 'rgba(63, 131, 191, 0.18)',
    padding: 8,
  },
  courseBlockCompact: {
    left: 4,
    right: 4,
    borderRadius: theme.radius.sm,
    padding: 6,
  },
  courseName: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 13,
    lineHeight: 17,
  },
  courseNameCompact: {
    fontSize: 12,
    lineHeight: 16,
  },
  courseMeta: {
    color: theme.colors.muted,
    marginTop: 4,
    fontSize: 11,
  },
  courseMetaCompact: {
    marginTop: 3,
    fontSize: 10,
    lineHeight: 13,
  },
  courseWeek: {
    color: theme.colors.primaryDark,
    marginTop: 6,
    fontSize: 11,
    fontWeight: '800',
  },
  courseWeekCompact: {
    marginTop: 4,
    fontSize: 10,
    lineHeight: 13,
  },
  todayCoursesCard: {
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  todayCourseItem: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.sm,
  },
  colorDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  reviewStatus: {
    color: theme.colors.danger,
    fontWeight: '900',
    fontSize: 12,
  },
  reviewStatusDone: {
    color: theme.colors.primaryDark,
  },
  reviewHint: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 12,
    marginTop: 4,
  },
  reviewHintWarn: {
    color: theme.colors.danger,
  },
  iconMini: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  noticeCard: {
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceBlue,
    padding: theme.spacing.lg,
  },
  noticeTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 17,
  },
  noticeText: {
    marginTop: 6,
    color: theme.colors.muted,
    lineHeight: 20,
  },
  noticeStatus: {
    marginTop: 8,
    color: theme.colors.primaryDark,
    lineHeight: 18,
    fontWeight: '800',
    fontSize: 12,
  },
  filterRow: {
    marginTop: theme.spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  filterButton: {
    minHeight: 36,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: theme.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterButtonActive: {
    borderColor: theme.colors.primaryDark,
    backgroundColor: theme.colors.primaryDark,
  },
  filterText: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
    fontSize: 12,
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  selectionToolbar: {
    marginTop: theme.spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  selectionButton: {
    minHeight: 38,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  selectionButtonActive: {
    borderColor: theme.colors.primaryDark,
    backgroundColor: theme.colors.primaryDark,
  },
  selectionDangerButton: {
    minHeight: 38,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: '#FFD7DD',
    backgroundColor: '#FFF0F2',
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  selectionButtonDisabled: {
    opacity: 0.45,
  },
  selectionCountPill: {
    minHeight: 38,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceBlue,
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionCountText: {
    color: theme.colors.text,
    fontWeight: '900',
  },
  selectionButtonText: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
  },
  selectionButtonActiveText: {
    color: '#FFFFFF',
  },
  selectionDangerText: {
    color: theme.colors.danger,
    fontWeight: '900',
  },
  courseActionDotButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  courseActionDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: theme.colors.primaryDark,
    backgroundColor: '#FFFFFF',
  },
  courseActionDotActive: {
    backgroundColor: theme.colors.danger,
    borderColor: theme.colors.danger,
  },
  draftGroup: {
    gap: theme.spacing.sm,
  },
  draftGroupTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 15,
  },
  previewCard: {
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    gap: theme.spacing.md,
  },
  previewNeedsReview: {
    borderColor: theme.colors.yellow,
    backgroundColor: '#FFFCF2',
  },
  previewSelected: {
    borderColor: theme.colors.danger,
    backgroundColor: '#FFF8F9',
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  previewMain: {
    flex: 1,
  },
  previewTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 15,
  },
  previewMeta: {
    color: theme.colors.muted,
    marginTop: 4,
    fontSize: 12,
  },
  rawText: {
    color: theme.colors.muted,
    marginTop: 8,
    fontSize: 11,
    lineHeight: 16,
  },
  ocrThumbnail: {
    width: '100%',
    height: 150,
    borderRadius: theme.radius.md,
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  previewActions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  smallAction: {
    flex: 1,
    minHeight: 38,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    backgroundColor: theme.colors.surfaceBlue,
  },
  smallActionText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
  },
  smallActionDanger: {
    flex: 1,
    minHeight: 38,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    backgroundColor: '#FFF0F2',
  },
  smallActionDangerText: {
    color: theme.colors.danger,
    fontWeight: '800',
  },
  importConfirmButton: {
    minHeight: 48,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  importConfirmText: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(26, 41, 56, 0.24)',
  },
  cellPanel: {
    maxHeight: '82%',
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  cellPanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  cellPanelTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 18,
  },
  cellList: {
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.lg,
  },
  timePanel: {
    margin: theme.spacing.lg,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
    fontSize: 15,
  },
});
