import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { MessageBlock } from "@rakazo/contracts";
import { goalPausedLabel } from "./goal-pause-label";

type GoalEventBlock = Extract<MessageBlock, { kind: "goal_event" }>;

/** The one-line chat row for a goal that was set, met, found impossible, paused, resumed or cleared. */
export function GoalEventRow({ block }: { block: GoalEventBlock }) {
  const { t } = useLingui();
  const turns = block.turns ?? 0;
  const label = {
    set: t`Goal set`,
    met:
      turns > 0
        ? t`${plural(turns, { one: "Goal met after # turn", other: "Goal met after # turns" })}`
        : t`Goal met`,
    failed: t`Goal not possible`,
    paused: goalPausedLabel(block.pauseReason),
    resumed: t`Goal resumed`,
    cleared: t`Goal cleared`,
  }[block.change];
  return (
    <div
      data-testid="goal-event-row"
      data-change={block.change}
      className="flex max-w-full justify-center py-0.5 text-body text-muted-foreground"
    >
      <span dir="auto" className="min-w-0 break-words text-center">
        {label}
      </span>
    </div>
  );
}
