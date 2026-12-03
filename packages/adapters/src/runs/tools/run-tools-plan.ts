import { saveWorkPlan } from "../../tasks/work-plan.js";
import type { ToolHandlers } from "./run-tool-gate.js";

/** The run's own checklist. It lives in the turn's transcript, so nothing is stored. */
export const planTools: ToolHandlers = {
  async work_plan(_ctx, call) {
    return call.finish(saveWorkPlan(call.args));
  },
};
