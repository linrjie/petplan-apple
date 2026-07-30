import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';

import {
  cancelCourseReminder,
  cancelTaskReminders,
  scheduleCourseReminder,
  scheduleTaskSnoozeReminder,
  scheduleTaskReminders,
  sendTestTaskReminder,
} from '../services/notifications';
import { courseHasTimeConflict, courseImportWarningsFor, normalizeCourseTimeRange } from '../services/courseRules';
import { normalizeReminderMinutes, normalizeTask } from '../services/taskRules';
import { calculateStudyStats } from '../services/statistics';
import {
  createCourseId,
  createFeedbackId,
  createPlanId,
  createTaskId,
  clearLocalData,
  defaultCourseColor,
  deleteCourse as deleteCourseFromDb,
  deletePlan as deletePlanFromDb,
  deleteTask as deleteTaskFromDb,
  exportLocalData,
  getAppSettings,
  getCourse,
  getCompanionState,
  getScheduleProfile,
  initializeDatabase,
  listAchievements,
  listCourses,
  listFeedbackEntries,
  listPlans,
  listTasks,
  saveFeedbackEntry,
  saveAppSettings,
  saveCourse,
  saveImportedCourses,
  savePlan,
  saveScheduleProfile,
  saveTask,
  restoreLocalData,
  toggleTaskCompletion,
  type PetPlanBackup,
} from '../lib/database';
import { sectionTime } from '../constants/course';
import { addDays, formatDateKey } from '../utils/date';
import type {
  Achievement,
  AppSettings,
  CompanionState,
  Course,
  FeedbackEntry,
  Plan,
  SchoolScheduleProfile,
  SchoolScheduleSection,
  ReminderMode,
  StudyStats,
  SuggestionSource,
  Task,
} from '../types/models';

type TaskDraft = Omit<
  Task,
  | 'id'
  | 'status'
  | 'plannedDate'
  | 'plannedTime'
  | 'reminderConfig'
  | 'deferredFrom'
  | 'snoozedUntil'
  | 'lastReminderAt'
  | 'completed'
  | 'completedAt'
> &
  Partial<
    Pick<
      Task,
      | 'status'
      | 'plannedDate'
      | 'plannedTime'
      | 'reminderConfig'
      | 'deferredFrom'
      | 'snoozedUntil'
      | 'lastReminderAt'
    >
  >;

interface AppContextValue {
  loading: boolean;
  courses: Course[];
  tasks: Task[];
  plans: Plan[];
  companion: CompanionState;
  achievements: Achievement[];
  scheduleProfile: SchoolScheduleProfile;
  feedbackEntries: FeedbackEntry[];
  stats: StudyStats;
  appSettings: AppSettings;
  refresh: () => Promise<void>;
  upsertCourse: (course: Course) => Promise<void>;
  removeCourse: (id: string) => Promise<void>;
  importCourses: (courses: Course[]) => Promise<void>;
  addTask: (task: TaskDraft) => Promise<Task>;
  updateTask: (task: Task) => Promise<Task>;
  removeTask: (task: Task) => Promise<void>;
  toggleTask: (task: Task) => Promise<void>;
  startTask: (task: Task) => Promise<void>;
  completeTask: (task: Task) => Promise<void>;
  deferTask: (task: Task, targetDate?: string) => Promise<void>;
  snoozeTask: (task: Task, minutes?: number) => Promise<void>;
  createPlanDraftId: () => string;
  addPlan: (plan: Omit<Plan, 'id' | 'status'> & { id?: string; relatedTaskIds?: string[] }) => Promise<Plan>;
  updatePlan: (plan: Plan) => Promise<Plan>;
  removePlan: (plan: Plan) => Promise<void>;
  updateSectionTime: (section: number, startTime: string, endTime: string) => Promise<void>;
  addFeedback: (content: string, source?: SuggestionSource) => Promise<FeedbackEntry>;
  exportBackup: () => Promise<PetPlanBackup>;
  restoreBackup: (backup: PetPlanBackup) => Promise<void>;
  clearAllData: () => Promise<void>;
  updateAppSettings: (settings: AppSettings) => Promise<void>;
  testTaskReminder: (mode?: ReminderMode) => Promise<string | null>;
}

function taskReminderEnabled(plannedTime: string | null, task: Pick<Task, 'reminderConfig' | 'reminderEnabled'>) {
  return plannedTime != null && (task.reminderConfig?.status !== 'DISABLED') && (task.reminderConfig?.enabled ?? task.reminderEnabled ?? true);
}

const fallbackCompanion: CompanionState = {
  type: 'blue-star-bunny',
  name: '星绒',
  level: 1,
  experience: 0,
  streakDays: 0,
  lastInteraction: null,
};

const fallbackScheduleProfile: SchoolScheduleProfile = {
  id: 'default',
  name: '常用 12 节作息',
  sections: Array.from({ length: 12 }, (_, index) => {
    const section = index + 1;
    const time = sectionTime(section);
    return { ...time };
  }),
  updatedAt: new Date().toISOString(),
};

const fallbackAppSettings: AppSettings = {
  defaultReminderMode: 'NORMAL',
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState<Course[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [companion, setCompanion] = useState<CompanionState>(fallbackCompanion);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [scheduleProfile, setScheduleProfile] = useState<SchoolScheduleProfile>(fallbackScheduleProfile);
  const [feedbackEntries, setFeedbackEntries] = useState<FeedbackEntry[]>([]);
  const [stats, setStats] = useState<StudyStats>(calculateStudyStats([], []));
  const [appSettings, setAppSettings] = useState<AppSettings>(fallbackAppSettings);

  async function syncTaskReminderIds(nextTasks: Task[], settings = appSettings) {
    const syncedTasks: Task[] = [];
    for (const task of nextTasks) {
      const plannedTime = task.plannedTime ?? null;
      const reminderEnabled = taskReminderEnabled(plannedTime, task);
      const hasReminderIds = Boolean(
        task.reminderConfig?.notificationId ??
          task.notificationId ??
          task.reminderConfig?.overdueNotificationId ??
          task.overdueNotificationId
      );
      if (task.status !== 'completed' && !task.completed && reminderEnabled && plannedTime != null && !hasReminderIds) {
        const reminderIds = await scheduleTaskReminders(task, settings.defaultReminderMode);
        const syncedTask = {
          ...task,
          ...reminderIds,
          reminderConfig: {
            ...task.reminderConfig,
            ...reminderIds,
          },
        };
        if (reminderIds.notificationId || reminderIds.overdueNotificationId) {
          await saveTask(syncedTask);
        }
        syncedTasks.push(syncedTask);
      } else {
        syncedTasks.push(task);
      }
    }
    return syncedTasks;
  }

  async function syncCourseReminderIds(nextCourses: Course[]) {
    const syncedCourses: Course[] = [];
    for (const course of nextCourses) {
      if (course.reminderEnabled && !course.notificationId) {
        const notificationId = await scheduleCourseReminder(course);
        const syncedCourse = { ...course, notificationId };
        if (notificationId) {
          await saveCourse(syncedCourse);
        }
        syncedCourses.push(syncedCourse);
      } else {
        syncedCourses.push(course);
      }
    }
    return syncedCourses;
  }

  async function syncCourseImportWarnings() {
    const currentCourses = await listCourses();
    for (const course of currentCourses) {
      const isConflict = courseHasTimeConflict(course, currentCourses);
      await saveCourse({
        ...course,
        isConflict,
        importWarnings: course.source === 'IMPORT' ? courseImportWarningsFor(course, isConflict) : [],
      });
    }
  }

  async function refresh() {
    const [
      nextCourses,
      nextTasks,
      nextPlans,
      nextCompanion,
      nextAchievements,
      nextScheduleProfile,
      nextFeedbackEntries,
      nextAppSettings,
    ] = await Promise.all([
      listCourses(),
      listTasks(),
      listPlans(),
      getCompanionState(),
      listAchievements(),
      getScheduleProfile(),
      listFeedbackEntries(),
      getAppSettings(),
    ]);
    setAppSettings(nextAppSettings);
    const [syncedCourses, syncedTasks] = await Promise.all([
      syncCourseReminderIds(nextCourses),
      syncTaskReminderIds(nextTasks, nextAppSettings),
    ]);
    setCourses(syncedCourses);
    setTasks(syncedTasks);
    setPlans(nextPlans);
    setCompanion(nextCompanion);
    setAchievements(nextAchievements);
    setScheduleProfile(nextScheduleProfile);
    setFeedbackEntries(nextFeedbackEntries);
    setStats(calculateStudyStats(syncedTasks, nextCourses));
  }

  useEffect(() => {
    let mounted = true;
    initializeDatabase()
      .then(refresh)
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  async function upsertCourse(course: Course) {
    const previous = await getCourse(course.id);
    await cancelCourseReminder(previous?.notificationId);
    const nextCourse: Course = {
      ...course,
      isEdited: previous?.source === 'IMPORT' ? true : course.isEdited,
      importWarnings: course.source === 'IMPORT' ? courseImportWarningsFor({ ...course, isConflict: course.isConflict ?? false }) : [],
    };
    const notificationId = await scheduleCourseReminder(nextCourse);
    await saveCourse({ ...nextCourse, notificationId });
    await syncCourseImportWarnings();
    await refresh();
  }

  async function removeCourse(id: string) {
    const course = await getCourse(id);
    await cancelCourseReminder(course?.notificationId);
    await deleteCourseFromDb(id);
    await syncCourseImportWarnings();
    await refresh();
  }

  async function importCourses(nextCourses: Course[]) {
    await saveImportedCourses(nextCourses.map((course) => ({ ...course, reminderEnabled: false, notificationId: null })));
    await refresh();
  }

  async function addTask(task: TaskDraft) {
    const plannedDate = task.plannedDate ?? task.date;
    const plannedTime = task.plannedTime ?? null;
    const reminderConfig = task.reminderConfig ?? {
      enabled: plannedTime != null && (task.reminderEnabled ?? true),
      status: plannedTime != null && (task.reminderEnabled ?? true) ? 'DEFAULT' : 'DISABLED',
      mode: 'NORMAL',
      minutesBefore: normalizeReminderMinutes(task.reminderMinutesBefore),
      notificationId: task.notificationId ?? null,
      overdueNotificationId: task.overdueNotificationId ?? null,
    };
    const reminderEnabled = taskReminderEnabled(plannedTime, { ...task, reminderConfig });
    const nextTask: Task = {
      ...task,
      id: createTaskId(),
      status: task.status ?? 'todo',
      plannedDate,
      plannedTime,
      date: plannedDate,
      time: null,
      reminderTime: null,
      reminderEnabled,
      reminderMinutesBefore: reminderConfig.minutesBefore,
      notificationId: reminderConfig.notificationId ?? null,
      overdueNotificationId: reminderConfig.overdueNotificationId ?? null,
      reminderConfig: {
        ...reminderConfig,
        enabled: reminderEnabled,
      },
      deferredFrom: task.deferredFrom ?? null,
      snoozedUntil: task.snoozedUntil ?? null,
      lastReminderAt: task.lastReminderAt ?? null,
      lastXpRewardDate: task.lastXpRewardDate ?? null,
      completed: false,
      completedAt: null,
    };
    const normalizedTask = normalizeTask(nextTask);
    const reminderIds = await scheduleTaskReminders(normalizedTask, appSettings.defaultReminderMode);
    const savedTask = {
      ...normalizedTask,
      ...reminderIds,
      reminderConfig: {
        ...normalizedTask.reminderConfig,
        ...reminderIds,
      },
    };
    await saveTask(savedTask);
    await refresh();
    return savedTask;
  }

  async function updateTask(task: Task) {
    await cancelTaskReminders(task);
    const plannedTime = task.plannedTime ?? null;
    const reminderEnabled = taskReminderEnabled(plannedTime, task);
    const reminderConfig = {
      ...task.reminderConfig,
      enabled: reminderEnabled,
      minutesBefore: normalizeReminderMinutes(task.reminderConfig.minutesBefore ?? task.reminderMinutesBefore),
      notificationId: null,
      overdueNotificationId: null,
    };
    const nextTask: Task = {
      ...task,
      plannedTime,
      time: null,
      reminderTime: null,
      reminderEnabled,
      reminderMinutesBefore: reminderConfig.minutesBefore,
      notificationId: null,
      overdueNotificationId: null,
      reminderConfig,
    };
    const normalizedTask = normalizeTask(nextTask);
    const reminderIds = await scheduleTaskReminders(normalizedTask, appSettings.defaultReminderMode);
    const savedTask = {
      ...normalizedTask,
      ...reminderIds,
      reminderConfig: {
        ...normalizedTask.reminderConfig,
        ...reminderIds,
      },
    };
    await saveTask(savedTask);
    await refresh();
    return savedTask;
  }

  async function removeTask(task: Task) {
    await cancelTaskReminders(task);
    await deleteTaskFromDb(task.id);
    await refresh();
  }

  async function toggleTask(task: Task) {
    await cancelTaskReminders(task);
    const nextTask = await toggleTaskCompletion(task);
    if (nextTask.completed) {
      await saveTask({
        ...nextTask,
        notificationId: null,
        overdueNotificationId: null,
        reminderConfig: {
          ...nextTask.reminderConfig,
          notificationId: null,
          overdueNotificationId: null,
        },
      });
    } else {
      const reminderIds = await scheduleTaskReminders(nextTask, appSettings.defaultReminderMode);
      await saveTask({
        ...nextTask,
        ...reminderIds,
        reminderConfig: {
          ...nextTask.reminderConfig,
          ...reminderIds,
        },
      });
    }
    await refresh();
  }

  async function startTask(task: Task) {
    await saveTask({
      ...task,
      status: 'in_progress',
      completed: false,
      completedAt: null,
    });
    await refresh();
  }

  async function completeTask(task: Task) {
    await cancelTaskReminders(task);
    const nextTask = await toggleTaskCompletion({
      ...task,
      status: 'todo',
      completed: false,
      completedAt: null,
    });
    await saveTask({
      ...nextTask,
      notificationId: null,
      overdueNotificationId: null,
      reminderConfig: {
        ...nextTask.reminderConfig,
        notificationId: null,
        overdueNotificationId: null,
      },
    });
    await refresh();
  }

  async function deferTask(task: Task, targetDate = formatDateKey(addDays(new Date(), 1))) {
    await cancelTaskReminders(task);
    const nextTask: Task = {
      ...task,
      status: 'deferred',
      plannedDate: targetDate,
      plannedTime: task.plannedTime ?? null,
      date: targetDate,
      time: null,
      deferredFrom: task.deferredFrom ?? task.plannedDate ?? task.date,
      completed: false,
      completedAt: null,
      notificationId: null,
      overdueNotificationId: null,
      reminderConfig: {
        ...task.reminderConfig,
        notificationId: null,
        overdueNotificationId: null,
      },
    };
    const normalizedTask = normalizeTask(nextTask);
    const reminderIds = await scheduleTaskReminders(normalizedTask, appSettings.defaultReminderMode);
    await saveTask({
      ...normalizedTask,
      ...reminderIds,
      reminderConfig: {
        ...normalizedTask.reminderConfig,
        ...reminderIds,
      },
    });
    await refresh();
  }

  async function snoozeTask(task: Task, minutes = 30) {
    await cancelTaskReminders(task);
    const snoozedUntil = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    const nextTask: Task = {
      ...task,
      snoozedUntil,
      lastReminderAt: new Date().toISOString(),
      notificationId: null,
      overdueNotificationId: null,
      reminderConfig: {
        ...task.reminderConfig,
        notificationId: null,
        overdueNotificationId: null,
      },
    };
    const normalizedTask = normalizeTask(nextTask);
    const reminderIds = await scheduleTaskSnoozeReminder(normalizedTask, snoozedUntil, appSettings.defaultReminderMode);
    await saveTask({
      ...normalizedTask,
      ...reminderIds,
      reminderConfig: {
        ...normalizedTask.reminderConfig,
        ...reminderIds,
      },
    });
    await refresh();
  }

  async function addPlan(plan: Omit<Plan, 'id' | 'status'> & { id?: string; relatedTaskIds?: string[] }) {
    const nextPlan: Plan = {
      ...plan,
      id: plan.id ?? createPlanId(),
      relatedTaskIds: plan.relatedTaskIds ?? [],
      status: 'active',
    };
    await savePlan(nextPlan);
    await refresh();
    return nextPlan;
  }

  function createPlanDraftId() {
    return createPlanId();
  }

  async function updatePlan(plan: Plan) {
    await savePlan(plan);
    await refresh();
    return plan;
  }

  async function removePlan(plan: Plan) {
    await deletePlanFromDb(plan.id);
    await refresh();
  }

  async function updateSectionTime(section: number, startTime: string, endTime: string) {
    const timeRange = normalizeCourseTimeRange(startTime, endTime);
    if (!timeRange) {
      throw new Error('Invalid section time range');
    }

    const nextSections = scheduleProfile.sections.map((item): SchoolScheduleSection =>
      item.section === section ? { ...item, ...timeRange } : item
    );
    await saveScheduleProfile({
      ...scheduleProfile,
      sections: nextSections,
      updatedAt: new Date().toISOString(),
    });

    for (const course of courses) {
      if (course.startSection !== section && course.endSection !== section) {
        continue;
      }
      await cancelCourseReminder(course.notificationId);
      const nextCourse = {
        ...course,
        startTime: sectionTime(course.startSection, nextSections).startTime,
        endTime: sectionTime(course.endSection, nextSections).endTime,
      };
      const notificationId = await scheduleCourseReminder(nextCourse);
      await saveCourse({ ...nextCourse, notificationId });
    }

    await syncCourseImportWarnings();
    await refresh();
  }

  async function addFeedback(content: string, source?: SuggestionSource) {
    const entry: FeedbackEntry = {
      id: createFeedbackId(),
      source: source ?? null,
      content,
      diagnostics: [
        `课程数：${courses.length}`,
        `任务数：${tasks.length}`,
        `进行中任务：${tasks.filter((task) => task.status === 'in_progress').length}`,
        `延期任务：${tasks.filter((task) => task.status === 'deferred').length}`,
        `计划数：${plans.length}`,
        `本周完成率：${stats.completionRate}%`,
        `作息版本：${scheduleProfile.updatedAt}`,
      ].join('\n'),
      createdAt: new Date().toISOString(),
      exportedAt: null,
    };
    await saveFeedbackEntry(entry);
    await refresh();
    return entry;
  }

  async function cancelAllReminders() {
    const courseNotificationIds = Array.from(
      new Set(courses.map((course) => course.notificationId).filter((id): id is string => Boolean(id)))
    );
    await Promise.all([
      ...tasks.map((task) => cancelTaskReminders(task)),
      ...courseNotificationIds.map((notificationId) => cancelCourseReminder(notificationId)),
    ]);
  }

  async function exportBackup() {
    return exportLocalData();
  }

  async function restoreBackup(backup: PetPlanBackup) {
    await cancelAllReminders();
    await restoreLocalData(backup);
    await refresh();
  }

  async function clearAllData() {
    await cancelAllReminders();
    await clearLocalData();
    await refresh();
  }

  async function rescheduleTasksForSettings(settings: AppSettings) {
    for (const task of tasks) {
      await cancelTaskReminders(task);
      const normalizedTask = normalizeTask({
        ...task,
        notificationId: null,
        overdueNotificationId: null,
        reminderConfig: {
          ...task.reminderConfig,
          notificationId: null,
          overdueNotificationId: null,
        },
      });
      const reminderIds = await scheduleTaskReminders(normalizedTask, settings.defaultReminderMode);
      await saveTask({
        ...normalizedTask,
        ...reminderIds,
        reminderConfig: {
          ...normalizedTask.reminderConfig,
          ...reminderIds,
        },
      });
    }
  }

  async function updateAppSettings(settings: AppSettings) {
    await saveAppSettings(settings);
    setAppSettings(settings);
    await rescheduleTasksForSettings(settings);
    await refresh();
  }

  async function testTaskReminder(mode = appSettings.defaultReminderMode) {
    return sendTestTaskReminder(mode);
  }

  const value = useMemo(
    () => ({
      loading,
      courses,
      tasks,
      plans,
      companion,
      achievements,
      scheduleProfile,
      feedbackEntries,
      stats,
      appSettings,
      refresh,
      upsertCourse,
      removeCourse,
      importCourses,
      addTask,
      updateTask,
      removeTask,
      toggleTask,
      startTask,
      completeTask,
      deferTask,
      snoozeTask,
      createPlanDraftId,
      addPlan,
      updatePlan,
      removePlan,
      updateSectionTime,
      addFeedback,
      exportBackup,
      restoreBackup,
      clearAllData,
      updateAppSettings,
      testTaskReminder,
    }),
    [loading, courses, tasks, plans, companion, achievements, scheduleProfile, feedbackEntries, stats, appSettings]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppData() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppData must be used inside AppProvider');
  }
  return context;
}

export function createEmptyCourse(): Course {
  return {
    id: createCourseId(),
    name: '',
    teacher: null,
    location: null,
    weekDay: 1,
    startSection: 1,
    endSection: 2,
    startTime: '08:15',
    endTime: '09:55',
    startWeek: 1,
    endWeek: 16,
    color: defaultCourseColor(),
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    notificationId: null,
    source: 'MANUAL',
    importStatus: null,
    importBatchId: null,
    isEdited: true,
    isConflict: false,
    importWarnings: [],
    sourceTemplate: 'manual',
    rawText: null,
    groupId: null,
    isCandidate: false,
    campus: null,
    weekPattern: '1-16',
  };
}
