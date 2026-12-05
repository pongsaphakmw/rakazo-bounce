// @vitest-environment jsdom
import type { MessageBlock } from "@rakazo/contracts";
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GoalEventRow } from "./goal-event-row";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function rowText(block: Omit<Extract<MessageBlock, { kind: "goal_event" }>, "kind">) {
  act(() => root.render(<GoalEventRow block={{ kind: "goal_event", ...block }} />));
  return container.textContent;
}

it.each([
  ["set", "Goal set"],
  ["failed", "Goal not possible"],
  ["resumed", "Goal resumed"],
  ["cleared", "Goal cleared"],
] as const)("says what happened for %s", (change, expected) => {
  expect(rowText({ change })).toBe(expected);
});

it.each([
  [3, "Goal met after 3 turns"],
  [1, "Goal met after 1 turn"],
  [0, "Goal met"],
  [undefined, "Goal met"],
])("counts the turns a met goal took (%s)", (turns, expected) => {
  expect(rowText({ change: "met", turns })).toBe(expected);
});

it.each([
  ["turn_limit", "Goal paused: turn limit"],
  ["no_progress", "Goal paused: no progress"],
  ["stopped", "Goal paused: stopped"],
  ["waiting_on_you", "Goal paused: waiting on you"],
  ["run_failed", "Goal paused: run failed"],
  ["check_unavailable", "Goal paused: check unavailable"],
  ["impossible", "Goal paused: not possible"],
  [undefined, "Goal paused"],
] as const)("gives the reason a goal paused (%s)", (pauseReason, expected) => {
  expect(rowText({ change: "paused", pauseReason })).toBe(expected);
});
