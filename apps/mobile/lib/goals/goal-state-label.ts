import { ph, t } from "@lingui/core/macro";
import type { GoalProgress } from "@rakazo/contracts";
import { goalPauseReasonLabel } from "../messages/goal-event-label";

/** Where a goal stands, as its profile row and its activity log say it. */
export function goalStateLabel(goal: Pick<GoalProgress, "state" | "pauseReason">): string {
  if (goal.state === "working") return t`Working`;
  if (goal.state === "waiting") return t`Waiting`;
  if (goal.state === "stalled") return t`Stuck`;
  return goal.pauseReason
    ? t`Paused: ${ph({ reason: goalPauseReasonLabel(goal.pauseReason) })}`
    : t`Paused`;
}
