import { expect, it, vi } from "vitest";
import { listOpenRouterDecisionModels } from "./decision-list.js";

const decisions = { output_modalities: ["decisions"] };

it("lists only priced, pinned decision models, priced per million input tokens", async () => {
  const fetchMock = vi.fn<typeof fetch>(async () =>
    Response.json({
      data: [
        {
          id: "example/decider-v1:free",
          name: "Example: Decider v1 (free)",
          architecture: decisions,
          pricing: { prompt: "0" },
        },
        {
          id: "example/decider-v2",
          name: "Example: Decider v2",
          architecture: decisions,
          pricing: { prompt: "0.000000042" },
        },
        {
          id: "~example/decider-latest",
          name: "Example: Decider Latest",
          architecture: decisions,
          pricing: { prompt: "0.000000042" },
        },
        { id: "example/unpriced", architecture: decisions, pricing: { prompt: "-1" } },
        {
          id: "example/chat",
          architecture: { output_modalities: ["text"] },
          pricing: { prompt: "0" },
        },
        { name: "No id" },
      ],
    }),
  );
  const signal = new AbortController().signal;

  await expect(listOpenRouterDecisionModels("fake-key", signal, fetchMock)).resolves.toEqual([
    { id: "example/decider-v1:free", label: "Example: Decider v1 (free)", inputUsdPerMillion: 0 },
    { id: "example/decider-v2", label: "Example: Decider v2", inputUsdPerMillion: 0.042 },
  ]);
  expect(fetchMock).toHaveBeenCalledWith(
    "https://openrouter.ai/api/v1/models?output_modalities=decisions",
    expect.objectContaining({
      redirect: "error",
      signal,
      headers: expect.objectContaining({ Authorization: "Bearer fake-key" }),
    }),
  );
});
