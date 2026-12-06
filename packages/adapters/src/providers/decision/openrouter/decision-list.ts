import { bestEffort } from "@rakazo/logging";
import { z } from "zod";
import type { ListedDecisionModel } from "../../../approvals/model-descriptor.js";
import { readBodyCapped } from "../../../web/web-ssrf.js";

/** Only models that answer decisions; `all` would list every chat model too. */
const DECISION_MODELS_URL = "https://openrouter.ai/api/v1/models?output_modalities=decisions";
const MAX_LIST_BYTES = 4_000_000;

const listedSchema = z.object({
  id: z.string().trim().min(1).max(512),
  name: z.string().trim().max(200).optional(),
  architecture: z.object({ output_modalities: z.array(z.string()) }).optional(),
  /** USD per token, as a decimal string. */
  pricing: z.object({ prompt: z.string().trim().min(1).optional() }).optional(),
});

/** The decision models the key's account can call, priced per million input tokens. */
export async function listOpenRouterDecisionModels(
  apiKey: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<ListedDecisionModel[]> {
  const response = await fetchImpl(DECISION_MODELS_URL, {
    redirect: "error",
    signal,
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
  });
  if (!response.ok) {
    void bestEffort("cancel a refused decision model list", response.body?.cancel());
    throw new Error(`Decision model list failed with ${response.status}`);
  }
  const body = z
    .object({ data: z.array(z.unknown()) })
    .parse(
      JSON.parse(new TextDecoder().decode(await readBodyCapped(response, MAX_LIST_BYTES, signal))),
    );
  return body.data.flatMap((raw) => {
    const entry = listedSchema.safeParse(raw);
    if (!entry.success) return [];
    const { id, name, architecture, pricing } = entry.data;
    // A `~` alias moves to newer models, so a pass floor set for one would not hold.
    if (id.startsWith("~") || !architecture?.output_modalities.includes("decisions")) return [];
    const perToken = id.endsWith(":free") ? 0 : Number(pricing?.prompt ?? Number.NaN);
    // An unpriced model could not be accounted for, so it is not offered.
    if (!Number.isFinite(perToken) || perToken < 0) return [];
    return [
      {
        id,
        label: name || id,
        inputUsdPerMillion: Number((perToken * 1_000_000).toPrecision(12)),
      },
    ];
  });
}
