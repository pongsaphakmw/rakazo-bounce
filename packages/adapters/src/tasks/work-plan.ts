export const WORK_PLAN_TOOL = "work_plan";
export const WORK_PLAN_MAX_STEPS = 20;
export const WORK_PLAN_STEP_MAX_LENGTH = 200;

export interface WorkPlanResult {
  done: number;
  total: number;
  /** The steps still open, in plan order. */
  open: string[];
}

/** The plan a `work_plan` call sends: the whole checklist each time, so the last call is the plan. */
export function saveWorkPlan(args: Record<string, unknown>): WorkPlanResult | { error: string } {
  const steps = Array.isArray(args.steps) ? args.steps : [];
  if (steps.length === 0 || steps.length > WORK_PLAN_MAX_STEPS)
    return { error: `Send between 1 and ${WORK_PLAN_MAX_STEPS} steps.` };
  const open: string[] = [];
  for (const step of steps) {
    const { text, done } = (step ?? {}) as { text?: unknown; done?: unknown };
    const label = typeof text === "string" ? text.trim() : "";
    if (!label || label.length > WORK_PLAN_STEP_MAX_LENGTH)
      return {
        error: `Each step needs text of at most ${WORK_PLAN_STEP_MAX_LENGTH} characters.`,
      };
    if (done !== true) open.push(label);
  }
  return { done: steps.length - open.length, total: steps.length, open };
}

/**
 * The open steps of this run's plan, from its latest `work_plan` result. Only a result this run
 * produced carries `details`: replayed history and stored transcripts drop them, so an earlier
 * run's unfinished plan is never read as this one's.
 */
export function openWorkPlanSteps(messages: readonly unknown[]): string[] {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index] as
      | { role?: unknown; toolName?: unknown; isError?: unknown; details?: unknown }
      | undefined;
    if (message?.role !== "toolResult" || message.toolName !== WORK_PLAN_TOOL) continue;
    const open = (message.details as { open?: unknown } | undefined)?.open;
    // A refused call changed nothing, so the plan before it still stands.
    if (message.isError === true || !Array.isArray(open)) continue;
    return open.filter((step): step is string => typeof step === "string");
  }
  return [];
}
