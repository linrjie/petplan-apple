import { useMemo, useState } from 'react';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import {
  Image,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CheckCircle2, Circle, Clock3, Lightbulb, Pencil, Play, Plus, Trash2 } from 'lucide-react-native';

import { theme } from '../constants/theme';
import { useAppData } from '../context/AppContext';
import { companionMessage } from '../services/statistics';
import { normalizeReminderMinutes, taskAppearsOnDate } from '../services/taskRules';
import type { Course, ReminderMode, Task } from '../types/models';
import { addDays, formatDateKey, getWeekDay } from '../utils/date';

const companionImage = require('../../assets/companion/reference/blue-star-bunny.webp');

type TaskDateMode = 'today' | 'tomorrow' | 'daily';
type TaskReminderModeChoice = 'DEFAULT' | 'NORMAL' | 'ALARM' | 'DISABLED';

const taskDateModes: { value: TaskDateMode; label: string }[] = [
  { value: 'today', label: '今天' },
  { value: 'tomorrow', label: '明天' },
  { value: 'daily', label: '每天' },
];

const taskReminderModeChoices: { value: TaskReminderModeChoice; label: string }[] = [
  { value: 'DEFAULT', label: '默认' },
  { value: 'NORMAL', label: '普通' },
  { value: 'ALARM', label: '闹钟' },
  { value: 'DISABLED', label: '关闭' },
];

function parseMinutes(time?: string | null) {
  if (!time) {
    return null;
  }
  const [hour, minute] = time.split(':').map(Number);
  if (Number.isNaN(hour) || Number.isNaN(minute)) {
    return null;
  }
  return hour * 60 + minute;
}

function nowMinutes() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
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

function taskTime(task: Task) {
  return task.plannedTime ?? null;
}

function taskDate(task: Task) {
  return task.plannedDate ?? task.date;
}

function taskReminderSummary(task: Task, defaultReminderMode: ReminderMode) {
  if (!task.plannedTime || task.reminderConfig.status === 'DISABLED' || !task.reminderConfig.enabled) {
    return '🔕 不提醒';
  }

  const mode = task.reminderConfig.status === 'CUSTOM' ? task.reminderConfig.mode : defaultReminderMode;
  if (mode === 'ALARM') {
    return '⏰ 闹钟提醒';
  }

  return `🔔 提前${task.reminderConfig.minutesBefore}分钟提醒`;
}

function isCompleted(task: Task) {
  return task.status === 'completed' || task.completed;
}

function hasActiveSnooze(task: Task) {
  return task.snoozedUntil ? new Date(task.snoozedUntil).getTime() > Date.now() : false;
}

function isOverdue(task: Task) {
  const minutes = parseMinutes(taskTime(task));
  return minutes !== null && minutes < nowMinutes() && !isCompleted(task) && !hasActiveSnooze(task);
}

function currentCourse(courses: Course[]) {
  const minutes = nowMinutes();
  return courses.find((course) => {
    const start = parseMinutes(course.startTime);
    const end = parseMinutes(course.endTime);
    return start !== null && end !== null && start <= minutes && minutes <= end;
  });
}

function nextCourse(courses: Course[]) {
  const minutes = nowMinutes();
  return courses
    .filter((course) => (parseMinutes(course.startTime) ?? 0) >= minutes)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
}

export function TodayScreen({ onSuggestion }: { onSuggestion: () => void }) {
  const { courses, tasks, plans, companion, stats, appSettings, addTask, updateTask, removeTask, toggleTask, startTask, completeTask, deferTask, snoozeTask } =
    useAppData();
  const [taskModalVisible, setTaskModalVisible] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDateMode, setTaskDateMode] = useState<TaskDateMode>('today');
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [taskReminderEnabled, setTaskReminderEnabled] = useState(false);
  const [taskReminderModeChoice, setTaskReminderModeChoice] = useState<TaskReminderModeChoice>('DEFAULT');
  const [taskReminderMinutes, setTaskReminderMinutes] = useState('10');
  const [iosTimePickerVisible, setIosTimePickerVisible] = useState(false);
  const today = new Date();
  const todayKey = formatDateKey(today);
  const tomorrowKey = formatDateKey(addDays(today, 1));
  const todayWeekDay = getWeekDay(today);
  const plannedDateLabel =
    taskDateMode === 'daily'
      ? `每天重复，从 ${todayKey} 开始`
      : taskDateMode === 'tomorrow'
        ? `计划到明天 ${tomorrowKey}`
        : `计划到今天 ${todayKey}`;

  const todayTasks = tasks.filter((task) => taskAppearsOnDate(task, todayKey));
  const tomorrowTasks = tasks.filter((task) => task.repeatRule !== 'daily' && taskDate(task) === tomorrowKey);
  const historyTasks = tasks
    .filter((task) => taskDate(task) < todayKey || (taskDate(task) > todayKey && isCompleted(task)))
    .slice()
    .sort((a, b) => taskDate(b).localeCompare(taskDate(a)) || (taskTime(a) ?? '99:99').localeCompare(taskTime(b) ?? '99:99'))
    .slice(0, 12);
  const todayCourses = courses.filter((course) => course.weekDay === todayWeekDay);
  const completedCount = todayTasks.filter(isCompleted).length;
  const progress = todayTasks.length ? Math.round((completedCount / todayTasks.length) * 100) : 0;
  const companionText = companionMessage(stats, todayTasks, todayCourses);
  const taskSourceTitle = (task: Task) => plans.find((plan) => plan.relatedTaskIds.includes(task.id))?.title ?? null;

  const groupedTasks = useMemo(() => {
    const active = todayTasks.filter((task) => task.status === 'in_progress' && !isCompleted(task));
    const snoozed = todayTasks.filter((task) => !isCompleted(task) && hasActiveSnooze(task));
    const deferred = todayTasks.filter((task) => task.status === 'deferred' && !isCompleted(task) && !hasActiveSnooze(task));
    const todo = todayTasks.filter(
      (task) => task.status === 'todo' && !isCompleted(task) && !hasActiveSnooze(task)
    );
    const completed = todayTasks.filter(isCompleted);
    const sortByTime = (a: Task, b: Task) => (taskTime(a) ?? '99:99').localeCompare(taskTime(b) ?? '99:99');
    return {
      active: active.sort(sortByTime),
      todo: todo.sort(sortByTime),
      snoozed: snoozed.sort(sortByTime),
      deferred: deferred.sort(sortByTime),
      completed: completed.sort(sortByTime),
    };
  }, [todayTasks]);

  const focus = useMemo(() => {
    const runningTask = groupedTasks.active[0];
    if (runningTask) {
      return { label: '现在', title: runningTask.title, meta: taskTime(runningTask) ?? '进行中' };
    }

    const course = currentCourse(todayCourses);
    if (course) {
      return { label: '现在', title: course.name, meta: `${course.startTime}-${course.endTime}` };
    }

    const upcomingCourse = nextCourse(todayCourses);
    const upcomingTask = [...groupedTasks.todo, ...groupedTasks.deferred]
      .filter((task) => {
        const minutes = parseMinutes(taskTime(task));
        return minutes === null || minutes >= nowMinutes();
      })
      .sort((a, b) => (taskTime(a) ?? '99:99').localeCompare(taskTime(b) ?? '99:99'))[0];

    if (upcomingCourse && (!upcomingTask || upcomingCourse.startTime.localeCompare(taskTime(upcomingTask) ?? '99:99') <= 0)) {
      return {
        label: '下一件',
        title: upcomingCourse.name,
        meta: `${upcomingCourse.startTime} · ${upcomingCourse.location ?? '地点待补'}`,
      };
    }

    if (upcomingTask) {
      return { label: '下一件', title: upcomingTask.title, meta: taskTime(upcomingTask) ?? '全天' };
    }

    return {
      label: '收尾',
      title: todayTasks.length ? '今天的安排接近完成' : '今天还没有安排',
      meta: '慢慢来也很好',
    };
  }, [groupedTasks, todayCourses, todayTasks.length]);

  function resetTaskForm() {
    setEditingTask(null);
    setTaskTitle('');
    setTaskDateMode('today');
    setSelectedTime(null);
    setTaskReminderEnabled(false);
    setTaskReminderModeChoice('DEFAULT');
    setTaskReminderMinutes('10');
    setIosTimePickerVisible(false);
  }

  function closeTaskModal() {
    resetTaskForm();
    setTaskModalVisible(false);
  }

  function openNewTaskModal() {
    resetTaskForm();
    setTaskModalVisible(true);
  }

  function openTaskEditor(task: Task) {
    const taskDateKey = taskDate(task);
    const currentTime = taskTime(task);
    setEditingTask(task);
    setTaskTitle(task.title);
    setTaskDateMode(task.repeatRule === 'daily' ? 'daily' : taskDateKey === tomorrowKey ? 'tomorrow' : 'today');
    setSelectedTime(currentTime);
    setTaskReminderEnabled(currentTime != null && (task.reminderConfig?.enabled ?? task.reminderEnabled ?? true));
    setTaskReminderModeChoice(
      task.reminderConfig?.status === 'DISABLED'
        ? 'DISABLED'
        : task.reminderConfig?.status === 'CUSTOM'
          ? task.reminderConfig.mode
          : 'DEFAULT'
    );
    setTaskReminderMinutes(String(task.reminderConfig?.minutesBefore ?? task.reminderMinutesBefore ?? 10));
    setTaskModalVisible(true);
  }

  function openTimePicker() {
    if (Platform.OS === 'ios') {
      setIosTimePickerVisible(true);
      return;
    }
    if (Platform.OS !== 'android') {
      return;
    }

    DateTimePickerAndroid.open({
      value: timePickerDate(selectedTime),
      mode: 'time',
      design: 'material',
      is24Hour: true,
      initialInputMode: 'keyboard',
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) {
          return;
        }
        setTaskReminderEnabled((enabled) => enabled || selectedTime == null);
        setTaskReminderModeChoice((choice) => (choice === 'DISABLED' ? 'DEFAULT' : choice));
        setSelectedTime(formatTime(date));
      },
    });
  }

  async function submitTask() {
    if (!taskTitle.trim()) {
      return;
    }

    const plannedDate = taskDateMode === 'tomorrow' ? tomorrowKey : todayKey;
    const reminderEnabled = taskReminderEnabled && selectedTime != null && taskReminderModeChoice !== 'DISABLED';
    const reminderMinutesBefore = normalizeReminderMinutes(taskReminderMinutes);
    const repeatRule = taskDateMode === 'daily' ? 'daily' : null;
    const reminderStatus = reminderEnabled ? (taskReminderModeChoice === 'DEFAULT' ? 'DEFAULT' : 'CUSTOM') : 'DISABLED';
    const reminderMode = taskReminderModeChoice === 'ALARM' ? 'ALARM' : 'NORMAL';

    if (editingTask) {
      await updateTask({
        ...editingTask,
        title: taskTitle.trim(),
        plannedDate,
        plannedTime: selectedTime,
        date: plannedDate,
        time: null,
        reminderTime: null,
        reminderEnabled,
        reminderMinutesBefore,
        repeatRule,
        reminderConfig: {
          ...editingTask.reminderConfig,
          enabled: reminderEnabled,
          status: reminderStatus,
          mode: reminderMode,
          minutesBefore: reminderMinutesBefore,
        },
      });
    } else {
      await addTask({
        title: taskTitle.trim(),
        status: 'todo',
        plannedDate,
        plannedTime: selectedTime,
        date: plannedDate,
        time: null,
        reminderTime: null,
        reminderEnabled,
        reminderMinutesBefore,
        notificationId: null,
        overdueNotificationId: null,
        repeatRule,
        reminderConfig: {
          enabled: reminderEnabled,
          status: reminderStatus,
          mode: reminderMode,
          minutesBefore: reminderMinutesBefore,
          notificationId: null,
          overdueNotificationId: null,
        },
      });
    }

    resetTaskForm();
    setTaskModalVisible(false);
  }

  function confirmRemoveTask(task: Task) {
    Alert.alert('删除任务', `确定删除「${task.title}」吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => removeTask(task) },
    ]);
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>PetPlan</Text>
          <Text style={styles.title}>今日执行</Text>
        </View>
        <Pressable accessibilityLabel="建议反馈" style={styles.iconButton} onPress={onSuggestion}>
          <Lightbulb size={22} color={theme.colors.primaryDark} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.focusCard}>
          <View>
            <Text style={styles.focusLabel}>{focus.label}</Text>
            <Text style={styles.focusTitle}>{focus.title}</Text>
            <Text style={styles.focusMeta}>{focus.meta}</Text>
          </View>
          <Clock3 size={30} color={theme.colors.primaryDark} />
        </View>

        <View style={styles.companionCard}>
          <Image source={companionImage} style={styles.companionImage} />
          <View style={styles.companionTextWrap}>
            <Text style={styles.companionName}>{companion.name}</Text>
            <Text style={styles.companionText}>{companionText}</Text>
          </View>
        </View>

        <View style={styles.progressCard}>
          <View>
            <Text style={styles.cardTitle}>今日进度</Text>
            <Text style={styles.progressText}>
              {completedCount}/{todayTasks.length} 个任务完成
            </Text>
          </View>
          <Text style={styles.progressNumber}>{progress}%</Text>
        </View>

        <View style={styles.tomorrowCard}>
          <View>
            <Text style={styles.cardTitle}>明天预览</Text>
            <Text style={styles.progressText}>
              {tomorrowTasks.length ? `${tomorrowTasks.length} 个普通任务已排到明天` : '还没有安排明天任务'}
            </Text>
          </View>
          <Text style={styles.tomorrowDate}>{tomorrowKey}</Text>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.cardTitle}>任务状态</Text>
          <Pressable style={styles.addButton} onPress={openNewTaskModal}>
            <Plus size={18} color="#FFFFFF" />
            <Text style={styles.addButtonText}>任务</Text>
          </Pressable>
        </View>

        {todayTasks.length === 0 && todayCourses.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>今天很清爽</Text>
            <Text style={styles.emptyText}>添加一门课程或一个任务，星绒会帮你排进今日安排。</Text>
          </View>
        ) : null}

        <TaskGroup
          title="进行中"
          tasks={groupedTasks.active}
          emptyText="还没有正在做的任务。"
          onStart={startTask}
          onComplete={completeTask}
          onDefer={deferTask}
          onSnooze={snoozeTask}
          onEdit={openTaskEditor}
          onToggle={toggleTask}
          onDelete={confirmRemoveTask}
          getSourceTitle={taskSourceTitle}
          defaultReminderMode={appSettings.defaultReminderMode}
        />
        <TaskGroup
          title="待做"
          tasks={groupedTasks.todo}
          emptyText="待做任务清空啦。"
          onStart={startTask}
          onComplete={completeTask}
          onDefer={deferTask}
          onSnooze={snoozeTask}
          onEdit={openTaskEditor}
          onToggle={toggleTask}
          onDelete={confirmRemoveTask}
          getSourceTitle={taskSourceTitle}
          defaultReminderMode={appSettings.defaultReminderMode}
        />
        <TaskGroup
          title="稍后"
          tasks={groupedTasks.snoozed}
          emptyText="没有稍后提醒的任务。"
          onStart={startTask}
          onComplete={completeTask}
          onDefer={deferTask}
          onSnooze={snoozeTask}
          onEdit={openTaskEditor}
          onToggle={toggleTask}
          onDelete={confirmRemoveTask}
          getSourceTitle={taskSourceTitle}
          defaultReminderMode={appSettings.defaultReminderMode}
        />
        <TaskGroup
          title="已延期"
          tasks={groupedTasks.deferred}
          emptyText="没有从前面顺延来的任务。"
          onStart={startTask}
          onComplete={completeTask}
          onDefer={deferTask}
          onSnooze={snoozeTask}
          onEdit={openTaskEditor}
          onToggle={toggleTask}
          onDelete={confirmRemoveTask}
          getSourceTitle={taskSourceTitle}
          defaultReminderMode={appSettings.defaultReminderMode}
        />
        <TaskGroup
          title="已完成"
          tasks={groupedTasks.completed}
          emptyText="完成后会出现在这里。"
          onStart={startTask}
          onComplete={completeTask}
          onDefer={deferTask}
          onSnooze={snoozeTask}
          onEdit={openTaskEditor}
          onToggle={toggleTask}
          onDelete={confirmRemoveTask}
          getSourceTitle={taskSourceTitle}
          defaultReminderMode={appSettings.defaultReminderMode}
        />

        <View style={styles.courseCard}>
          <Text style={styles.cardTitle}>今日课程</Text>
          {todayCourses.length ? (
            todayCourses
              .slice()
              .sort((a, b) => a.startTime.localeCompare(b.startTime))
              .map((course) => (
                <View key={course.id} style={[styles.courseItem, { backgroundColor: course.color }]}>
                  <Text style={styles.courseTime}>
                    {course.startTime}-{course.endTime}
                  </Text>
                  <View style={styles.courseBody}>
                    <Text style={styles.courseTitle}>{course.name}</Text>
                    <Text style={styles.courseMeta}>
                      {course.location || `第${course.startSection}-${course.endSection}节`}
                    </Text>
                  </View>
                </View>
              ))
          ) : (
            <Text style={styles.emptyText}>今天没有课程。</Text>
          )}
        </View>

        <View style={styles.courseCard}>
          <Text style={styles.cardTitle}>任务历史</Text>
          {historyTasks.length ? (
            historyTasks.map((task) => (
              <View key={task.id} style={styles.historyItem}>
                <Text style={styles.historyTitle}>{task.title}</Text>
                <Text style={styles.historyMeta}>
                  {taskDate(task)} · {taskTime(task) ?? '全天'} · {taskStatusText(task)}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>完成、延期或过往任务会在这里留下记录。</Text>
          )}
        </View>
      </ScrollView>

      <Modal visible={taskModalVisible} animationType="slide" transparent onRequestClose={closeTaskModal}>
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
        >
          <ScrollView
            style={styles.taskPanel}
            contentContainerStyle={styles.taskPanelContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.segmentRow}>
              {taskDateModes.map((item) => (
                <Pressable
                  key={item.value}
                  style={[styles.segment, taskDateMode === item.value && styles.segmentActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: taskDateMode === item.value }}
                  onPress={() => setTaskDateMode(item.value)}
                >
                  <Text style={[styles.segmentText, taskDateMode === item.value && styles.segmentTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.dateModeHint}>{plannedDateLabel}</Text>
            <Text style={styles.cardTitle}>{editingTask ? '编辑任务' : '添加今日任务'}</Text>

            <TextInput
              value={taskTitle}
              onChangeText={setTaskTitle}
              placeholder="例如 背 50 个单词"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
            />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="选择任务提醒时间"
              disabled={Platform.OS === 'web'}
              style={[styles.timePickerButton, Platform.OS === 'web' && styles.timePickerButtonDisabled]}
              onPress={openTimePicker}
            >
              <View style={styles.timePickerCopy}>
                <Text style={styles.timePickerLabel}>提醒时间</Text>
                <Text style={[styles.timePickerValue, !selectedTime && styles.timePickerPlaceholder]}>
                  {selectedTime ?? '可选，例如 19:00'}
                </Text>
                <Text style={styles.timePickerHint}>
                  {Platform.OS === 'web' ? '请在 Android 或 iPhone 上设置时间' : '点击打开系统时间选择器'}
                </Text>
              </View>
              <Clock3 size={20} color={theme.colors.primaryDark} />
            </Pressable>

            {Platform.OS === 'ios' && iosTimePickerVisible ? (
              <View style={styles.iosTimePicker}>
                <DateTimePicker
                  value={timePickerDate(selectedTime)}
                  mode="time"
                  display="spinner"
                  locale="zh-CN"
                  onChange={(event, date) => {
                    if (event.type !== 'set' || !date) {
                      return;
                    }
                    setTaskReminderEnabled((enabled) => enabled || selectedTime == null);
                    setTaskReminderModeChoice((choice) => (choice === 'DISABLED' ? 'DEFAULT' : choice));
                    setSelectedTime(formatTime(date));
                  }}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="完成选择任务提醒时间"
                  style={styles.iosTimePickerDone}
                  onPress={() => setIosTimePickerVisible(false)}
                >
                  <Text style={styles.iosTimePickerDoneText}>完成</Text>
                </Pressable>
              </View>
            ) : null}

            {selectedTime ? (
              <Pressable
                style={styles.clearTimeButton}
                onPress={() => {
                  setSelectedTime(null);
                  setTaskReminderEnabled(false);
                  setTaskReminderModeChoice('DISABLED');
                  setIosTimePickerVisible(false);
                }}
              >
                <Text style={styles.clearTimeText}>清空时间</Text>
              </Pressable>
            ) : null}

            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <Text style={styles.switchTitle}>任务提醒</Text>
                <Text style={styles.switchText}>保存后会安排提前提醒和未完成提醒。</Text>
              </View>
              <Switch
                value={selectedTime != null && taskReminderEnabled}
                disabled={selectedTime == null}
                onValueChange={(enabled) => {
                  setTaskReminderEnabled(enabled);
                  setTaskReminderModeChoice(enabled ? (taskReminderModeChoice === 'DISABLED' ? 'DEFAULT' : taskReminderModeChoice) : 'DISABLED');
                }}
                trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
                thumbColor="#FFFFFF"
              />
            </View>

            {selectedTime != null && taskReminderEnabled ? (
              <>
                <View style={styles.segmentRow}>
                  {taskReminderModeChoices.map((item) => (
                    <Pressable
                      key={item.value}
                      style={[styles.segment, taskReminderModeChoice === item.value && styles.segmentActive]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: taskReminderModeChoice === item.value }}
                      onPress={() => {
                        setTaskReminderModeChoice(item.value);
                        setTaskReminderEnabled(item.value !== 'DISABLED');
                      }}
                    >
                      <Text style={[styles.segmentText, taskReminderModeChoice === item.value && styles.segmentTextActive]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {taskReminderModeChoice !== 'DISABLED' ? (
                  <TextInput
                    value={taskReminderMinutes}
                    onChangeText={setTaskReminderMinutes}
                    keyboardType="number-pad"
                    placeholder="提前分钟，例如 10"
                    placeholderTextColor={theme.colors.muted}
                    style={styles.input}
                  />
                ) : null}
              </>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable style={styles.ghostButton} onPress={closeTaskModal}>
                <Text style={styles.ghostButtonText}>取消</Text>
              </Pressable>
              <Pressable style={styles.primaryButton} onPress={submitTask}>
                <Text style={styles.primaryButtonText}>{editingTask ? '保存修改' : '保存'}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function TaskGroup({
  title,
  tasks,
  emptyText,
  onStart,
  onComplete,
  onDefer,
  onSnooze,
  onEdit,
  onToggle,
  onDelete,
  getSourceTitle,
  defaultReminderMode,
}: {
  title: string;
  tasks: Task[];
  emptyText: string;
  onStart: (task: Task) => Promise<void>;
  onComplete: (task: Task) => Promise<void>;
  onDefer: (task: Task) => Promise<void>;
  onSnooze: (task: Task) => Promise<void>;
  onEdit: (task: Task) => void;
  onToggle: (task: Task) => Promise<void>;
  onDelete: (task: Task) => void;
  getSourceTitle: (task: Task) => string | null;
  defaultReminderMode: ReminderMode;
}) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      {tasks.length ? (
        tasks.map((task) => (
          <View key={task.id} style={[styles.taskCard, isOverdue(task) && styles.taskOverdue]}>
            <View style={styles.taskTop}>
              <View style={styles.timePill}>
                <Text style={styles.timeText}>{taskTime(task) ?? '全天'}</Text>
              </View>
              <View style={styles.taskBody}>
                <Text style={styles.taskTitle}>{task.title}</Text>
                {getSourceTitle(task) ? <Text style={styles.taskSource}>来自：{getSourceTitle(task)}</Text> : null}
                <Text style={styles.taskMeta}>
                  {task.status === 'deferred' && task.deferredFrom ? `从 ${task.deferredFrom} 顺延` : taskStatusText(task)}
                </Text>
                <Text style={styles.taskMeta}>{taskReminderSummary(task, defaultReminderMode)}</Text>
              </View>
              {isCompleted(task) ? (
                <CheckCircle2 size={22} color={theme.colors.primaryDark} />
              ) : (
                <Circle size={22} color={theme.colors.muted} />
              )}
            </View>

            <View style={styles.taskActions}>
              <Pressable style={styles.smallAction} onPress={() => onEdit(task)}>
                <Pencil size={15} color={theme.colors.primaryDark} />
                <Text style={styles.smallActionText}>编辑</Text>
              </Pressable>
              <Pressable style={styles.smallActionDanger} onPress={() => onDelete(task)}>
                <Trash2 size={15} color={theme.colors.danger} />
                <Text style={styles.smallActionDangerText}>删除</Text>
              </Pressable>

              {!isCompleted(task) ? (
                <>
                  <Pressable style={styles.smallAction} onPress={() => onStart(task)}>
                    <Play size={15} color={theme.colors.primaryDark} />
                    <Text style={styles.smallActionText}>{task.status === 'deferred' ? '继续' : '开始'}</Text>
                  </Pressable>
                  <Pressable style={styles.smallAction} onPress={() => onComplete(task)}>
                    <Text style={styles.smallActionText}>完成</Text>
                  </Pressable>
                  {isOverdue(task) ? (
                    <Pressable style={styles.smallAction} onPress={() => onSnooze(task)}>
                      <Text style={styles.smallActionText}>稍后30分</Text>
                    </Pressable>
                  ) : null}
                  <Pressable style={styles.smallActionDanger} onPress={() => onDefer(task)}>
                    <Text style={styles.smallActionDangerText}>明天继续</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable style={styles.smallAction} onPress={() => onToggle(task)}>
                  <Text style={styles.smallActionText}>重新待做</Text>
                </Pressable>
              )}
            </View>
          </View>
        ))
      ) : (
        <Text style={styles.groupEmpty}>{emptyText}</Text>
      )}
    </View>
  );
}

function taskStatusText(task: Task) {
  if (hasActiveSnooze(task)) {
    return '稍后提醒';
  }
  if (isOverdue(task)) {
    return '已过计划时间';
  }
  if (task.status === 'in_progress') {
    return '正在进行';
  }
  if (task.status === 'completed') {
    return '已完成';
  }
  return '待完成';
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
    backgroundColor: theme.colors.background,
  },
  kicker: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 13,
  },
  title: {
    color: theme.colors.text,
    fontSize: 28,
    fontWeight: '900',
    marginTop: 4,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.yellow,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  content: {
    padding: theme.spacing.lg,
    paddingTop: 0,
    gap: theme.spacing.md,
  },
  focusCard: {
    minHeight: 106,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  focusLabel: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
    fontSize: 13,
  },
  focusTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 20,
    marginTop: 6,
  },
  focusMeta: {
    color: theme.colors.muted,
    marginTop: 5,
  },
  companionCard: {
    minHeight: 118,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surfaceBlue,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.md,
    overflow: 'hidden',
  },
  companionImage: {
    width: 92,
    height: 92,
    borderRadius: 46,
  },
  companionTextWrap: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  companionName: {
    fontSize: 16,
    fontWeight: '900',
    color: theme.colors.text,
    marginBottom: 6,
  },
  companionText: {
    color: theme.colors.text,
    lineHeight: 21,
    fontSize: 14,
  },
  progressCard: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: theme.colors.text,
  },
  progressText: {
    marginTop: 6,
    color: theme.colors.muted,
  },
  progressNumber: {
    fontSize: 28,
    fontWeight: '900',
    color: theme.colors.primaryDark,
  },
  tomorrowCard: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surfaceBlue,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  tomorrowDate: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
    fontSize: 13,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  addButton: {
    minHeight: 38,
    borderRadius: 19,
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    backgroundColor: theme.colors.primary,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  emptyCard: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  emptyText: {
    color: theme.colors.muted,
    lineHeight: 21,
    marginTop: 8,
  },
  group: {
    gap: theme.spacing.sm,
  },
  groupTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  groupEmpty: {
    color: theme.colors.muted,
    backgroundColor: theme.colors.surfaceBlue,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
  },
  taskCard: {
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  taskOverdue: {
    borderColor: '#FFD7DD',
    backgroundColor: '#FFF8F9',
  },
  taskTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  timePill: {
    minWidth: 58,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  timeText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 12,
  },
  taskBody: {
    flex: 1,
  },
  taskTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  taskMeta: {
    color: theme.colors.muted,
    marginTop: 4,
    fontSize: 13,
  },
  taskSource: {
    color: theme.colors.primaryDark,
    marginTop: 4,
    fontSize: 12,
    fontWeight: '800',
  },
  taskActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  smallAction: {
    minHeight: 34,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
    backgroundColor: theme.colors.surfaceBlue,
    paddingHorizontal: theme.spacing.sm,
  },
  smallActionText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 12,
  },
  smallActionDanger: {
    minHeight: 34,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF0F2',
    paddingHorizontal: theme.spacing.sm,
  },
  smallActionDangerText: {
    color: theme.colors.danger,
    fontWeight: '800',
    fontSize: 12,
  },
  courseCard: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  courseItem: {
    minHeight: 62,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  courseTime: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
    fontSize: 12,
  },
  courseBody: {
    flex: 1,
  },
  courseTitle: {
    color: theme.colors.text,
    fontWeight: '900',
  },
  courseMeta: {
    color: theme.colors.muted,
    marginTop: 4,
    fontSize: 12,
  },
  historyItem: {
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceBlue,
    padding: theme.spacing.md,
  },
  historyTitle: {
    color: theme.colors.text,
    fontWeight: '900',
  },
  historyMeta: {
    color: theme.colors.muted,
    marginTop: 4,
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(26, 41, 56, 0.24)',
  },
  taskPanel: {
    maxHeight: '86%',
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
  },
  taskPanelContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  segment: {
    flex: 1,
    minHeight: 42,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  segmentActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.surfaceBlue,
  },
  segmentText: {
    color: theme.colors.muted,
    fontWeight: '800',
  },
  segmentTextActive: {
    color: theme.colors.primaryDark,
  },
  dateModeHint: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 12,
    marginTop: -4,
  },
  input: {
    minHeight: 46,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.md,
    color: theme.colors.text,
  },
  timePickerButton: {
    minHeight: 74,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    gap: theme.spacing.md,
  },
  timePickerButtonDisabled: {
    opacity: 0.72,
  },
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
  iosTimePickerDoneText: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
  },
  timePickerCopy: {
    flex: 1,
  },
  timePickerLabel: {
    color: theme.colors.primaryDark,
    fontWeight: '900',
    fontSize: 12,
  },
  timePickerValue: {
    color: theme.colors.text,
    fontWeight: '800',
    marginTop: 4,
    fontSize: 18,
  },
  timePickerPlaceholder: {
    color: theme.colors.muted,
    fontWeight: '700',
    fontSize: 16,
  },
  timePickerHint: {
    color: theme.colors.muted,
    marginTop: 4,
    fontSize: 12,
  },
  clearTimeButton: {
    minHeight: 40,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  clearTimeText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
  },
  switchRow: {
    minHeight: 64,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  switchCopy: {
    flex: 1,
  },
  switchTitle: {
    color: theme.colors.text,
    fontWeight: '900',
  },
  switchText: {
    color: theme.colors.muted,
    marginTop: 4,
    fontSize: 12,
  },
  modalActions: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  ghostButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceBlue,
  },
  ghostButtonText: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
  },
  primaryButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
});
