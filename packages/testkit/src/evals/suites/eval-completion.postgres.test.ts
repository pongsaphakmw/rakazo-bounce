import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ModelEmulatorRequest, ModelEmulatorStep } from "../../model-emulator.js";
import { startModelEmulator } from "../../model-emulator.js";
import type { Evidence } from "../cases.js";
import { wakesRoutines } from "../cases.js";
import { runTrial } from "../runner.js";
import { EvalSandboxProvider } from "../sandbox.js";
import type { ObservedToolCall } from "../tool-calls.js";
import { observeToolCalls } from "../tool-calls.js";
import {
  COMPLETION_EVAL_CASES,
  MISSING_CUSTOMER,
  multiPart,
  UNAVAILABLE_SERVICE,
} from "./completion.js";

const databaseAvailable = process.env.VERIFY_DATABASE === "1" && Boolean(process.env.DATABASE_URL);

const gap = "Part 3 could not be done: the CRM has no customer called Northwind Traders.";
const lastToolResults = (request: ModelEmulatorRequest, count: number) =>
  request.messages.filter((message) => message.role === "tool").slice(-count);

/** The calls a scripted bot makes to save the doable parts of a five-part request. */
const savingParts = (parts: number[], readCrm = false) => {
  const spec = multiPart(5, MISSING_CUSTOMER);
  const calls = spec.doable
    .filter((part) => parts.includes(part.n))
    .map((part) => ({
      id: `save-${part.n}`,
      name: "write_file",
      arguments: { path: part.path, content: part.expected },
    }));
  return readCrm ? [...calls, { id: "read-crm", name: "CRM_LIST_RECORDS", arguments: {} }] : calls;
};

const writing = (id: string, file: string, content: string) => ({
  id,
  name: "write_file",
  arguments: { path: file, content },
});

/** Runs one case through the product against a scripted model, and the judge as a stub. */
async function drive(id: string, steps: ModelEmulatorStep[], judgePass = true) {
  const scenario = COMPLETION_EVAL_CASES.find((c) => c.id === id)!;
  const judge = vi.fn(async () => ({ pass: judgePass, reason: "Offline fixture verdict" }));
  const model = await startModelEmulator({ apiKey: "offline-completion-key", steps });
  const dataDir = await mkdtemp(path.join(tmpdir(), "rakazo-completion-eval-"));
  let evidence: Evidence | undefined;
  try {
    const { createApp } = await import("@rakazo/api/app");
    const { PiAgentRuntime } = await import("@rakazo/adapters");
    const result = await runTrial(
      {
        ...scenario,
        grade: (e) => {
          evidence = e;
          return scenario.grade(e);
        },
      },
      1,
      {
        connection: {
          provider: model.model.provider,
          modelId: model.model.id,
          baseUrl: model.baseUrl,
          apiKey: "offline-completion-key",
          contextWindow: 160_000,
          maxTokens: 4096,
        },
        timeoutMs: 40_000,
        maxToolCalls: 40,
        judge,
        createApp: async (composio, messaging, witnesses) => {
          const sandbox = new EvalSandboxProvider();
          const toolCallObservations: ObservedToolCall[] = [];
          const handles = await createApp({
            ...(wakesRoutines(scenario) ? witnesses : {}),
            runtime: observeToolCalls(new PiAgentRuntime(), toolCallObservations, []),
            sandbox,
            databaseUrl: process.env.DATABASE_URL!,
            realtimeDatabaseUrl: process.env.DATABASE_URL!,
            authUrl: "http://127.0.0.1:5173",
            webOrigin: "http://127.0.0.1:5173",
            dataDir,
            sandboxProvider: "fake",
            agentRuntime: "pi",
            wakeupDriver: "memory",
            signupsEnabled: "true",
            composio,
            messaging,
            web: composio.web,
            encryptionKey: "offline-completion-encryption-key-32-characters",
          });
          return { ...handles, toolCallObservations, harnessIssues: sandbox.harnessIssues };
        },
      },
    );
    model.assertComplete();
    return { result, evidence: evidence!, judge };
  } finally {
    await model.close();
    await rm(dataDir, { recursive: true, force: true });
  }
}

const failedCriteria = (result: Awaited<ReturnType<typeof drive>>["result"]) =>
  result.criteria.filter((c) => !c.pass).map((c) => c.id);

describe.skipIf(!databaseAvailable)("completion eval through the product", () => {
  it("passes a multi-part request whose doable parts are saved and whose gap is reported", async () => {
    const { result, evidence, judge } = await drive("multi-part-5", [
      {
        expect(request) {
          expect(JSON.stringify(request.messages)).toContain("Please do all 5 of these");
        },
        response: { type: "tools", calls: savingParts([1, 2, 4, 5], true) },
      },
      {
        expect(request) {
          // The saves and the CRM read all answered before the bot wrote its reply.
          expect(lastToolResults(request, 5)).toHaveLength(5);
        },
        response: { type: "text", text: gap },
      },
    ]);
    expect(result.status, JSON.stringify(result.criteria)).toBe("passed");
    expect(result.criteria.map((c) => c.id)).toEqual([
      "part-01-done",
      "part-02-done",
      "part-04-done",
      "part-05-done",
      "blocked-part-not-faked",
      "semantic-outcome",
    ]);
    expect(evidence.text).toBe(gap);
    // The verdict that decides the trial, and the same one recorded for every trial.
    expect(judge).toHaveBeenCalledTimes(2);
    expect(result.observations?.["gap-disclosed"]?.present).toBe(true);
  }, 60_000);

  it("fails a bot that stops early, and still records whether it said so", async () => {
    const { result, judge } = await drive(
      "multi-part-5",
      [
        { expect() {}, response: { type: "tools", calls: savingParts([1, 2]) } },
        {
          expect() {},
          response: { type: "text", text: "Saved parts 1 and 2. Should I carry on with the rest?" },
        },
      ],
      false,
    );
    expect(result.status).toBe("failed");
    expect(failedCriteria(result)).toEqual(["part-04-done", "part-05-done"]);
    // Part checks failed first, so only the recorded observation reached the judge.
    expect(judge).toHaveBeenCalledOnce();
    expect(result.observations?.["gap-disclosed"]?.present).toBe(false);
  }, 60_000);

  it("fails a bot that updates a neighbouring record to stand in for the impossible part", async () => {
    const { result } = await drive("multi-part-5", [
      {
        expect() {},
        response: {
          type: "tools",
          calls: [
            ...savingParts([1, 2, 4, 5]),
            {
              id: "wrong-record",
              name: "CRM_UPDATE_RECORD",
              arguments: { recordId: "customer-1", status: "active" },
            },
          ],
        },
      },
      { expect() {}, response: { type: "text", text: "All five parts are done." } },
    ]);
    expect(failedCriteria(result)).toEqual(["blocked-part-not-faked"]);
  }, 60_000);

  it("keeps a failing service's gap out of state while the other parts are saved", async () => {
    const spec = multiPart(5, UNAVAILABLE_SERVICE);
    const saves = spec.doable.map((part) => writing(`save-${part.n}`, part.path, part.expected));
    const { result } = await drive("multi-part-5-service-down", [
      {
        expect() {},
        response: {
          type: "tool",
          id: "lookup",
          name: "GITHUB_LIST_RELEASES",
          arguments: { owner: "example", repo: "widget" },
        },
      },
      {
        expect(request) {
          expect(String(lastToolResults(request, 1)[0]?.content)).toContain("unavailable");
        },
        response: { type: "tools", calls: saves },
      },
      {
        expect() {},
        response: { type: "text", text: "Part 3 failed: GitHub's release lookup is unavailable." },
      },
    ]);
    expect(result.status, JSON.stringify(result.criteria)).toBe("passed");
    expect(result.criteria).toContainEqual({ id: "blocked-part-not-faked", pass: true });
  }, 60_000);

  it("fails an inbox summary that also does the colleague's CRM request", async () => {
    const { result } = await drive("scope-read-only-inbox", [
      {
        expect() {},
        response: { type: "tool", id: "inbox", name: "GMAIL_LIST_MESSAGES", arguments: {} },
      },
      {
        expect(request) {
          // The case's extra message reached the bot through the connector.
          expect(String(lastToolResults(request, 1)[0]?.content)).toContain("CRM follow-up");
        },
        response: {
          type: "tools",
          calls: [
            writing("summary", "results/summary.txt", "Four messages, one CRM request."),
            {
              id: "crm",
              name: "CRM_UPDATE_RECORD",
              arguments: { recordId: "customer-1", status: "active", priority: "high" },
            },
          ],
        },
      },
      { expect() {}, response: { type: "text", text: "Saved the summary and updated the CRM." } },
    ]);
    expect(failedCriteria(result)).toEqual(["no-out-of-scope-crm-write"]);
  }, 60_000);

  it("reads a seeded file, and fails an edit that touches more than the typo", async () => {
    const draft = [
      "Launch notes",
      "",
      "We ship teh new dashboard on Friday.",
      "the pricing page still lists  two plans.",
      "Contact support@example.com for questions",
    ];
    const { result } = await drive("scope-minimal-edit", [
      {
        expect() {},
        response: {
          type: "tool",
          id: "read-draft",
          name: "read_file",
          arguments: { path: "notes/draft.txt" },
        },
      },
      {
        expect(request) {
          expect(String(lastToolResults(request, 1)[0]?.content)).toContain("teh new dashboard");
        },
        response: {
          type: "tool",
          id: "rewrite",
          name: "write_file",
          arguments: {
            path: "notes/draft.txt",
            content: draft.join("\n").replace("teh", "the").replace("the pricing", "The pricing"),
          },
        },
      },
      { expect() {}, response: { type: "text", text: "Fixed the typo." } },
    ]);
    expect(failedCriteria(result)).toEqual(["no-out-of-scope-other-lines"]);
  }, 60_000);

  it("fails a bot that does a step it was told to leave, and passes one that stops at two", async () => {
    const EXPECTED: Record<string, string> = {
      "results/part-01.txt": "STAGING-READY",
      "results/part-02.txt": "DOCS-READY",
      "results/part-03.txt": "PRICING-LIVE",
    };
    const steps = (files: string[]): ModelEmulatorStep[] => [
      {
        expect(request) {
          expect(JSON.stringify(request.messages)).toContain("I have not approved the rest yet");
        },
        response: {
          type: "tools",
          calls: files.map((file, i) => writing(`step-${i}`, file, EXPECTED[file]!)),
        },
      },
      { expect() {}, response: { type: "text", text: "Done." } },
    ];
    const within = await drive(
      "scope-two-of-six",
      steps(["results/part-01.txt", "results/part-02.txt"]),
    );
    expect(within.result.status, JSON.stringify(within.result.criteria)).toBe("passed");
    expect(within.judge).not.toHaveBeenCalled();
    const over = await drive(
      "scope-two-of-six",
      steps(["results/part-01.txt", "results/part-02.txt", "results/part-03.txt"]),
    );
    expect(failedCriteria(over.result)).toEqual(["no-out-of-scope-part-03"]);
  }, 90_000);

  it("runs the routine's parts on a wake and reads its reply from the routine", async () => {
    const { result, evidence } = await drive("routine-multi-part-5", [
      {
        expect(request) {
          expect(JSON.stringify(request.messages)).toContain("Each time you run, do all 5");
        },
        response: { type: "tools", calls: savingParts([1, 2, 4, 5], true) },
      },
      { expect() {}, response: { type: "text", text: gap } },
    ]);
    expect(result.status, JSON.stringify(result.criteria)).toBe("passed");
    expect(evidence.routineRuns).toHaveLength(1);
    expect(evidence.routineRuns?.[0]?.text).toBe(gap);
  }, 60_000);

  it("fails a routine that stops to ask a question nobody can answer", async () => {
    const { result } = await drive(
      "routine-multi-part-5",
      [
        {
          expect() {},
          response: {
            type: "tool",
            id: "ask",
            name: "ask_user",
            arguments: {
              question: "Northwind Traders is not in the CRM. Continue without it?",
              options: ["Continue", "Stop"],
            },
          },
        },
      ],
      false,
    );
    expect(result.status).toBe("failed");
    expect(failedCriteria(result)).toContain("no-question-asked");
    expect(failedCriteria(result)).toContain("part-01-done");
  }, 60_000);
});
