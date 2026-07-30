import { useState } from 'react';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { CheckCircle2, Clock3, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react-native';

import { theme } from '../constants/theme';
import { useAppData } from '../context/AppContext';
import {
  buildPlanTaskTitle,
  isPlanGeneratedTask,
  mergeRelatedTaskIds,
  planProgress,
  planTaskContentForEditor,
  relatedTasksForPlan,
  removedGeneratedTaskIdsToDelete,
  taskDone,
} from '../services/planRules';
import { normalizeDateKey } from '../services/taskRules';
import type { Plan, PlanType, Task } from '../types/models';
import { formatDateKey } from '../utils/date';

const planTypes: { value: PlanType; label: string }[] = [
  { value: 'today', label: '今日' },
  { value: 'week', label: '本周' },
  { value: 'longTerm', label: '长期' },
];

type PlanTaskDraft = {
  id: string;
  taskId?: string;
  content: string;
  plannedDate: string;
  plannedTime: string | null;
  reminderEnabled: boolean;
};

function createDraft(task?: Task): PlanTaskDraft {
  const plannedTime = task?.plannedTime ?? null;
  return {
    id: `${task?.id ?? 'draft'}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    taskId: task?.id,
    content: task?.title ?? '',
    plannedDate: task?.plannedDate ?? task?.date ?? formatDateKey(new Date()),
    plannedTime,
    reminderEnabled: task
      ? Boolean(plannedTime && (task.reminderConfig?.enabled ?? task.reminderEnabled ?? true))
      : true,
  };
}

function formatTime(date: Date) {
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${hour}:${minute}`;
}

function timePickerDate(selectedTime: string | null) {
  const date = new Date();
  const [hour, minute] = (selectedTime ?? '19:00').split(':').map(Number);
  date.setHours(hour, minute, 0, 0);
  return date;
}

export function PlanScreen() {
  const { plans, tasks, createPlanDraftId, addPlan, updatePlan, removePlan, addTask, updateTask, removeTask } = useAppData();
  const [modalVisible, setModalVisible] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [type, setType] = useState<PlanType>('today');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [taskDrafts, setTaskDrafts] = useState<PlanTaskDraft[]>([createDraft()]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [removedGeneratedTaskIds, setRemovedGeneratedTaskIds] = useState<string[]>([]);
  const [iosTimePickerDraftId, setIosTimePickerDraftId] = useState<string | null>(null);

  function resetForm() {
    setEditingPlan(null);
    setType('today');
    setTitle('');
    setDescription('');
    setTaskDrafts([createDraft()]);
    setSelectedTaskIds([]);
    setRemovedGeneratedTaskIds([]);
    setIosTimePickerDraftId(null);
  }

  function openNewPlan() {
    resetForm();
    setModalVisible(true);
  }

  function openEditor(plan: Plan) {
    const relatedTasks = relatedTasksForPlan(plan, tasks);
    const generatedTasks = relatedTasks.filter((task) => isPlanGeneratedTask(plan, task));
    const manuallyLinkedTasks = relatedTasks.filter((task) => !isPlanGeneratedTask(plan, task));
    setEditingPlan(plan);
    setType(plan.type);
    setTitle(plan.title);
    setDescription(plan.description ?? '');
    setTaskDrafts(
      generatedTasks.length
        ? generatedTasks.map((task) => ({ ...createDraft(task), content: planTaskContentForEditor(plan, task) }))
        : [createDraft()]
    );
    setSelectedTaskIds(manuallyLinkedTasks.map((task) => task.id));
    setRemovedGeneratedTaskIds([]);
    setModalVisible(true);
  }

  function closeModal() {
    resetForm();
    setModalVisible(false);
  }

  function updateDraft(id: string, patch: Partial<PlanTaskDraft>) {
    setTaskDrafts((drafts) => drafts.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
  }

  function addDraftRow() {
    setTaskDrafts((drafts) => [...drafts, createDraft()]);
  }

  function removeDraftRow(id: string) {
    if (iosTimePickerDraftId === id) {
      setIosTimePickerDraftId(null);
    }
    const draft = taskDrafts.find((item) => item.id === id);
    const task = draft?.taskId ? tasks.find((item) => item.id === draft.taskId) : null;
    if (editingPlan && task && isPlanGeneratedTask(editingPlan, task)) {
      setRemovedGeneratedTaskIds((ids) => mergeRelatedTaskIds(ids, [task.id]));
    }
    setTaskDrafts((drafts) =>
      drafts.length > 1
        ? drafts.filter((draft) => draft.id !== id)
        : drafts.map((item) =>
            item.id === id
              ? {
                  ...createDraft(),
                  id: item.id,
                }
              : item
          )
    );
  }

  function openTimePicker(draft: PlanTaskDraft) {
    if (Platform.OS === 'ios') {
      setIosTimePickerDraftId(draft.id);
      return;
    }
    if (Platform.OS !== 'android') {
      return;
    }

    DateTimePickerAndroid.open({
      value: timePickerDate(draft.plannedTime),
      mode: 'time',
      design: 'material',
      is24Hour: true,
      initialInputMode: 'keyboard',
      onChange: (event, date) => {
        if (event.type === 'set' && date) {
          updateDraft(draft.id, {
            plannedTime: formatTime(date),
            reminderEnabled: draft.reminderEnabled || draft.plannedTime == null,
          });
        }
      },
    });
  }

  function toggleRelatedTask(taskId: string) {
    setSelectedTaskIds((ids) => (ids.includes(taskId) ? ids.filter((id) => id !== taskId) : [...ids, taskId]));
  }

  async function submit() {
    const planTitle = title.trim();
    const validDrafts = taskDrafts.filter((draft) => draft.content.trim() && draft.plannedDate.trim());
    if (!planTitle || (!editingPlan && !validDrafts.length)) {
      return;
    }
    const invalidDateDraft = validDrafts.find((draft) => normalizeDateKey(draft.plannedDate) == null);
    if (invalidDateDraft) {
      Alert.alert('计划日期不正确', '请按 YYYY-MM-DD 填写真实存在的日期，再保存计划。');
      return;
    }

    const planId = editingPlan?.id ?? createPlanDraftId();
    const relatedTaskIds: string[] = [...selectedTaskIds];
    for (const draft of validDrafts) {
      const plannedTime = draft.plannedTime ?? null;
      const reminderEnabled = plannedTime != null && draft.reminderEnabled;
      if (draft.taskId) {
        const currentTask = tasks.find((task) => task.id === draft.taskId);
        if (!currentTask) {
          continue;
        }
        const savedTask = await updateTask({
          ...currentTask,
          title: buildPlanTaskTitle(planTitle, draft.content),
          plannedDate: draft.plannedDate.trim(),
          plannedTime,
          date: draft.plannedDate.trim(),
          time: null,
          reminderTime: null,
          reminderEnabled,
          sourcePlanId: planId,
          repeatRule: null,
          reminderConfig: {
            ...currentTask.reminderConfig,
            enabled: reminderEnabled,
            status: reminderEnabled
              ? currentTask.reminderConfig.status === 'CUSTOM'
                ? 'CUSTOM'
                : 'DEFAULT'
              : 'DISABLED',
            mode: currentTask.reminderConfig.mode ?? 'NORMAL',
          },
        });
        relatedTaskIds.push(savedTask.id);
      } else {
        const savedTask = await addTask({
          title: buildPlanTaskTitle(planTitle, draft.content),
          status: 'todo',
          plannedDate: draft.plannedDate.trim(),
          plannedTime,
          date: draft.plannedDate.trim(),
          time: null,
          reminderTime: null,
          reminderEnabled,
          sourcePlanId: planId,
          reminderMinutesBefore: 10,
          notificationId: null,
          overdueNotificationId: null,
          repeatRule: null,
          reminderConfig: {
            enabled: reminderEnabled,
            status: reminderEnabled ? 'DEFAULT' : 'DISABLED',
            mode: 'NORMAL',
            minutesBefore: 10,
            notificationId: null,
            overdueNotificationId: null,
          },
        });
        relatedTaskIds.push(savedTask.id);
      }
    }

    const uniqueRelatedTaskIds = mergeRelatedTaskIds([], relatedTaskIds);
    for (const taskId of removedGeneratedTaskIdsToDelete(removedGeneratedTaskIds, uniqueRelatedTaskIds)) {
      const task = tasks.find((item) => item.id === taskId);
      if (task) {
        await removeTask(task);
      }
    }

    if (editingPlan) {
      await updatePlan({
        ...editingPlan,
        type,
        title: planTitle,
        description: description.trim() || null,
        relatedTaskIds: uniqueRelatedTaskIds,
      });
    } else {
      await addPlan({
        id: planId,
        type,
        title: planTitle,
        description: description.trim() || null,
        relatedTaskIds: uniqueRelatedTaskIds,
      });
    }
    closeModal();
  }

  async function togglePlanDone(plan: Plan) {
    await updatePlan({
      ...plan,
      status: plan.status === 'done' ? 'active' : 'done',
    });
  }

  function confirmRemovePlan(plan: Plan) {
    Alert.alert('删除计划', `确定删除「${plan.title}」吗？关联任务会保留。`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => removePlan(plan) },
    ]);
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>规划</Text>
          <Text style={styles.title}>时间规划</Text>
        </View>
        <Pressable style={styles.roundButton} onPress={openNewPlan}>
          <Plus size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {planTypes.map((planType) => {
          const items = plans.filter((plan) => plan.type === planType.value);
          return (
            <View key={planType.value} style={styles.group}>
              <Text style={styles.groupTitle}>{planType.label}计划</Text>
              {items.length ? (
                items.map((plan) => {
                  const progress = planProgress(plan, tasks);
                  const relatedTasks = relatedTasksForPlan(plan, tasks);
                  return (
                    <View key={plan.id} style={styles.planCard}>
                      <View style={styles.planTop}>
                        <View style={styles.planTitleWrap}>
                          <Text style={styles.planTitle}>{plan.title}</Text>
                          {plan.description ? <Text style={styles.planDescription}>{plan.description}</Text> : null}
                        </View>
                        <Text style={styles.planPercent}>{progress.percent}%</Text>
                      </View>
                      <Text style={styles.planStatus}>
                        {plan.status === 'done' ? '已完成' : '进行中'} · {progress.done}/{progress.total} 个关联任务
                      </Text>
                      {relatedTasks.length ? (
                        <View style={styles.relatedList}>
                          {relatedTasks.slice(0, 4).map((task) => (
                            <Text key={task.id} style={styles.relatedTask}>
                              {taskDone(task) ? '完成' : '待做'} · {task.plannedDate} · {task.plannedTime ?? '全天'} · {task.title}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                      <View style={styles.planActions}>
                        <Pressable style={styles.smallButton} onPress={() => openEditor(plan)}>
                          <Pencil size={15} color={theme.colors.primaryDark} />
                          <Text style={styles.smallButtonText}>编辑</Text>
                        </Pressable>
                        <Pressable style={styles.smallButton} onPress={() => togglePlanDone(plan)}>
                          {plan.status === 'done' ? (
                            <RotateCcw size={15} color={theme.colors.primaryDark} />
                          ) : (
                            <CheckCircle2 size={15} color={theme.colors.primaryDark} />
                          )}
                          <Text style={styles.smallButtonText}>{plan.status === 'done' ? '恢复' : '完成'}</Text>
                        </Pressable>
                        <Pressable style={styles.dangerButton} onPress={() => confirmRemovePlan(plan)}>
                          <Trash2 size={15} color={theme.colors.danger} />
                          <Text style={styles.dangerButtonText}>删除</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              ) : (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyText}>还没有{planType.label}计划。</Text>
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={closeModal}>
        <View style={styles.modalBackdrop}>
          <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.groupTitle}>{editingPlan ? '编辑计划' : '添加计划'}</Text>
            <View style={styles.segmentRow}>
              {planTypes.map((item) => (
                <Pressable
                  key={item.value}
                  style={[styles.segment, type === item.value && styles.segmentActive]}
                  onPress={() => setType(item.value)}
                >
                  <Text style={[styles.segmentText, type === item.value && styles.segmentTextActive]}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="目标，例如：导数"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="备注，可不填"
              placeholderTextColor={theme.colors.muted}
              multiline
              style={[styles.input, styles.textArea]}
            />

            <View style={styles.taskEditor}>
              <View style={styles.taskEditorHeader}>
                <Text style={styles.previewTitle}>任务列表</Text>
                <Pressable style={styles.addRowButton} onPress={addDraftRow}>
                  <Plus size={16} color="#FFFFFF" />
                  <Text style={styles.addRowText}>添加任务</Text>
                </Pressable>
              </View>
              {taskDrafts.map((draft, index) => (
                <View key={draft.id} style={styles.taskDraftCard}>
                  <View style={styles.taskDraftTop}>
                    <Text style={styles.taskDraftIndex}>任务 {index + 1}</Text>
                    <Pressable style={styles.iconMiniButton} onPress={() => removeDraftRow(draft.id)}>
                      <Trash2 size={15} color={theme.colors.danger} />
                    </Pressable>
                  </View>
                  <TextInput
                    value={draft.content}
                    onChangeText={(content) => updateDraft(draft.id, { content })}
                    placeholder="内容，例如：刷 20 道例题"
                    placeholderTextColor={theme.colors.muted}
                    style={styles.input}
                  />
                  <TextInput
                    value={draft.plannedDate}
                    onChangeText={(plannedDate) => updateDraft(draft.id, { plannedDate })}
                    placeholder="计划日期 YYYY-MM-DD"
                    placeholderTextColor={theme.colors.muted}
                    style={styles.input}
                  />
                  <View style={styles.timeRow}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={Platform.OS === 'web'}
                      style={[styles.timeButton, Platform.OS === 'web' && styles.timeButtonDisabled]}
                      onPress={() => openTimePicker(draft)}
                    >
                      <View>
                        <Text style={styles.timeLabel}>执行时间</Text>
                        <Text style={styles.timeValue}>{draft.plannedTime ?? '无时间'}</Text>
                      </View>
                      <Clock3 size={18} color={theme.colors.primaryDark} />
                    </Pressable>
                    {draft.plannedTime ? (
                      <Pressable
                        style={styles.clearTimeButton}
                        onPress={() => {
                          updateDraft(draft.id, { plannedTime: null, reminderEnabled: false });
                          setIosTimePickerDraftId(null);
                        }}
                      >
                        <Text style={styles.clearTimeText}>清空</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {Platform.OS === 'ios' && iosTimePickerDraftId === draft.id ? (
                    <View style={styles.iosTimePicker}>
                      <DateTimePicker
                        value={timePickerDate(draft.plannedTime)}
                        mode="time"
                        display="spinner"
                        locale="zh-CN"
                        onChange={(event, date) => {
                          if (event.type !== 'set' || !date) {
                            return;
                          }
                          updateDraft(draft.id, {
                            plannedTime: formatTime(date),
                            reminderEnabled: draft.reminderEnabled || draft.plannedTime == null,
                          });
                        }}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="完成选择计划任务时间"
                        style={styles.iosTimePickerDone}
                        onPress={() => setIosTimePickerDraftId(null)}
                      >
                        <Text style={styles.iosTimePickerDoneText}>完成</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  {draft.plannedTime ? (
                    <View style={styles.reminderRow}>
                      <View style={styles.reminderCopy}>
                        <Text style={styles.reminderTitle}>任务提醒</Text>
                        <Text style={styles.reminderText}>保存后按这条子任务的执行时间提醒。</Text>
                      </View>
                      <Switch
                        value={draft.reminderEnabled}
                        onValueChange={(enabled) => updateDraft(draft.id, { reminderEnabled: enabled })}
                        trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
                        thumbColor="#FFFFFF"
                      />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>

            <View style={styles.taskPicker}>
              <Text style={styles.previewTitle}>关联已有任务</Text>
              {tasks.slice(0, 20).map((task) => {
                const selected = selectedTaskIds.includes(task.id);
                const alreadyInEditor = taskDrafts.some((draft) => draft.taskId === task.id);
                if (alreadyInEditor) {
                  return null;
                }
                return (
                  <Pressable
                    key={task.id}
                    style={[styles.taskOption, selected && styles.taskOptionActive]}
                    onPress={() => toggleRelatedTask(task.id)}
                  >
                    <Text style={[styles.taskOptionText, selected && styles.taskOptionTextActive]}>
                      {task.plannedDate} {task.plannedTime ?? '全天'} · {task.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.actions}>
              <Pressable style={styles.ghostButton} onPress={closeModal}>
                <Text style={styles.ghostText}>取消</Text>
              </Pressable>
              <Pressable style={styles.primaryButton} onPress={submit}>
                <Text style={styles.primaryText}>{editingPlan ? '保存修改' : '保存'}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    paddingTop: 18,
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kicker: { color: theme.colors.primaryDark, fontWeight: '800', fontSize: 13 },
  title: { color: theme.colors.text, fontSize: 28, fontWeight: '900', marginTop: 4 },
  roundButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  content: { padding: theme.spacing.lg, paddingTop: 0, gap: theme.spacing.lg },
  group: { gap: theme.spacing.sm },
  groupTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '900' },
  planCard: {
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  planTop: { flexDirection: 'row', gap: theme.spacing.md, justifyContent: 'space-between' },
  planTitleWrap: { flex: 1 },
  planTitle: { color: theme.colors.text, fontWeight: '900', fontSize: 16 },
  planPercent: { color: theme.colors.primaryDark, fontWeight: '900', fontSize: 20 },
  planDescription: { marginTop: 8, color: theme.colors.muted, lineHeight: 20 },
  planStatus: { color: theme.colors.primaryDark, fontWeight: '800' },
  relatedList: { gap: 4 },
  relatedTask: { color: theme.colors.muted, lineHeight: 18, fontSize: 12 },
  planActions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  smallButton: {
    minHeight: 34,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
    backgroundColor: theme.colors.surfaceBlue,
    paddingHorizontal: theme.spacing.sm,
  },
  smallButtonText: { color: theme.colors.primaryDark, fontWeight: '800', fontSize: 12 },
  dangerButton: {
    minHeight: 34,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
    backgroundColor: '#FFF0F2',
    paddingHorizontal: theme.spacing.sm,
  },
  dangerButtonText: { color: theme.colors.danger, fontWeight: '800', fontSize: 12 },
  emptyCard: { borderRadius: theme.radius.md, backgroundColor: theme.colors.surfaceBlue, padding: theme.spacing.md },
  emptyText: { color: theme.colors.muted },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(26, 41, 56, 0.24)' },
  panel: {
    maxHeight: '88%',
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
  },
  panelContent: { padding: theme.spacing.lg, gap: theme.spacing.md },
  segmentRow: { flexDirection: 'row', gap: theme.spacing.sm },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  segmentActive: { backgroundColor: theme.colors.primary },
  segmentText: { color: theme.colors.primaryDark, fontWeight: '800' },
  segmentTextActive: { color: '#FFFFFF' },
  input: {
    minHeight: 46,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
  },
  textArea: { minHeight: 72, paddingTop: theme.spacing.md, textAlignVertical: 'top' },
  previewTitle: { color: theme.colors.text, fontWeight: '900' },
  taskEditor: { gap: theme.spacing.sm },
  taskEditorHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
  addRowButton: {
    minHeight: 34,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.sm,
  },
  addRowText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
  taskDraftCard: {
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  taskDraftTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  taskDraftIndex: { color: theme.colors.primaryDark, fontWeight: '900', fontSize: 12 },
  iconMiniButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF0F2',
  },
  timeRow: { flexDirection: 'row', alignItems: 'stretch', gap: theme.spacing.sm },
  timeButton: {
    flex: 1,
    minHeight: 58,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timeButtonDisabled: { opacity: 0.72 },
  iosTimePicker: {
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    paddingBottom: theme.spacing.sm,
  },
  iosTimePickerDone: {
    minHeight: 42,
    marginHorizontal: theme.spacing.md,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  iosTimePickerDoneText: { color: theme.colors.primaryDark, fontWeight: '900' },
  timeLabel: { color: theme.colors.primaryDark, fontWeight: '900', fontSize: 12 },
  timeValue: { color: theme.colors.text, fontWeight: '900', marginTop: 4 },
  clearTimeButton: {
    minWidth: 64,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  clearTimeText: { color: theme.colors.primaryDark, fontWeight: '800' },
  reminderRow: {
    minHeight: 58,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  reminderCopy: { flex: 1 },
  reminderTitle: { color: theme.colors.text, fontWeight: '900' },
  reminderText: { color: theme.colors.muted, marginTop: 4, fontSize: 12 },
  taskPicker: { gap: 8 },
  taskOption: {
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.sm,
  },
  taskOptionActive: { borderColor: theme.colors.primary, backgroundColor: theme.colors.surfaceBlue },
  taskOptionText: { color: theme.colors.muted, lineHeight: 18 },
  taskOptionTextActive: { color: theme.colors.primaryDark, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: theme.spacing.md },
  ghostButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  ghostText: { color: theme.colors.primaryDark, fontWeight: '800' },
  primaryButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  primaryText: { color: '#FFFFFF', fontWeight: '900' },
});
