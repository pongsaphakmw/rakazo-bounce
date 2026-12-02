import { GOAL_CONDITION_MAX_LENGTH } from "@rakazo/contracts";
import { describe, expect, it } from "vitest";
import { extractForcedSkillName } from "../skills/agent-skill.js";
import { parseGoalCommand } from "./goal-command.js";

describe("parseGoalCommand", () => {
  it("sets a goal from the text after the command", () => {
    expect(parseGoalCommand("/goal every page of the site loads")).toEqual({
      kind: "set",
      condition: "every page of the site loads",
    });
  });

  it("takes a last verify line as the check command and keeps the lines before it", () => {
    expect(parseGoalCommand("/goal all tests pass\nand lint is clean\nverify: pnpm test")).toEqual({
      kind: "set",
      condition: "all tests pass\nand lint is clean",
      verifyCommand: "pnpm test",
    });
  });

  it.each([
    ["/goal", { kind: "status" }],
    ["  /GOAL  ", { kind: "status" }],
    ["/goal clear", { kind: "clear" }],
    ["/goal stop", { kind: "clear" }],
    ["/goal Off", { kind: "clear" }],
    ["/goal resume", { kind: "resume" }],
  ])("reads %j as a command about the goal already set", (text, command) => {
    expect(parseGoalCommand(text)).toEqual(command);
  });

  it.each([
    ["/goal verify: pnpm test", "no_condition"],
    [`/goal ${"x".repeat(GOAL_CONDITION_MAX_LENGTH + 1)}`, "condition_too_long"],
  ])("refuses a goal it cannot set", (text, reason) => {
    expect(parseGoalCommand(text)).toEqual({ kind: "invalid", reason });
  });

  it.each(["set a goal for me", "/goals are nice", "see /goal"])(
    "leaves %j as an ordinary message",
    (text) => {
      expect(parseGoalCommand(text)).toBeNull();
    },
  );

  it("is never read as a skill named goal", () => {
    expect(extractForcedSkillName("/goal all tests pass")).toBeNull();
    expect(extractForcedSkillName("/goalkeeper drills")).toEqual({
      name: "goalkeeper drills",
      rest: "",
    });
  });
});
