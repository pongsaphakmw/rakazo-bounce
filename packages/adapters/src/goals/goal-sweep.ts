import { goalAdvanceJobKey } from "@rakazo/adapter-kit";
import { ACTIVE_RUN_STATUSES, BACKGROUND_HELPER_TRIGGER } from "@rakazo/core";
import type { PrismaClient } from "@rakazo/db";
import { getLogger } from "@rakazo/logging";
import type { Pool } from "pg";

/**
 * How long an active goal must go without a change, a run in its chat or a pending check before
 * it counts as stalled. Every step of a goal moves one of these within seconds of the last, and
 * a check under way keeps its backup job, so ten minutes leaves wide room for slow transactions
 * and clocks that differ between instances while still finding a stall long before its owner
 * would think to look.
 */
const GOAL_STALLED_AFTER_MS = 10 * 60_000;
const SWEEP_INTERVAL_MS = 10 * 60_000;
const SWEEP_BATCH = 100;

/**
 * Finds active goals that nothing will advance: no turn or helper in their chat is running or
 * ended lately, and no check of theirs is pending. It only logs them, once each per process, to
 * learn which paths still strand a goal before anything acts on one. Runs about every ten
 * minutes on the reconciler's tick, whose leadership already keeps it to one process.
 */
export function createStalledGoalSweeper(
  deps: { prisma: PrismaClient; pool: Pick<Pool, "query"> },
  options: { intervalMs?: number } = {},
): () => Promise<void> {
  const intervalMs = options.intervalMs ?? SWEEP_INTERVAL_MS;
  const reported = new Set<string>();
  let lastRun: number | undefined;
  return async () => {
    const now = Date.now();
    if (lastRun !== undefined && now - lastRun < intervalMs) return;
    lastRun = now;
    const stalled = await findStalledGoals(deps, new Date(now - GOAL_STALLED_AFTER_MS));
    const ids = new Set(stalled.map((goal) => goal.id));
    for (const id of reported) if (!ids.has(id)) reported.delete(id);
    for (const goal of stalled) {
      if (reported.has(goal.id)) continue;
      reported.add(goal.id);
      getLogger().warn("goal.stalled", {
        "goal.id": goal.id,
        "space.id": goal.spaceId,
        "bot.id": goal.botId,
        "thread.id": goal.threadId,
        "goal.turns": goal.turns,
        "goal.idle_ms": now - goal.updatedAt.getTime(),
      });
    }
  };
}

export async function findStalledGoals(
  deps: { prisma: PrismaClient; pool: Pick<Pool, "query"> },
  before: Date,
) {
  const lately = {
    OR: [{ status: { in: [...ACTIVE_RUN_STATUSES] } }, { updatedAt: { gte: before } }],
  };
  const candidates = await deps.prisma.goal.findMany({
    where: {
      status: "active",
      updatedAt: { lt: before },
      thread: {
        runs: { none: lately },
        messages: {
          none: { sourceRuns: { some: { trigger: BACKGROUND_HELPER_TRIGGER, ...lately } } },
        },
      },
    },
    orderBy: { updatedAt: "asc" },
    take: SWEEP_BATCH,
    select: { id: true, spaceId: true, botId: true, threadId: true, turns: true, updatedAt: true },
  });
  if (candidates.length === 0) return [];
  // A job that used up its tries stays in the table for days, and will never run.
  const { rows } = await deps.pool.query<{ key: string }>(
    `select key from graphile_worker._private_jobs
     where key = any($1::text[]) and attempts < max_attempts`,
    [candidates.map((goal) => goalAdvanceJobKey(goal.id))],
  );
  const pending = new Set(rows.map((row) => row.key));
  return candidates.filter((goal) => !pending.has(goalAdvanceJobKey(goal.id)));
}
