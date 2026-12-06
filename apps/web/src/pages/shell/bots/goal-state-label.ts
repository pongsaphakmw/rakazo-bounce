import { t } from "@lingui/core/macro";
import type { GoalProgress } from "@rakazo/contracts";
import { pausedLabel } from "../chat/goal-pause-label";

/** Where a goal stands, as the panel's row and the goal's activity log say it. */
export function goalStateLabel(goal: Pick<GoalProgress, "state" | "pauseReason">) {
  switch (goal.state) {
    case "working":
      return t`Working`;
    case "waiting":
      return t`Waiting`;
    case "stalled":
      return t`Stuck`;
    case "paused":
      return pausedLabel(goal.pauseReason);
  }
}
