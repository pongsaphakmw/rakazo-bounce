import { goalAdvanceJob } from "@rakazo/adapter-kit";
import type { ThreadEvents } from "@rakazo/db";
import { runHoldsChat } from "@rakazo/db";
import { bestEffort } from "@rakazo/logging";
import type { GoalDeps } from "./goal-advance.js";
import { advanceGoal, goalAdvanceBackupAt } from "./goal-advance.js";

/**
 * Finalizes a run and, when its chat has an active goal, checks the goal next. The check starts
 * here, in the process that ended the run; its backup job is written in the transaction that
 * ends the run, so a process that dies in between still gets the goal checked. A message the
 * owner sent while the run worked is answered first: the turn that answers it is checked instead.
 */
export function goalAwareFinalize(
  deps: GoalDeps,
  finalizeRun: ThreadEvents["finalizeRun"],
): ThreadEvents["finalizeRun"] {
  return async (input) => {
    const result = await finalizeRun({
      ...input,
      onFinalized: async (tx, { continuationRunId }) => {
        if (continuationRunId) return null;
        const goal = await tx.goal.findUnique({
          where: { threadId: input.threadId },
          select: { id: true, status: true, verifyCommand: true },
        });
        if (goal?.status !== "active") return null;
        // Any turn that held the chat is checked, whoever started it: the check that ran while it
        // worked left the goal's next turn to this moment.
        const run = await tx.run.findUnique({
          where: { id: input.runId },
          select: { trigger: true, routine: { select: { inChat: true } } },
        });
        if (!run || !runHoldsChat(run)) return null;
        await deps.jobs.enqueueIn(
          tx,
          goalAdvanceJob(goal.id, input.runId, goalAdvanceBackupAt(goal)),
        );
        return goal.id;
      },
    });
    const goalId = result ? result.goalId : undefined;
    if (goalId) void bestEffort("goal.advance", advanceGoal(deps, goalId, input.runId));
    return result;
  };
}
