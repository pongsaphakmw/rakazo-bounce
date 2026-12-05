import { t } from "@lingui/core/macro";
import type { GoalPauseReason } from "@rakazo/contracts";

/** What a paused goal says, with the reason when there is one. */
export function goalPausedLabel(reason: GoalPauseReason | null | undefined) {
  switch (reason) {
    case "turn_limit":
      return t`Goal paused: turn limit`;
    case "no_progress":
      return t`Goal paused: no progress`;
    case "stopped":
      return t`Goal paused: stopped`;
    case "waiting_on_you":
      return t`Goal paused: waiting on you`;
    case "run_failed":
      return t`Goal paused: run failed`;
    case "check_unavailable":
      return t`Goal paused: check unavailable`;
    case "impossible":
      return t`Goal paused: not possible`;
    case null:
    case undefined:
      return t`Goal paused`;
  }
}
