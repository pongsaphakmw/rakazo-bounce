import { beforeEach, describe, expect, it } from "vitest";
import { resetI18nForTests } from "../i18n/i18n";
import { goalEventLabel } from "./goal-event-label";

describe("goalEventLabel", () => {
  beforeEach(() => resetI18nForTests("en"));

  it("says what happened to the goal", () => {
    const label = (event: Omit<Parameters<typeof goalEventLabel>[0], "kind">) =>
      goalEventLabel({ kind: "goal_event", ...event });
    expect(label({ change: "set" })).toBe("Goal set");
    expect(label({ change: "failed" })).toBe("Goal not possible");
    expect(label({ change: "resumed" })).toBe("Goal resumed");
    expect(label({ change: "cleared" })).toBe("Goal cleared");
  });

  it("counts the turns a met goal took, when it says", () => {
    const met = (turns?: number) => goalEventLabel({ kind: "goal_event", change: "met", turns });
    expect(met(1)).toBe("Goal met after 1 turn");
    expect(met(4)).toBe("Goal met after 4 turns");
    expect(met(0)).toBe("Goal met");
    expect(met()).toBe("Goal met");
  });

  it("gives the reason a goal paused, when it has one", () => {
    const paused = (pauseReason?: Parameters<typeof goalEventLabel>[0]["pauseReason"]) =>
      goalEventLabel({ kind: "goal_event", change: "paused", pauseReason });
    expect(paused("turn_limit")).toBe("Goal paused: turn limit");
    expect(paused("no_progress")).toBe("Goal paused: no progress");
    expect(paused("stopped")).toBe("Goal paused: stopped");
    expect(paused("waiting_on_you")).toBe("Goal paused: waiting on you");
    expect(paused("run_failed")).toBe("Goal paused: run failed");
    expect(paused("check_unavailable")).toBe("Goal paused: check unavailable");
    expect(paused("impossible")).toBe("Goal paused: not possible");
    expect(paused()).toBe("Goal paused");
  });
});
