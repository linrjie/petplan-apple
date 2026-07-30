import type { Plan, PlanStatus, PlanType, Task } from '../types/models';

function planTypeFromValue(value: unknown): PlanType {
  return value === 'today' || value === 'week' || value === 'longTerm' ? value : 'week';
}

function planStatusFromValue(value: unknown): PlanStatus {
  return value === 'done' ? 'done' : 'active';
}

function cleanRelatedTaskIds(taskIds: unknown[]) {
  return [
    ...new Set(
      taskIds
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim())
    ),
  ];
}

export function normalizePlan(plan: Plan): Plan {
  const relatedTaskIds = Array.isArray(plan.relatedTaskIds) ? cleanRelatedTaskIds(plan.relatedTaskIds) : [];

  return {
    ...plan,
    type: planTypeFromValue(plan.type),
    title: plan.title?.trim() || '未命名计划',
    description: plan.description?.trim() || null,
    relatedTaskIds,
    status: planStatusFromValue(plan.status),
  };
}

export function taskDone(task?: Task) {
  return task?.status === 'completed' || task?.completed;
}

export function relatedTasksForPlan(plan: Plan, tasks: Task[]) {
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  return cleanRelatedTaskIds(plan.relatedTaskIds).map((id) => taskById.get(id)).filter(Boolean) as Task[];
}

export function planProgress(plan: Plan, tasks: Task[]) {
  const relatedTasks = relatedTasksForPlan(plan, tasks);
  const done = relatedTasks.filter(taskDone).length;
  return {
    total: relatedTasks.length,
    done,
    percent: relatedTasks.length ? Math.round((done / relatedTasks.length) * 100) : 0,
  };
}

export function removeTaskFromPlans(plans: Plan[], taskId: string) {
  return plans.map((plan) => ({
    ...plan,
    relatedTaskIds: plan.relatedTaskIds.filter((relatedTaskId) => relatedTaskId !== taskId),
  }));
}

export function buildPlanTaskTitle(planTitle: string, taskContent: string) {
  return `${planTitle.trim()}-${taskContent.trim()}`;
}

export function isPlanGeneratedTaskTitle(planTitle: string, taskTitle: string) {
  return taskTitle.startsWith(`${planTitle.trim()}-`);
}

export function isPlanGeneratedTask(plan: Pick<Plan, 'id' | 'title'>, task: Task) {
  return task.sourcePlanId === plan.id || isPlanGeneratedTaskTitle(plan.title, task.title);
}

export function planTaskContentForEditor(plan: Pick<Plan, 'id' | 'title'>, task: Task) {
  if (!isPlanGeneratedTask(plan, task)) {
    return task.title;
  }
  const currentPrefix = `${plan.title.trim()}-`;
  if (task.title.startsWith(currentPrefix)) {
    return task.title.slice(currentPrefix.length);
  }
  return task.sourcePlanId === plan.id && task.title.includes('-') ? task.title.split('-').slice(1).join('-').trim() : task.title;
}

export function mergeRelatedTaskIds(existingTaskIds: string[], generatedTaskIds: string[]) {
  return cleanRelatedTaskIds([...existingTaskIds, ...generatedTaskIds]);
}

export function removedGeneratedTaskIdsToDelete(removedGeneratedTaskIds: string[], nextRelatedTaskIds: string[]) {
  const nextRelatedIds = new Set(cleanRelatedTaskIds(nextRelatedTaskIds));
  return cleanRelatedTaskIds(removedGeneratedTaskIds).filter((id) => !nextRelatedIds.has(id));
}
