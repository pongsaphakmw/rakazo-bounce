import { describe, expect, it } from "vitest";
import {
  openWorkPlanSteps,
  saveWorkPlan,
  WORK_PLAN_MAX_STEPS,
  WORK_PLAN_STEP_MAX_LENGTH,
} from "./work-plan.js";

const result = (details: unknown, isError = false) => ({
  role: "toolResult",
  toolName: "work_plan",
  isError,
  details,
});

describe("work plan", () => {
  it("counts the steps and names the open ones in order", () => {
    expect(
      saveWorkPlan({
        steps: [
          { text: "Read the report", done: true },
          { text: " Check the totals ", done: false },
          { text: "Write the summary" },
        ],
      }),
    ).toEqual({ done: 1, total: 3, open: ["Check the totals", "Write the summary"] });
  });

  it.each([
    ["no steps", { steps: [] }],
    [
      "too many steps",
      { steps: Array(WORK_PLAN_MAX_STEPS + 1).fill({ text: "Step", done: false }) },
    ],
    ["an empty step", { steps: [{ text: " ", done: false }] }],
    [
      "a step too long",
      { steps: [{ text: "x".repeat(WORK_PLAN_STEP_MAX_LENGTH + 1), done: false }] },
    ],
  ])("refuses %s", (_label, args) => {
    expect(saveWorkPlan(args)).toHaveProperty("error");
  });

  it("reads the latest plan this run saved", () => {
    expect(
      openWorkPlanSteps([
        result({ open: ["First", "Second"] }),
        { role: "assistant", content: [] },
        result({ open: ["Second"] }),
      ]),
    ).toEqual(["Second"]);
  });

  it("keeps the plan before a refused call", () => {
    expect(
      openWorkPlanSteps([result({ open: ["First"] }), result({ error: "Send steps." }, true)]),
    ).toEqual(["First"]);
  });

  it("ignores an earlier run's plan, which is replayed without details", () => {
    expect(
      openWorkPlanSteps([
        { role: "toolResult", toolName: "work_plan", content: [{ type: "text", text: "{}" }] },
      ]),
    ).toEqual([]);
  });
});
