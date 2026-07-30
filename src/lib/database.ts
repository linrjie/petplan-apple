import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

import { courseSections } from '../constants/course';
import { courseColors } from '../constants/theme';
import { assertValidBackup, prepareRestoredCourse, prepareRestoredTask } from '../services/backupRules';
import { courseHasTimeConflict, courseImportIdentity, courseImportWarningsFor, normalizeCourse, normalizeScheduleProfile } from '../services/courseRules';
import { COMPLETE_TASK_EXP, companionDisplayFromExperience, shouldRewardTaskXp } from '../services/companionRules';
import { normalizePlan, removeTaskFromPlans } from '../services/planRules';
import { normalizeTask, taskStatusFromValue } from '../services/taskRules';
import type {
  Achievement,
  AppSettings,
  CompanionState,
  Course,
  FeedbackEntry,
  Plan,
  PlanType,
  ReminderConfig,
  SchoolScheduleProfile,
  Task,
} from '../types/models';
import { formatDateKey } from '../utils/date';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

interface WebStore {
  courses: Course[];
  tasks: Task[];
  plans: Plan[];
  companion: CompanionState | null;
  achievements: Achievement[];
  scheduleProfile: SchoolScheduleProfile | null;
  feedbackEntries: FeedbackEntry[];
  appSettings?: AppSettings | null;
}

let webStore: WebStore = {
  courses: [],
  tasks: [],
  plans: [],
  companion: null,
  achievements: [],
  scheduleProfile: null,
  feedbackEntries: [],
};

const webStoreKey = 'petplan-web-store-v1';
const defaultAppSettings: AppSettings = {
  defaultReminderMode: 'NORMAL',
};

export interface PetPlanBackup {
  version: 4;
  exportedAt: string;
  data: WebStore;
}

export function normalizeAppSettings(settings?: Partial<AppSettings> | null): AppSettings {
  return {
    defaultReminderMode: settings?.defaultReminderMode === 'ALARM' ? 'ALARM' : 'NORMAL',
  };
}

function getDb() {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync('petplan.db');
  }
  return dbPromise;
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toBool(value: number | boolean | null | undefined) {
  return value === true || value === 1;
}

function parseJsonOrNull(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function parseJsonOrFallback<T>(value: unknown, fallback: T): T {
  const parsed = parseJsonOrNull(value);
  return parsed == null ? fallback : (parsed as T);
}

function isWeb() {
  return Platform.OS === 'web';
}

function loadWebStore() {
  if (!isWeb()) {
    return;
  }

  const raw = globalThis.localStorage?.getItem(webStoreKey);
  if (raw) {
    webStore = parseJsonOrFallback(raw, webStore);
  }
  normalizeWebStore();
}

function persistWebStore() {
  if (!isWeb()) {
    return;
  }

  globalThis.localStorage?.setItem(webStoreKey, JSON.stringify(webStore));
}

function defaultScheduleProfile(): SchoolScheduleProfile {
  return {
    id: 'default',
    name: '常用 12 节作息',
    sections: courseSections,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeWebStore() {
  webStore.scheduleProfile = normalizeScheduleProfile(webStore.scheduleProfile ?? defaultScheduleProfile());
  webStore.feedbackEntries = Array.isArray(webStore.feedbackEntries) ? webStore.feedbackEntries : [];
  webStore.appSettings = normalizeAppSettings(webStore.appSettings);
  webStore.courses = Array.isArray(webStore.courses) ? webStore.courses.map(normalizeCourse) : [];
  webStore.tasks = (Array.isArray(webStore.tasks) ? webStore.tasks : []).map((task) => ({
    ...normalizeTask(task),
  }));
  webStore.plans = Array.isArray(webStore.plans) ? webStore.plans.map(normalizePlan) : [];
}

function mapCourse(row: any): Course {
  return normalizeCourse({
    id: row.id,
    name: row.name,
    teacher: row.teacher,
    location: row.location,
    weekDay: Number(row.week_day),
    startSection: Number(row.start_section),
    endSection: Number(row.end_section),
    startTime: row.start_time,
    endTime: row.end_time,
    startWeek: Number(row.start_week),
    endWeek: Number(row.end_week),
    color: row.color,
    reminderEnabled: toBool(row.reminder_enabled),
    reminderMinutesBefore: Number(row.reminder_minutes_before),
    notificationId: row.notification_id,
    source: row.source ?? 'manual',
    importStatus: row.import_status ?? null,
    importBatchId: row.import_batch_id ?? null,
    isEdited: toBool(row.is_edited),
    isConflict: toBool(row.is_conflict),
    importWarnings: parseJsonOrFallback(row.import_warnings_json, []),
    sourceTemplate: row.source_template ?? 'manual',
    rawText: row.raw_text ?? null,
    groupId: row.group_id ?? null,
    isCandidate: toBool(row.is_candidate),
    campus: row.campus ?? null,
    weekPattern: row.week_pattern ?? `${row.start_week}-${row.end_week}`,
  });
}

function mapTask(row: any): Task {
  const completed = toBool(row.completed);
  const fallbackReminderConfig: ReminderConfig = {
    enabled: toBool(row.reminder_enabled),
    status: toBool(row.reminder_enabled) ? 'DEFAULT' : 'DISABLED',
    mode: 'NORMAL',
    minutesBefore: Number(row.reminder_minutes_before ?? 10),
    notificationId: row.notification_id,
    overdueNotificationId: row.overdue_notification_id,
  };
  const parsedReminderConfig = parseJsonOrNull(row.reminder_config_json);
  const reminderConfig =
    parsedReminderConfig && typeof parsedReminderConfig === 'object'
      ? { ...fallbackReminderConfig, ...(parsedReminderConfig as Partial<ReminderConfig>) }
      : fallbackReminderConfig;

  return normalizeTask({
    id: row.id,
    title: row.title,
    status: taskStatusFromValue(row.status, completed),
    plannedDate: row.planned_date ?? row.date,
    plannedTime: row.planned_time ?? row.time ?? row.reminder_time,
    date: row.date,
    time: row.time,
    reminderTime: row.reminder_time,
    reminderEnabled: toBool(row.reminder_enabled),
    reminderMinutesBefore: row.reminder_minutes_before === null ? null : Number(row.reminder_minutes_before ?? 10),
    notificationId: row.notification_id,
    overdueNotificationId: row.overdue_notification_id,
    repeatRule: row.repeat_rule,
    reminderConfig,
    sourcePlanId: row.source_plan_id ?? null,
    deferredFrom: row.deferred_from ?? null,
    snoozedUntil: row.snoozed_until ?? null,
    lastReminderAt: row.last_reminder_at ?? null,
    lastXpRewardDate: row.last_xp_reward_date ?? null,
    completed,
    completedAt: row.completed_at,
  });
}

function mapPlan(row: any): Plan {
  return normalizePlan({
    id: row.id,
    type: row.type as PlanType,
    title: row.title,
    description: row.description,
    relatedTaskIds: parseJsonOrFallback(row.related_task_ids, []),
    status: row.status,
  });
}

async function addColumnIfMissing(db: SQLite.SQLiteDatabase, table: string, column: string, definition: string) {
  const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!columns.some((item) => item.name === column)) {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function migrateV2Schema(db: SQLite.SQLiteDatabase) {
  await addColumnIfMissing(db, 'courses', 'source', 'TEXT');
  await addColumnIfMissing(db, 'courses', 'source_template', 'TEXT');
  await addColumnIfMissing(db, 'courses', 'raw_text', 'TEXT');
  await addColumnIfMissing(db, 'courses', 'group_id', 'TEXT');
  await addColumnIfMissing(db, 'courses', 'is_candidate', 'INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing(db, 'courses', 'campus', 'TEXT');
  await addColumnIfMissing(db, 'courses', 'week_pattern', 'TEXT');
  await addColumnIfMissing(db, 'courses', 'import_status', 'TEXT');
  await addColumnIfMissing(db, 'courses', 'import_batch_id', 'TEXT');
  await addColumnIfMissing(db, 'courses', 'is_edited', 'INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing(db, 'courses', 'is_conflict', 'INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing(db, 'courses', 'import_warnings_json', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'reminder_enabled', 'INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing(db, 'tasks', 'reminder_minutes_before', 'INTEGER NOT NULL DEFAULT 10');
  await addColumnIfMissing(db, 'tasks', 'notification_id', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'overdue_notification_id', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'status', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'planned_date', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'planned_time', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'deferred_from', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'snoozed_until', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'last_reminder_at', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'last_xp_reward_date', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'reminder_config_json', 'TEXT');
  await addColumnIfMissing(db, 'tasks', 'source_plan_id', 'TEXT');
  await db.runAsync("UPDATE tasks SET status = CASE WHEN completed = 1 THEN 'completed' ELSE 'todo' END WHERE status IS NULL");
  await db.runAsync('UPDATE tasks SET planned_date = date WHERE planned_date IS NULL');
  await db.runAsync('UPDATE tasks SET planned_time = COALESCE(time, reminder_time) WHERE planned_time IS NULL AND (time IS NOT NULL OR reminder_time IS NOT NULL)');
  await db.runAsync('UPDATE tasks SET time = NULL, reminder_time = NULL WHERE time IS NOT NULL OR reminder_time IS NOT NULL');
}

export async function initializeDatabase() {
  if (isWeb()) {
    loadWebStore();
    await seedWebIfNeeded();
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      teacher TEXT,
      location TEXT,
      week_day INTEGER NOT NULL,
      start_section INTEGER NOT NULL,
      end_section INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      start_week INTEGER NOT NULL,
      end_week INTEGER NOT NULL,
      color TEXT NOT NULL,
      reminder_enabled INTEGER NOT NULL,
      reminder_minutes_before INTEGER NOT NULL,
      notification_id TEXT,
      source TEXT,
      source_template TEXT,
      raw_text TEXT,
      group_id TEXT,
      is_candidate INTEGER NOT NULL DEFAULT 0,
      campus TEXT,
      week_pattern TEXT,
      import_status TEXT,
      import_batch_id TEXT,
      is_edited INTEGER NOT NULL DEFAULT 0,
      is_conflict INTEGER NOT NULL DEFAULT 0,
      import_warnings_json TEXT
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      status TEXT,
      planned_date TEXT,
      planned_time TEXT,
      date TEXT NOT NULL,
      time TEXT,
      reminder_time TEXT,
      reminder_enabled INTEGER NOT NULL DEFAULT 0,
      reminder_minutes_before INTEGER NOT NULL DEFAULT 10,
      notification_id TEXT,
      overdue_notification_id TEXT,
      repeat_rule TEXT,
      reminder_config_json TEXT,
      source_plan_id TEXT,
      deferred_from TEXT,
      snoozed_until TEXT,
      last_reminder_at TEXT,
      last_xp_reward_date TEXT,
      completed INTEGER NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      related_task_ids TEXT NOT NULL,
      status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS companion_state (
      id TEXT PRIMARY KEY NOT NULL,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      level INTEGER NOT NULL,
      experience INTEGER NOT NULL,
      streak_days INTEGER NOT NULL,
      last_interaction TEXT
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY NOT NULL,
      type TEXT NOT NULL,
      condition TEXT NOT NULL,
      unlocked INTEGER NOT NULL,
      unlocked_time TEXT
    );

    CREATE TABLE IF NOT EXISTS schedule_profile (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      sections_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback_entries (
      id TEXT PRIMARY KEY NOT NULL,
      source TEXT,
      content TEXT NOT NULL,
      diagnostics TEXT NOT NULL,
      created_at TEXT NOT NULL,
      exported_at TEXT
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  await migrateV2Schema(db);
  await seedIfNeeded();
}

async function seedWebIfNeeded() {
  webStore.scheduleProfile ??= defaultScheduleProfile();
  webStore.feedbackEntries ??= [];
  webStore.appSettings = normalizeAppSettings(webStore.appSettings);

  if (!webStore.companion) {
    webStore.companion = {
      type: 'blue-star-bunny',
      name: '星绒',
      level: 1,
      experience: 0,
      streakDays: 0,
      lastInteraction: new Date().toISOString(),
    };
  }

  if (!webStore.tasks.length) {
    webStore.tasks.push(normalizeTask({
      id: createId('task'),
      title: '整理今天的学习安排',
      status: 'todo',
      plannedDate: formatDateKey(new Date()),
      plannedTime: '09:00',
      date: formatDateKey(new Date()),
      time: '09:00',
      reminderTime: null,
      reminderEnabled: false,
      reminderMinutesBefore: 10,
      notificationId: null,
      overdueNotificationId: null,
      repeatRule: null,
      reminderConfig: {
        enabled: false,
        status: 'DISABLED',
        mode: 'NORMAL',
        minutesBefore: 10,
        notificationId: null,
        overdueNotificationId: null,
      },
      deferredFrom: null,
      snoozedUntil: null,
      lastReminderAt: null,
      lastXpRewardDate: null,
      completed: false,
      completedAt: null,
    }));
  }

  if (!webStore.plans.length) {
    webStore.plans.push({
      id: createId('plan'),
      type: 'week',
      title: '完成 PetPlan 出厂检查',
      description: '把任务、计划、课表、提醒和数据治理逐项跑通。',
      relatedTaskIds: [],
      status: 'active',
    });
  }
}

async function seedIfNeeded() {
  const db = await getDb();
  const scheduleCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM schedule_profile');
  if (!scheduleCount?.count) {
    const profile = defaultScheduleProfile();
    await saveScheduleProfile(profile);
  }

  const companionCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM companion_state');
  if (!companionCount?.count) {
    await db.runAsync(
      'INSERT INTO companion_state (id, type, name, level, experience, streak_days, last_interaction) VALUES (?, ?, ?, ?, ?, ?, ?)',
      'default',
      'blue-star-bunny',
      '星绒',
      1,
      0,
      0,
      new Date().toISOString()
    );
  }

  const taskCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM tasks');
  if (!taskCount?.count) {
    await saveTask({
      id: createId('task'),
      title: '整理今天的学习安排',
      status: 'todo',
      plannedDate: formatDateKey(new Date()),
      plannedTime: '09:00',
      date: formatDateKey(new Date()),
      time: '09:00',
      reminderTime: null,
      reminderEnabled: false,
      reminderMinutesBefore: 10,
      notificationId: null,
      overdueNotificationId: null,
      repeatRule: null,
      reminderConfig: {
        enabled: false,
        status: 'DISABLED',
        mode: 'NORMAL',
        minutesBefore: 10,
        notificationId: null,
        overdueNotificationId: null,
      },
      deferredFrom: null,
      snoozedUntil: null,
      lastReminderAt: null,
      lastXpRewardDate: null,
      completed: false,
      completedAt: null,
    });
  }

  const planCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM plans');
  if (!planCount?.count) {
    await savePlan({
      id: createId('plan'),
      type: 'week',
      title: '完成 PetPlan 出厂检查',
      description: '把任务、计划、课表、提醒和数据治理逐项跑通。',
      relatedTaskIds: [],
      status: 'active',
    });
  }
}

export async function listCourses() {
  if (isWeb()) {
    return [...webStore.courses].sort((a, b) => a.weekDay - b.weekDay || a.startSection - b.startSection);
  }

  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM courses ORDER BY week_day, start_section, name');
  return rows.map(mapCourse);
}

export async function saveCourse(course: Course) {
  const normalized = normalizeCourse(course);
  if (isWeb()) {
    webStore.courses = [...webStore.courses.filter((item) => item.id !== normalized.id), normalized];
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO courses (
      id, name, teacher, location, week_day, start_section, end_section, start_time, end_time,
      start_week, end_week, color, reminder_enabled, reminder_minutes_before, notification_id,
      source, source_template, raw_text, group_id, is_candidate, campus, week_pattern,
      import_status, import_batch_id, is_edited, is_conflict, import_warnings_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    normalized.id,
    normalized.name,
    normalized.teacher ?? null,
    normalized.location ?? null,
    normalized.weekDay,
    normalized.startSection,
    normalized.endSection,
    normalized.startTime,
    normalized.endTime,
    normalized.startWeek,
    normalized.endWeek,
    normalized.color,
    normalized.reminderEnabled ? 1 : 0,
    normalized.reminderMinutesBefore,
    normalized.notificationId ?? null,
    normalized.source ?? 'manual',
    normalized.sourceTemplate ?? 'manual',
    normalized.rawText ?? null,
    normalized.groupId ?? null,
    normalized.isCandidate ? 1 : 0,
    normalized.campus ?? null,
    normalized.weekPattern ?? `${normalized.startWeek}-${normalized.endWeek}`,
    normalized.importStatus ?? null,
    normalized.importBatchId ?? null,
    normalized.isEdited ? 1 : 0,
    normalized.isConflict ? 1 : 0,
    JSON.stringify(normalized.importWarnings ?? [])
  );
}

export async function deleteCourse(id: string) {
  if (isWeb()) {
    webStore.courses = webStore.courses.filter((course) => course.id !== id);
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync('DELETE FROM courses WHERE id = ?', id);
}

export async function getCourse(id: string) {
  if (isWeb()) {
    return webStore.courses.find((course) => course.id === id) ?? null;
  }

  const db = await getDb();
  const row = await db.getFirstAsync<any>('SELECT * FROM courses WHERE id = ?', id);
  return row ? mapCourse(row) : null;
}

export async function saveImportedCourses(courses: Course[]) {
  const existingCourses = await listCourses();
  const mergedCourses = [...existingCourses];

  for (const course of courses.map(normalizeCourse)) {
    const identity = courseImportIdentity(course);
    const existingIndex = mergedCourses.findIndex(
      (item) => item.source === 'IMPORT' && courseImportIdentity(item) === identity
    );
    if (existingIndex >= 0) {
      if (!mergedCourses[existingIndex].isEdited) {
        mergedCourses[existingIndex] = {
          ...course,
          id: mergedCourses[existingIndex].id,
          notificationId: null,
        };
      }
      continue;
    }
    mergedCourses.push(course);
  }

  const normalizedCourses = mergedCourses.map((course) => {
    const base = normalizeCourse(course);
    const isConflict = courseHasTimeConflict(base, mergedCourses.map(normalizeCourse));
    return {
      ...base,
      isConflict,
      importWarnings: base.source === 'IMPORT' ? courseImportWarningsFor(base, isConflict) : [],
    };
  });

  for (const course of normalizedCourses) {
    await saveCourse(course);
  }
}

export async function getScheduleProfile(): Promise<SchoolScheduleProfile> {
  if (isWeb()) {
    return normalizeScheduleProfile(webStore.scheduleProfile ?? defaultScheduleProfile());
  }

  const db = await getDb();
  const row = await db.getFirstAsync<any>('SELECT * FROM schedule_profile WHERE id = ?', 'default');
  if (!row) {
    return defaultScheduleProfile();
  }

  return normalizeScheduleProfile({
    id: row.id,
    name: row.name,
    sections: parseJsonOrFallback(row.sections_json, []),
    updatedAt: row.updated_at,
  });
}

export async function saveScheduleProfile(profile: SchoolScheduleProfile) {
  const normalized = normalizeScheduleProfile(profile);
  if (isWeb()) {
    webStore.scheduleProfile = normalized;
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO schedule_profile (id, name, sections_json, updated_at) VALUES (?, ?, ?, ?)',
    normalized.id,
    normalized.name,
    JSON.stringify(normalized.sections),
    normalized.updatedAt
  );
}

export async function getAppSettings(): Promise<AppSettings> {
  if (isWeb()) {
    return normalizeAppSettings(webStore.appSettings);
  }

  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', 'settings');
  return normalizeAppSettings(parseJsonOrFallback(row?.value, defaultAppSettings));
}

export async function saveAppSettings(settings: AppSettings) {
  const normalized = normalizeAppSettings(settings);
  if (isWeb()) {
    webStore.appSettings = normalized;
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
    'settings',
    JSON.stringify(normalized)
  );
}

export async function listTasks() {
  if (isWeb()) {
    return [...webStore.tasks]
      .map((task) => normalizeTask(task))
      .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || (a.plannedTime ?? '').localeCompare(b.plannedTime ?? ''));
  }

  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM tasks ORDER BY planned_date, planned_time');
  return rows.map(mapTask);
}

export async function saveTask(task: Task) {
  const normalized = normalizeTask(task);
  if (isWeb()) {
    webStore.tasks = [...webStore.tasks.filter((item) => item.id !== normalized.id), normalized];
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO tasks (
      id, title, status, planned_date, planned_time, date, time, reminder_time,
      reminder_enabled, reminder_minutes_before, notification_id, overdue_notification_id,
      repeat_rule, reminder_config_json, source_plan_id, deferred_from, snoozed_until, last_reminder_at, last_xp_reward_date,
      completed, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    normalized.id,
    normalized.title,
    normalized.status,
    normalized.plannedDate,
    normalized.plannedTime ?? null,
    normalized.date,
    normalized.time ?? null,
    normalized.reminderTime ?? null,
    normalized.reminderConfig.enabled ? 1 : 0,
    normalized.reminderConfig.minutesBefore,
    normalized.reminderConfig.notificationId ?? null,
    normalized.reminderConfig.overdueNotificationId ?? null,
    normalized.repeatRule ?? null,
    JSON.stringify(normalized.reminderConfig),
    normalized.sourcePlanId ?? null,
    normalized.deferredFrom ?? null,
    normalized.snoozedUntil ?? null,
    normalized.lastReminderAt ?? null,
    normalized.lastXpRewardDate ?? null,
    normalized.completed ? 1 : 0,
    normalized.completedAt ?? null
  );
}

export async function deleteTask(id: string) {
  if (isWeb()) {
    webStore.tasks = webStore.tasks.filter((task) => task.id !== id);
    webStore.plans = removeTaskFromPlans(webStore.plans, id);
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync('DELETE FROM tasks WHERE id = ?', id);
  const plans = await listPlans();
  for (const plan of plans) {
    if (plan.relatedTaskIds.includes(id)) {
      await savePlan({
        ...plan,
        relatedTaskIds: plan.relatedTaskIds.filter((taskId) => taskId !== id),
      });
    }
  }
}

export async function toggleTaskCompletion(task: Task) {
  const current = normalizeTask(task);
  const completed = current.status !== 'completed';
  const rewardDate = current.plannedDate;
  const shouldReward = completed && shouldRewardTaskXp(current, rewardDate);
  const nextTask: Task = {
    ...current,
    status: completed ? 'completed' : 'todo',
    completed,
    completedAt: completed ? new Date().toISOString() : null,
    lastXpRewardDate: shouldReward ? rewardDate : current.lastXpRewardDate ?? null,
  };
  await saveTask(nextTask);

  if (shouldReward) {
    await rewardCompanion();
  }

  return nextTask;
}

async function rewardCompanion() {
  const companion = await getCompanionState();
  const nextExperience = companion.experience + COMPLETE_TASK_EXP;
  const nextLevel = companionDisplayFromExperience(nextExperience).displayLevel;
  await saveCompanionState({
    ...companion,
    experience: nextExperience,
    level: nextLevel,
    streakDays: companion.streakDays + 1,
    lastInteraction: new Date().toISOString(),
  });
}

export async function listPlans() {
  if (isWeb()) {
    return [...webStore.plans]
      .map(normalizePlan)
      .sort((a, b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title));
  }

  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM plans ORDER BY type, title');
  return rows.map(mapPlan);
}

export async function savePlan(plan: Plan) {
  const normalized = normalizePlan(plan);
  if (isWeb()) {
    webStore.plans = [...webStore.plans.filter((item) => item.id !== normalized.id), normalized];
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO plans (id, type, title, description, related_task_ids, status) VALUES (?, ?, ?, ?, ?, ?)',
    normalized.id,
    normalized.type,
    normalized.title,
    normalized.description ?? null,
    JSON.stringify(normalized.relatedTaskIds),
    normalized.status
  );
}

export async function deletePlan(id: string) {
  if (isWeb()) {
    webStore.plans = webStore.plans.filter((plan) => plan.id !== id);
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync('DELETE FROM plans WHERE id = ?', id);
}

export async function exportLocalData(): Promise<PetPlanBackup> {
  return {
    version: 4,
    exportedAt: new Date().toISOString(),
    data: {
      courses: await listCourses(),
      tasks: await listTasks(),
      plans: await listPlans(),
      companion: await getCompanionState(),
      achievements: await listAchievements(),
      scheduleProfile: await getScheduleProfile(),
      feedbackEntries: await listFeedbackEntries(),
      appSettings: await getAppSettings(),
    },
  };
}

async function clearNativeTables(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`
    DELETE FROM courses;
    DELETE FROM tasks;
    DELETE FROM plans;
    DELETE FROM companion_state;
    DELETE FROM achievements;
    DELETE FROM schedule_profile;
    DELETE FROM feedback_entries;
    DELETE FROM app_settings;
  `);
}

export async function clearLocalData() {
  if (isWeb()) {
    webStore = {
      courses: [],
      tasks: [],
      plans: [],
      companion: null,
      achievements: [],
      scheduleProfile: null,
    feedbackEntries: [],
    appSettings: null,
    };
    persistWebStore();
    await seedWebIfNeeded();
    persistWebStore();
    return;
  }

  const db = await getDb();
  await clearNativeTables(db);
  await seedIfNeeded();
}

export async function restoreLocalData(backup: PetPlanBackup) {
  assertValidBackup(backup);

  if (isWeb()) {
    webStore = {
      courses: (backup.data.courses ?? []).map(prepareRestoredCourse),
      tasks: (backup.data.tasks ?? []).map(prepareRestoredTask),
      plans: (backup.data.plans ?? []).map(normalizePlan),
      companion: backup.data.companion ?? null,
      achievements: backup.data.achievements ?? [],
      scheduleProfile: backup.data.scheduleProfile ?? null,
      feedbackEntries: backup.data.feedbackEntries ?? [],
      appSettings: normalizeAppSettings(backup.data.appSettings),
    };
    normalizeWebStore();
    persistWebStore();
    return;
  }

  const db = await getDb();
  await clearNativeTables(db);
  for (const course of backup.data.courses ?? []) {
    await saveCourse(prepareRestoredCourse(course));
  }
  for (const task of backup.data.tasks ?? []) {
    await saveTask(prepareRestoredTask(task));
  }
  for (const plan of backup.data.plans ?? []) {
    await savePlan(normalizePlan(plan));
  }
  if (backup.data.companion) {
    await saveCompanionState(backup.data.companion);
  }
  if (backup.data.scheduleProfile) {
    await saveScheduleProfile(backup.data.scheduleProfile);
  }
  for (const achievement of backup.data.achievements ?? []) {
    await db.runAsync(
      'INSERT OR REPLACE INTO achievements (id, type, condition, unlocked, unlocked_time) VALUES (?, ?, ?, ?, ?)',
      achievement.id,
      achievement.type,
      achievement.condition,
      achievement.unlocked ? 1 : 0,
      achievement.unlockedTime ?? null
    );
  }
  for (const entry of backup.data.feedbackEntries ?? []) {
    await saveFeedbackEntry(entry);
  }
  await saveAppSettings(normalizeAppSettings(backup.data.appSettings));
  await seedIfNeeded();
}

export async function getCompanionState(): Promise<CompanionState> {
  if (isWeb()) {
    return webStore.companion ?? {
      type: 'blue-star-bunny',
      name: '星绒',
      level: 1,
      experience: 0,
      streakDays: 0,
      lastInteraction: new Date().toISOString(),
    };
  }

  const db = await getDb();
  const row = await db.getFirstAsync<any>('SELECT * FROM companion_state WHERE id = ?', 'default');
  if (!row) {
    return {
      type: 'blue-star-bunny',
      name: '星绒',
      level: 1,
      experience: 0,
      streakDays: 0,
      lastInteraction: new Date().toISOString(),
    };
  }

  return {
    type: row.type,
    name: row.name,
    level: Number(row.level),
    experience: Number(row.experience),
    streakDays: Number(row.streak_days),
    lastInteraction: row.last_interaction,
  };
}

export async function saveCompanionState(companion: CompanionState) {
  if (isWeb()) {
    webStore.companion = companion;
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO companion_state (id, type, name, level, experience, streak_days, last_interaction) VALUES (?, ?, ?, ?, ?, ?, ?)',
    'default',
    companion.type,
    companion.name,
    companion.level,
    companion.experience,
    companion.streakDays,
    companion.lastInteraction ?? null
  );
}

export async function listAchievements(): Promise<Achievement[]> {
  if (isWeb()) {
    return webStore.achievements.length
      ? webStore.achievements
      : [
          {
            id: 'first-week',
            type: 'streak',
            condition: '连续打卡 7 天',
            unlocked: false,
          },
          {
            id: 'first-course',
            type: 'course',
            condition: '导入或添加第一门课程',
            unlocked: false,
          },
        ];
  }

  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM achievements ORDER BY unlocked DESC, type');
  if (!rows.length) {
    return [
      {
        id: 'first-week',
        type: 'streak',
        condition: '连续打卡 7 天',
        unlocked: false,
      },
      {
        id: 'first-course',
        type: 'course',
        condition: '导入或添加第一门课程',
        unlocked: false,
      },
    ];
  }

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    condition: row.condition,
    unlocked: toBool(row.unlocked),
    unlockedTime: row.unlocked_time,
  }));
}

export async function listFeedbackEntries() {
  if (isWeb()) {
    return [...webStore.feedbackEntries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM feedback_entries ORDER BY created_at DESC');
  return rows.map((row) => ({
    id: row.id,
    source: row.source,
    content: row.content,
    diagnostics: row.diagnostics,
    createdAt: row.created_at,
    exportedAt: row.exported_at,
  }));
}

export async function saveFeedbackEntry(entry: FeedbackEntry) {
  if (isWeb()) {
    webStore.feedbackEntries = [entry, ...webStore.feedbackEntries.filter((item) => item.id !== entry.id)];
    persistWebStore();
    return;
  }

  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO feedback_entries (id, source, content, diagnostics, created_at, exported_at) VALUES (?, ?, ?, ?, ?, ?)',
    entry.id,
    entry.source ?? null,
    entry.content,
    entry.diagnostics,
    entry.createdAt,
    entry.exportedAt ?? null
  );
}

export function createCourseId() {
  return createId('course');
}

export function createTaskId() {
  return createId('task');
}

export function createPlanId() {
  return createId('plan');
}

export function createFeedbackId() {
  return createId('feedback');
}

export function defaultCourseColor(index = 0) {
  return courseColors[index % courseColors.length];
}
