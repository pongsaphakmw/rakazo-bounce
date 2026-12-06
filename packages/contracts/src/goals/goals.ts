import { oc } from "@orpc/contract";
import * as z from "zod";
import { Id } from "../ids.js";
import { botId } from "../rpc/inputs.js";

export const GOAL_CONDITION_MAX_LENGTH = 4_000;
export const GOAL_VERIFY_COMMAND_MAX_LENGTH = 1_000;
/** Turns a goal may take before it pauses and the bot says what is left. */
export const GOAL_MAX_TURNS = 50;

/** Why a goal stopped advancing while it is still set. */
export const GoalPauseReason = z.enum([
  "turn_limit",
  "no_progress",
  "stopped",
  "waiting_on_you",
  "run_failed",
  "check_unavailable",
  "impossible",
]);
export type GoalPauseReason = z.infer<typeof GoalPauseReason>;

/**
 * What a goal row in the chat says happened. `failed` is only in older chats: a goal found
 * impossible now pauses instead.
 */
export const GoalEventChange = z.enum(["set", "met", "failed", "paused", "resumed", "cleared"]);
export type GoalEventChange = z.infer<typeof GoalEventChange>;

/** The goal set in a bot's chat. A goal that is met or cleared is gone. */
export const ThreadGoalSchema = z.object({
  id: Id,
  condition: z.string(),
  verifyCommand: z.string().nullable(),
  status: z.enum(["active", "paused"]),
  pauseReason: GoalPauseReason.nullable(),
  turns: z.number().int().nonnegative(),
  maxTurns: z.number().int().positive(),
  /** Whether the reader set it: only they can resume, replace or clear it. */
  mine: z.boolean(),
});
export type ThreadGoal = z.infer<typeof ThreadGoalSchema>;

/**
 * Where an active goal stands: a turn or helper is working in its chat, it waits between turns
 * for its check or next turn, or nothing will advance it (stalled). A paused goal says why.
 */
export const GoalState = z.enum(["working", "waiting", "stalled", "paused"]);
export type GoalState = z.infer<typeof GoalState>;

/** A goal as a bot's panel lists it: the bot's own, or one in the chat of a bot it created. */
export const GoalProgressSchema = z.object({
  id: Id,
  botId: Id,
  botName: z.string(),
  condition: z.string(),
  state: GoalState,
  pauseReason: GoalPauseReason.nullable(),
  turns: z.number().int().nonnegative(),
  maxTurns: z.number().int().positive(),
  /** The latest work plan in its chat: steps done, steps in all, and the first step still open. */
  plan: z
    .object({
      done: z.number().int().nonnegative(),
      total: z.number().int().positive(),
      step: z.string().nullable(),
    })
    .nullable(),
  /** The last change to the goal or run in its chat. */
  lastActivityAt: z.string(),
});
export type GoalProgress = z.infer<typeof GoalProgressSchema>;

const done = z.object({ ok: z.literal(true) });

/** Stopping a goal is the chat's own Stop (`threads.stop`), which pauses it with the work. */
export const goalsRpc = {
  goals: {
    list: oc.input(botId).output(z.array(GoalProgressSchema)),
    resume: oc.input(botId).output(done),
    clear: oc.input(botId).output(done),
  },
};
