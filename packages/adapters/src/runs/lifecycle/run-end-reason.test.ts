import { describe, expect, it } from "vitest";
import { completedRunEndReason } from "./run-end-reason.js";

const plain = { runtime: undefined, intended: false, fallbackAdded: false, usedTools: false };

describe("completedRunEndReason", () => {
  it("leaves a plain reply as completed", () => {
    expect(completedRunEndReason(plain)).toBeUndefined();
  });

  it("names the tool-call limit even when the run spoke on its own", () => {
    expect(completedRunEndReason({ ...plain, runtime: "tool_cap", intended: true })).toBe(
      "tool_cap",
    );
  });

  it("names an empty reply the runtime or the run layer filled in", () => {
    expect(completedRunEndReason({ ...plain, runtime: "empty_reply" })).toBe("empty_reply");
    expect(completedRunEndReason({ ...plain, fallbackAdded: true })).toBe("empty_reply");
  });

  it("names a silent end after tools", () => {
    expect(completedRunEndReason({ ...plain, runtime: "silent_after_tools" })).toBe(
      "silent_after_tools",
    );
    expect(completedRunEndReason({ ...plain, fallbackAdded: true, usedTools: true })).toBe(
      "silent_after_tools",
    );
  });

  it("does not call a run empty that spoke elsewhere or chose silence", () => {
    expect(
      completedRunEndReason({ ...plain, runtime: "silent_after_tools", intended: true }),
    ).toBeUndefined();
    expect(
      completedRunEndReason({ ...plain, fallbackAdded: true, intended: true }),
    ).toBeUndefined();
  });
});
