import type { AssistantMessage, Context, Model } from "@earendil-works/pi-ai";
import { AssistantMessageEventStream } from "@earendil-works/pi-ai/utils/event-stream";
import type { AgentRunRequest, AgentRuntimeEvent } from "@rakazo/adapter-kit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTOMATED_MESSAGE_LABEL } from "../../messaging/automated-messages.prompt.js";
import { saveWorkPlan, WORK_PLAN_TOOL } from "../../tasks/work-plan.js";
import { workTools } from "../../tools/builtin-work.tool-definition.js";

const providerState = vi.hoisted(() => ({
  models: new Map<string, Record<string, unknown>>(),
  stream: vi.fn(),
}));

vi.mock("@earendil-works/pi-ai/providers/all", () => ({
  builtinModels: () => ({
    getModel: (provider: string, id: string) => providerState.models.get(`${provider}/${id}`),
    streamSimple: (...args: unknown[]) => providerState.stream(...args),
  }),
}));
vi.mock("./models/pi-local-provider.js", () => ({
  registerLocalProvider: (models: unknown) => models,
}));
vi.mock("./models/pi-openai-compatible-provider.js", () => ({
  OPENAI_COMPATIBLE_PROVIDER_ID: "openai-compatible",
  registerOpenAiCompatibleCatalog: (models: unknown) => models,
  registerOpenAiCompatibleRuntime: (models: unknown) => models,
}));

import { PiAgentRuntime } from "./pi-runtime.js";

const model: Model<"anthropic-messages"> = {
  provider: "anthropic",
  id: "plan-model",
  name: "plan-model",
  api: "anthropic-messages",
  baseUrl: "https://models.invalid",
  reasoning: false,
  input: ["text"],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 200_000,
  maxTokens: 8192,
};

function reply(content: AssistantMessage["content"]): AssistantMessage {
  return {
    role: "assistant",
    content,
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 10,
      output: 10,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 20,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason: content.some((part) => part.type === "toolCall") ? "toolUse" : "stop",
    timestamp: Date.now(),
  };
}

function stream(message: AssistantMessage) {
  const result = new AssistantMessageEventStream();
  result.push({ type: "start", partial: { ...message, content: [] } });
  for (const [contentIndex, part] of message.content.entries()) {
    if (part.type !== "toolCall") continue;
    result.push({ type: "toolcall_start", contentIndex, partial: message });
    result.push({ type: "toolcall_end", contentIndex, toolCall: part, partial: message });
  }
  result.push({
    type: "done",
    reason: message.stopReason === "toolUse" ? "toolUse" : "stop",
    message,
  });
  result.end(message);
  return result;
}

const plan = (
  id: string,
  done: readonly [boolean, boolean],
): AssistantMessage["content"][number] => ({
  type: "toolCall",
  id,
  name: "work_plan",
  arguments: {
    steps: [
      { text: "Check the home page", done: done[0] },
      { text: "Check the pricing page", done: done[1] },
    ],
  },
});

/** Answers each model call with the next scripted reply and keeps what it was sent. */
function scripted(replies: AssistantMessage["content"][]) {
  const contexts: Context[] = [];
  providerState.stream.mockImplementation((_model: unknown, context: Context) => {
    contexts.push(structuredClone(context));
    return stream(reply(replies[contexts.length - 1] ?? [{ type: "text", text: "Extra." }]));
  });
  return contexts;
}

const lastUserText = (context: Context) => {
  const message = context.messages.findLast((item) => item.role === "user");
  return typeof message?.content === "string" ? message.content : JSON.stringify(message?.content);
};

async function run() {
  const events: AgentRuntimeEvent[] = [];
  const input = {
    botId: "bot",
    threadId: "thread",
    runId: "run",
    prompt: "Check that the site works",
    instructions: "Use tools when useful.",
    history: [],
    tools: workTools.filter((tool) => tool.name === WORK_PLAN_TOOL),
    model: { provider: model.provider, id: model.id, apiKey: "fake-key" },
    executeTool: vi.fn(async (_name: string, args: Record<string, unknown>) => saveWorkPlan(args)),
  } as unknown as AgentRunRequest;
  for await (const event of new PiAgentRuntime().run(input, {
    operationId: "operation",
    traceId: "trace",
    spaceId: "space",
    userId: "user",
    signal: new AbortController().signal,
  })) {
    events.push(event);
  }
  return events;
}

beforeEach(() => {
  providerState.models.clear();
  providerState.models.set(
    `${model.provider}/${model.id}`,
    model as unknown as Record<string, unknown>,
  );
  providerState.stream.mockReset();
});

describe("Pi runtime with a work plan the model leaves unfinished", () => {
  it("sends the open steps back and lets the turn go on to finish them", async () => {
    const contexts = scripted([
      [plan("plan-1", [false, false])],
      [{ type: "text", text: "The home page works." }],
      [plan("plan-2", [true, true])],
      [{ type: "text", text: "Both pages work." }],
    ]);

    const events = await run();

    expect(contexts).toHaveLength(4);
    const nudge = lastUserText(contexts[2]!);
    expect(nudge.startsWith(AUTOMATED_MESSAGE_LABEL)).toBe(true);
    expect(nudge).toContain('"Check the home page", "Check the pricing page"');
    // The early answer is kept, and a turn break keeps it apart from the finished one.
    const written = events
      .map((event) => (event.type === "text" ? event.text : event.type === "turn" ? "|" : ""))
      .join("");
    expect(written).toMatch(/^The home page works\.\|+Both pages work\.$/);
    // The working line says how far the plan is, not just that a tool ran.
    expect(events).toContainEqual({ type: "progress", text: "Plan: 2 of 2 done", activity: true });
  });

  it("does not repeat a reminder the model answered without doing more work", async () => {
    const contexts = scripted([
      [plan("plan-1", [true, false])],
      [{ type: "text", text: "The pricing page needs a login." }],
      [{ type: "text", text: "I cannot check it without one." }],
    ]);

    await run();

    expect(contexts).toHaveLength(3);
    expect(lastUserText(contexts[2]!)).toContain('"Check the pricing page"');
  });

  it("reminds at most twice in one run", async () => {
    const contexts = scripted([
      [plan("plan-1", [false, false])],
      [{ type: "text", text: "First answer." }],
      [plan("plan-2", [true, false])],
      [{ type: "text", text: "Second answer." }],
      [plan("plan-3", [true, false])],
      [{ type: "text", text: "Third answer." }],
    ]);

    await run();

    expect(contexts).toHaveLength(6);
  });

  it("leaves a finished plan alone", async () => {
    const contexts = scripted([
      [plan("plan-1", [true, true])],
      [{ type: "text", text: "Both pages work." }],
    ]);

    await run();

    expect(contexts).toHaveLength(2);
  });
});
