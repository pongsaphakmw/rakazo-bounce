import { goalAdvanceJobKey } from "@rakazo/adapter-kit";
import { ACTIVE_RUN_STATUSES, BACKGROUND_HELPER_TRIGGER } from "@rakazo/core";
import type { Prisma, PrismaClient, ThreadEvents } from "@rakazo/db";
import { getLogger } from "@rakazo/logging";

/**
 * How long an active goal must go without a change, a run in its chat or a pending check before
 * it counts as stalled. Every step of a goal moves one of these within seconds of the last, and
 * a check under way keeps its backup job, so ten minutes leaves wide room for slow transactions
 * and clocks that differ between instances while still finding a stall long before its owner
 * would think to look.
 */
export const GOAL_STALLED_AFTER_MS = 10 * 60_000;
const SWEEP_INTERVAL_MS = 10 * 60_000;
const SWEEP_BATCH = 100;

type GoalReads = Pick<PrismaClient, "goal" | "$queryRaw">;

/**
 * Finds active goals that nothing will advance, about every ten minutes on the reconciler's tick,
 * whose leadership already keeps it to one process. It logs each once per process, to learn which
 * paths still strand a goal before anything acts on one, and signals its Space so an open panel
 * shows it stalled.
 */
export function createStalledGoalSweeper(
  deps: { prisma: GoalReads; events?: Pick<ThreadEvents, "publishSpaceChange"> },
  options: { intervalMs?: number } = {},
): () => Promise<void> {
  const intervalMs = options.intervalMs ?? SWEEP_INTERVAL_MS;
  const reported = new Set<string>();
  let lastRun: number | undefined;
  return async () => {
    const now = Date.now();
    if (lastRun !== undefined && now - lastRun < intervalMs) return;
    lastRun = now;
    const stalled = await findStalledGoals(deps.prisma, new Date(now - GOAL_STALLED_AFTER_MS));
    const ids = new Set(stalled.map((goal) => goal.id));
    for (const id of reported) if (!ids.has(id)) reported.delete(id);
    const spaces = new Set<string>();
    for (const goal of stalled) {
      if (reported.has(goal.id)) continue;
      reported.add(goal.id);
      spaces.add(goal.spaceId);
      getLogger().warn("goal.stalled", {
        "goal.id": goal.id,
        "space.id": goal.spaceId,
        "bot.id": goal.botId,
        "thread.id": goal.threadId,
        "goal.turns": goal.turns,
        "goal.idle_ms": now - goal.updatedAt.getTime(),
      });
    }
    for (const spaceId of spaces) await deps.events?.publishSpaceChange?.(spaceId, "goals");
  };
}

/**
 * A goal's chat with a turn or helper run in one of `statuses`, or, given `since`, one that
 * changed since then.
 */
export function goalChatRunsWhere(
  statuses: readonly string[],
  since?: Date,
): Prisma.ThreadWhereInput {
  const status: Prisma.RunWhereInput = { status: { in: [...statuses] } };
  const runs = since ? { OR: [status, { updatedAt: { gte: since } }] } : status;
  return {
    OR: [
      { runs: { some: runs } },
      {
        messages: {
          some: { sourceRuns: { some: { trigger: BACKGROUND_HELPER_TRIGGER, ...runs } } },
        },
      },
    ],
  };
}

/**
 * Active goals that nothing will advance: no change to them and no turn or helper in their chat
 * running or ended since `before`, and no check of theirs pending. `scope` narrows the goals
 * looked at.
 */
export async function findStalledGoals(
  prisma: GoalReads,
  before: Date,
  scope: Prisma.GoalWhereInput = {},
) {
  const candidates = await prisma.goal.findMany({
    where: {
      ...scope,
      status: "active",
      updatedAt: { lt: before },
      thread: { NOT: goalChatRunsWhere(ACTIVE_RUN_STATUSES, before) },
    },
    orderBy: { updatedAt: "asc" },
    take: SWEEP_BATCH,
    select: { id: true, spaceId: true, botId: true, threadId: true, turns: true, updatedAt: true },
  });
  if (candidates.length === 0) return [];
  // A job that used up its tries stays in the table for days, and will never run.
  const rows = await prisma.$queryRaw<Array<{ key: string }>>`
    select key from graphile_worker._private_jobs
    where key = any(${candidates.map((goal) => goalAdvanceJobKey(goal.id))}::text[])
      and attempts < max_attempts`;
  const pending = new Set(rows.map((row) => row.key));
  return candidates.filter((goal) => !pending.has(goalAdvanceJobKey(goal.id)));
}
