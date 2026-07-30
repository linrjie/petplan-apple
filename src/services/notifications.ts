import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { normalizeCourse } from './courseRules';
import { createTaskReminderPlan, effectiveReminderMode, taskReminderIsSchedulable } from './notificationRules';
import type { Course, ReminderMode, Task } from '../types/models';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureNotificationPermission() {
  if (Platform.OS === 'web') {
    return false;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('petplan-course', {
      name: '课程提醒',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 180, 120, 180],
      lightColor: '#6AAFE6',
    });
    await Notifications.setNotificationChannelAsync('petplan-task', {
      name: '任务提醒',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 140, 100, 140],
      lightColor: '#FFD36A',
    });
    await Notifications.setNotificationChannelAsync('petplan-task-alarm', {
      name: 'PetPlan 闹钟提醒',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 260, 120, 260, 120, 420],
      lightColor: '#FF5A7A',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) {
    return true;
  }

  const requested = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: false,
      allowSound: true,
    },
  });
  return requested.granted;
}

function subtractMinutes(time: string, minutes: number) {
  const [hourText, minuteText] = time.split(':');
  const date = new Date();
  date.setHours(Number(hourText), Number(minuteText), 0, 0);
  date.setMinutes(date.getMinutes() - minutes);
  return {
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

function taskChannelId(mode: ReminderMode) {
  return mode === 'ALARM' ? 'petplan-task-alarm' : 'petplan-task';
}

function taskNotificationContent(
  task: Task,
  type: 'task-before' | 'task-due' | 'task-snooze' | 'task-test',
  title: string,
  body: string,
  mode: ReminderMode
): Notifications.NotificationContentInput {
  const alarm = mode === 'ALARM';
  return {
    title,
    body,
    sound: true,
    priority: alarm ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
    vibrate: alarm ? [0, 260, 120, 260, 120, 420] : [0, 140, 100, 140],
    autoDismiss: !alarm,
    color: alarm ? '#FF5A7A' : '#FFD36A',
    data: {
      taskId: task.id,
      type,
      reminderMode: mode,
    },
  };
}

export async function scheduleCourseReminder(course: Course) {
  const normalizedCourse = normalizeCourse(course);
  if (!normalizedCourse.reminderEnabled || Platform.OS === 'web') {
    return null;
  }

  const granted = await ensureNotificationPermission();
  if (!granted) {
    return null;
  }

  const { hour, minute } = subtractMinutes(normalizedCourse.startTime, normalizedCourse.reminderMinutesBefore);

  return Notifications.scheduleNotificationAsync({
    content: {
      title: '星绒提醒你',
      body: `还有 ${normalizedCourse.reminderMinutesBefore} 分钟开始上课啦：${normalizedCourse.name}${normalizedCourse.location ? `，地点：${normalizedCourse.location}` : ''}`,
      data: {
        courseId: normalizedCourse.id,
        type: 'course',
      },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      channelId: 'petplan-course',
      weekday: normalizedCourse.weekDay === 7 ? 1 : normalizedCourse.weekDay + 1,
      hour,
      minute,
    } as Notifications.NotificationTriggerInput,
  });
}

export async function cancelCourseReminder(notificationId?: string | null) {
  if (!notificationId || Platform.OS === 'web') {
    return;
  }

  await Notifications.cancelScheduledNotificationAsync(notificationId);
}

export async function scheduleTaskReminders(task: Task, defaultReminderMode: ReminderMode = 'NORMAL') {
  const reminderPlan = createTaskReminderPlan(task, new Date(), defaultReminderMode);
  if (!reminderPlan || Platform.OS === 'web') {
    return { notificationId: null, overdueNotificationId: null };
  }

  const granted = await ensureNotificationPermission();
  if (!granted) {
    return { notificationId: null, overdueNotificationId: null };
  }

  const notificationId = reminderPlan.dailyBeforeTime
    ? await Notifications.scheduleNotificationAsync({
        content: {
          title: '星绒提醒你',
          body: `${reminderPlan.beforeMinutes} 分钟后：${task.title}`,
          priority: reminderPlan.mode === 'ALARM' ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
          vibrate: reminderPlan.mode === 'ALARM' ? [0, 260, 120, 260, 120, 420] : [0, 140, 100, 140],
          autoDismiss: reminderPlan.mode !== 'ALARM',
          color: reminderPlan.mode === 'ALARM' ? '#FF5A7A' : '#FFD36A',
          sound: true,
          data: {
            taskId: task.id,
            type: 'task-before',
            reminderMode: reminderPlan.mode,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          channelId: taskChannelId(reminderPlan.mode),
          hour: reminderPlan.dailyBeforeTime.hour,
          minute: reminderPlan.dailyBeforeTime.minute,
        } as Notifications.NotificationTriggerInput,
      })
    : reminderPlan.beforeAt
      ? await Notifications.scheduleNotificationAsync({
          content: {
            title: '星绒提醒你',
            body: `${reminderPlan.beforeMinutes} 分钟后：${task.title}`,
            data: {
              taskId: task.id,
              type: 'task-before',
              reminderMode: reminderPlan.mode,
            },
            priority: reminderPlan.mode === 'ALARM' ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
            vibrate: reminderPlan.mode === 'ALARM' ? [0, 260, 120, 260, 120, 420] : [0, 140, 100, 140],
            autoDismiss: reminderPlan.mode !== 'ALARM',
            color: reminderPlan.mode === 'ALARM' ? '#FF5A7A' : '#FFD36A',
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            channelId: taskChannelId(reminderPlan.mode),
            date: reminderPlan.beforeAt,
          },
        })
      : null;
  const overdueNotificationId = reminderPlan.dailyDueTime
    ? await Notifications.scheduleNotificationAsync({
        content: {
          title: '任务到时间啦',
          body: task.title,
          data: {
            taskId: task.id,
            type: 'task-due',
            reminderMode: reminderPlan.mode,
          },
          priority: reminderPlan.mode === 'ALARM' ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
          vibrate: reminderPlan.mode === 'ALARM' ? [0, 260, 120, 260, 120, 420] : [0, 140, 100, 140],
          autoDismiss: reminderPlan.mode !== 'ALARM',
          color: reminderPlan.mode === 'ALARM' ? '#FF5A7A' : '#FFD36A',
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          channelId: taskChannelId(reminderPlan.mode),
          hour: reminderPlan.dailyDueTime.hour,
          minute: reminderPlan.dailyDueTime.minute,
        } as Notifications.NotificationTriggerInput,
      })
    : reminderPlan.dueAt
      ? await Notifications.scheduleNotificationAsync({
          content: {
            title: '任务到时间啦',
            body: task.title,
            data: {
              taskId: task.id,
              type: 'task-due',
              reminderMode: reminderPlan.mode,
            },
            priority: reminderPlan.mode === 'ALARM' ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
            vibrate: reminderPlan.mode === 'ALARM' ? [0, 260, 120, 260, 120, 420] : [0, 140, 100, 140],
            autoDismiss: reminderPlan.mode !== 'ALARM',
            color: reminderPlan.mode === 'ALARM' ? '#FF5A7A' : '#FFD36A',
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            channelId: taskChannelId(reminderPlan.mode),
            date: reminderPlan.dueAt,
          },
        })
      : null;

  return { notificationId, overdueNotificationId };
}

export async function scheduleTaskSnoozeReminder(
  task: Task,
  snoozedUntil: string,
  defaultReminderMode: ReminderMode = 'NORMAL'
) {
  if (!taskReminderIsSchedulable(task) || Platform.OS === 'web') {
    return { notificationId: null, overdueNotificationId: null };
  }

  const dueAt = new Date(snoozedUntil);
  if (Number.isNaN(dueAt.getTime()) || dueAt.getTime() <= Date.now()) {
    return { notificationId: null, overdueNotificationId: null };
  }

  const granted = await ensureNotificationPermission();
  if (!granted) {
    return { notificationId: null, overdueNotificationId: null };
  }

  const mode = effectiveReminderMode(task, defaultReminderMode);
  const overdueNotificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: '稍后提醒',
      body: task.title,
      data: {
        taskId: task.id,
        type: 'task-snooze',
        reminderMode: mode,
      },
      priority: mode === 'ALARM' ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
      vibrate: mode === 'ALARM' ? [0, 260, 120, 260, 120, 420] : [0, 140, 100, 140],
      autoDismiss: mode !== 'ALARM',
      color: mode === 'ALARM' ? '#FF5A7A' : '#FFD36A',
      sound: true,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      channelId: taskChannelId(mode),
      date: dueAt,
    },
  });

  return { notificationId: null, overdueNotificationId };
}

export async function sendTestTaskReminder(mode: ReminderMode) {
  if (Platform.OS === 'web') {
    return null;
  }

  const granted = await ensureNotificationPermission();
  if (!granted) {
    return null;
  }

  return Notifications.scheduleNotificationAsync({
    content: taskNotificationContent(
      { id: 'petplan-test-reminder', title: 'PetPlan test reminder' } as Task,
      'task-test',
      mode === 'ALARM' ? 'PetPlan Alarm Test' : 'PetPlan Normal Test',
      mode === 'ALARM' ? 'High priority alarm reminder test.' : 'Normal reminder test.',
      mode
    ),
    trigger: null,
  });
}

export async function cancelTaskReminders(
  task?: Pick<Task, 'notificationId' | 'overdueNotificationId' | 'reminderConfig'> | null
) {
  if (Platform.OS === 'web' || !task) {
    return;
  }

  await Promise.all(
    Array.from(new Set([
      task.reminderConfig?.notificationId ?? task.notificationId,
      task.reminderConfig?.overdueNotificationId ?? task.overdueNotificationId,
    ].filter((id): id is string => Boolean(id))))
      .map((id) => Notifications.cancelScheduledNotificationAsync(id))
  );
}
