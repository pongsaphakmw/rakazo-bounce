import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type {
  ActionApprovalResolved,
  ActionApprovalRule,
  ApprovalMode,
} from "./action-approval.js";
import {
  planActionGate,
  resolveActionApprovalDetail,
  resolveActionApprovalForTools,
} from "./action-approval.js";

const SEED = 42;
// Some of the gate's 1,536 input combinations are rare enough for a few hundred draws to miss.
const GATE_RUNS = 4000;

const resolvedAs = (
  decision: ActionApprovalResolved["decision"],
  source: ActionApprovalResolved["source"],
): ActionApprovalResolved => ({ decision, source, matchingRules: [], decisiveRules: [] });
const blocked = resolvedAs("deny", "deny");

const gateInput = fc.record({
  resolved: fc.constantFrom(
    resolvedAs("allow", "default"),
    resolvedAs("allow", "always_allow"),
    resolvedAs("ask", "require_approval"),
    blocked,
  ),
  mode: fc.constantFrom<ApprovalMode>("never", "auto", "ask"),
  mandatory: fc.boolean(),
  steerable: fc.boolean(),
  consequential: fc.boolean(),
  reviewOnly: fc.boolean(),
  checkerConfigured: fc.boolean(),
  newDestination: fc.boolean(),
  purchase: fc.boolean(),
});

describe("planActionGate properties", () => {
  it("refuses a blocked call in every mode, whatever else is true of it", () => {
    fc.assert(
      fc.property(gateInput, (input) => {
        expect(planActionGate({ ...input, resolved: blocked })).toBe("deny");
      }),
      { seed: SEED, numRuns: GATE_RUNS },
    );
  });

  it("never runs a purchase or an approval a person must give, nor hands it to the approval model, in Ask or Auto", () => {
    fc.assert(
      fc.property(
        gateInput,
        fc.constantFrom<ApprovalMode>("ask", "auto"),
        fc.constantFrom({ mandatory: true }, { purchase: true }),
        (input, mode, needsPerson) => {
          expect(["ask", "deny"]).toContain(planActionGate({ ...input, ...needsPerson, mode }));
        },
      ),
      { seed: SEED, numRuns: GATE_RUNS },
    );
  });

  it("in Never ask runs every call but a blocked one or one outside text could have steered", () => {
    fc.assert(
      fc.property(gateInput, (input) => {
        const refused = input.resolved.decision === "deny" || input.steerable;
        expect(planActionGate({ ...input, mode: "never" })).toBe(refused ? "deny" : "allow");
      }),
      { seed: SEED, numRuns: GATE_RUNS },
    );
  });

  it("judges only in Auto with an approval model set up", () => {
    fc.assert(
      fc.property(gateInput, (input) => {
        if (planActionGate(input) === "judge") {
          expect(input).toMatchObject({ mode: "auto", checkerConfigured: true });
        }
      }),
      { seed: SEED, numRuns: GATE_RUNS },
    );
  });
});

const tools = [
  { toolName: "acme_send_mail", connectorKind: "acme" },
  { toolName: "acme_buy_ticket", connectorKind: "acme" },
  { toolName: "acme_list_mail", connectorKind: "acme" },
  { toolName: "other_send_mail", connectorKind: "other" },
];
const tool = fc.constantFrom(...tools);
const site = fc.constantFrom(undefined, "example.com", "example.org");
const valuesByKind: Record<ActionApprovalRule["matchKind"], string[]> = {
  site: ["example.com", "EXAMPLE.ORG"],
  tool: ["acme_send_mail", "ACME_BUY_TICKET", "acme_list_mail", "other_send_mail"],
  connector: ["acme", "Other"],
  category: ["email", "purchase"],
};
const ruleWith = (effects: ActionApprovalRule["effect"][]) =>
  fc
    .constantFrom(...(Object.keys(valuesByKind) as ActionApprovalRule["matchKind"][]))
    .chain((matchKind) =>
      fc.record({
        effect: fc.constantFrom(...effects),
        matchKind: fc.constant(matchKind),
        matchValue: fc.constantFrom(...valuesByKind[matchKind]),
      }),
    );
const rules = fc.array(ruleWith(["always_allow", "require_approval", "deny"]), { maxLength: 8 });

type Context = { toolName: string; connectorKind: string; site: string | undefined };
const resolve = (context: Context, ruleList: ActionApprovalRule[]) =>
  resolveActionApprovalDetail({ ...context, rules: ruleList });
const matches = (context: Context, rule: ActionApprovalRule) =>
  resolve(context, [rule]).matchingRules.length === 1;
// A site is where an outbound call goes, the narrowest thing a rule can name.
const specificity: Record<ActionApprovalRule["matchKind"], number> = {
  category: 1,
  connector: 2,
  tool: 3,
  site: 4,
};

describe("rule resolution properties", () => {
  it("blocks a call exactly when a block rule matches it, however specific the rules that allow it", () => {
    fc.assert(
      fc.property(tool, site, rules, (picked, destination, ruleList) => {
        const context = { ...picked, site: destination };
        const blockMatches = ruleList.some(
          (rule) => rule.effect === "deny" && matches(context, rule),
        );
        expect(resolve(context, ruleList).decision === "deny").toBe(blockMatches);
      }),
      { seed: SEED, numRuns: 1000 },
    );
  });

  it("without a block, decides by the most specific matching rules alone", () => {
    fc.assert(
      fc.property(
        tool,
        site,
        fc.array(ruleWith(["always_allow", "require_approval"]), { maxLength: 8 }),
        (picked, destination, ruleList) => {
          const context = { ...picked, site: destination };
          const matching = ruleList.filter((rule) => matches(context, rule));
          const top = Math.max(0, ...matching.map((rule) => specificity[rule.matchKind]));
          const narrowest = matching.filter((rule) => specificity[rule.matchKind] === top);
          expect(resolve(context, ruleList).decision).toBe(resolve(context, narrowest).decision);
        },
      ),
      { seed: SEED, numRuns: 1000 },
    );
  });
});

const batch = fc.record({
  actions: fc.array(tool, { minLength: 1, maxLength: 3 }),
  site,
  rules,
});
const resolveBatch = (
  input: { actions: typeof tools; site: string | undefined; rules: ActionApprovalRule[] },
  wrapper?: (typeof tools)[number],
) =>
  resolveActionApprovalForTools({
    tools: input.actions.map((action) => ({
      name: action.toolName,
      connectorKind: action.connectorKind,
    })),
    wrapper: wrapper && { name: wrapper.toolName, connectorKind: wrapper.connectorKind },
    site: input.site,
    rules: input.rules,
  });

describe("batch resolution properties", () => {
  it("lets the batch tool's own rules only block it", () => {
    fc.assert(
      fc.property(batch, tool, (input, wrapper) => {
        const wrapperBlocked = resolve({ ...wrapper, site: input.site }, input.rules).decision;
        expect(resolveBatch(input, wrapper).decision).toBe(
          wrapperBlocked === "deny" ? "deny" : resolveBatch(input).decision,
        );
      }),
      { seed: SEED, numRuns: 1000 },
    );
  });
});
