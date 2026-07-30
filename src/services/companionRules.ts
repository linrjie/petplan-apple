import type { Course, StudyStats, Task } from '../types/models';

export const COMPLETE_TASK_EXP = 10;
export const COMPANION_MAX_LEVEL = 100;
export const COMPANION_EXP_PER_LEVEL = 100;

export const companionTapResponses = [
  '我在这儿，一起慢慢来。',
  '收到啦，今天也陪你稳稳推进。',
  '先做一小步，后面就会轻松一点。',
  '星绒在线，给你加一点点精神。',
];

export function companionDisplayFromExperience(experience: number) {
  const safeExperience = Math.max(0, Math.floor(Number.isFinite(experience) ? experience : 0));
  const calculatedLevel = Math.floor(safeExperience / COMPANION_EXP_PER_LEVEL) + 1;
  const displayLevel = Math.min(calculatedLevel, COMPANION_MAX_LEVEL);
  const isMaxLevel = displayLevel >= COMPANION_MAX_LEVEL;
  const currentLevelBaseExp = (displayLevel - 1) * COMPANION_EXP_PER_LEVEL;
  const progress = isMaxLevel ? COMPANION_EXP_PER_LEVEL : safeExperience - currentLevelBaseExp;

  return {
    experience: safeExperience,
    displayLevel,
    progress,
    progressMax: COMPANION_EXP_PER_LEVEL,
    isMaxLevel,
    label: `Lv.${displayLevel}`,
    progressLabel: isMaxLevel ? 'MAX / 已满级' : `${progress}/${COMPANION_EXP_PER_LEVEL} XP`,
  };
}

export function shouldRewardTaskXp(task: Pick<Task, 'lastXpRewardDate'>, rewardDate: string) {
  return task.lastXpRewardDate !== rewardDate;
}

export function companionSuggestion(stats: StudyStats, todayTasks: Task[], todayCourses: Course[]) {
  const unfinished = todayTasks.filter((task) => task.status !== 'completed' && !task.completed);
  if (unfinished.length > 0) {
    return `今天还有 ${unfinished.length} 个任务，先完成最重要的一项吧。`;
  }

  const nextCourse = todayCourses
    .slice()
    .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  if (nextCourse) {
    return `${nextCourse.startTime} 有课程「${nextCourse.name}」，记得提前准备。`;
  }

  if (stats.streakDays >= 7) {
    return `已经连续学习 ${stats.streakDays} 天，继续保持这个节奏。`;
  }

  if (todayTasks.length > 0) {
    return '今天计划全部完成，星绒陪你休息一下。';
  }

  return '今天还没有安排，先写下一件小事就很好。';
}

export function companionAchievementTitle(id: string, fallback: string) {
  const titles: Record<string, string> = {
    'first-week': '连续学习 7 天',
    'first-course': '添加第一门课程',
    first_task: '第一次完成任务',
  };
  return titles[id] ?? fallback;
}

export function companionMessage(stats: StudyStats, todayTasks: Task[], todayCourses: Course[]) {
  const inProgress = todayTasks.filter((task) => task.status === 'in_progress').length;
  const deferred = todayTasks.filter((task) => task.status === 'deferred').length;
  const unfinished = todayTasks.filter((task) => task.status !== 'completed' && !task.completed).length;
  if (inProgress) {
    return '正在进行的任务已经接上啦，先把这一件稳稳做完。';
  }
  if (deferred) {
    return '有些任务是从前面顺延来的，今天接着做一点就很好。';
  }
  if (todayTasks.length > 0 && unfinished === 0) {
    return '今天的任务都清空啦，我们把节奏稳稳接住了。';
  }
  if (unfinished >= 4) {
    return '今天任务有点多，先保留最重要的几件就好。';
  }
  if (stats.streakDays >= 7) {
    return `已经连续学习 ${stats.streakDays} 天了，真的很稳。`;
  }
  if (todayCourses.length > 0) {
    return `今天有 ${todayCourses.length} 节课，我会提前提醒你。`;
  }
  if (todayTasks.length > 0) {
    return '今天的安排已经在这里啦，一件一件来就好。';
  }
  return '今天还没有安排，要不要先写下一件小事？';
}
