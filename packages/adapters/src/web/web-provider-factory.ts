import type { WebProvider } from "@rakazo/adapter-kit";
import type { BraveWebOptions } from "../providers/web/brave/brave-web.js";
import { BraveWebProvider } from "../providers/web/brave/brave-web.js";
import { FakeWebProvider } from "../providers/web/fake/fake-web.js";
import { FallbackWebProvider } from "../providers/web/fallback/fallback-web.js";
import type { FirecrawlWebOptions } from "../providers/web/firecrawl/firecrawl-web.js";
import { FirecrawlWebProvider } from "../providers/web/firecrawl/firecrawl-web.js";
import type { KeenableWebOptions } from "../providers/web/keenable/keenable-web.js";
import { KeenableWebProvider } from "../providers/web/keenable/keenable-web.js";
import type { KeylessHttpWebOptions } from "../providers/web/keyless-http/keyless-http-web.js";
import { KeylessHttpWebProvider } from "../providers/web/keyless-http/keyless-http-web.js";
import type { ParallelWebOptions } from "../providers/web/parallel/parallel-web.js";
import { ParallelWebProvider } from "../providers/web/parallel/parallel-web.js";
import type { SerpApiWebOptions } from "../providers/web/serpapi/serpapi-web.js";
import { SerpApiWebProvider } from "../providers/web/serpapi/serpapi-web.js";

export type WebProviderFactoryOptions = KeylessHttpWebOptions &
  Partial<
    BraveWebOptions &
      FirecrawlWebOptions &
      SerpApiWebOptions &
      ParallelWebOptions &
      KeenableWebOptions
  >;

function normalizeProviderKind(raw: string): string {
  const kind = raw.trim().toLowerCase();
  if (!kind || kind === "keyless" || kind === "keyless-http") return "keyless-http";
  return kind;
}

function parseProviderKinds(raw: string): string[] {
  const seen = new Set<string>();
  const kinds: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const normalized = normalizeProviderKind(trimmed);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    kinds.push(normalized);
  }
  return kinds;
}

/**
 * Pi 0.84 exposes no provider-neutral native-search API, so the default is keyless HTTP and core
 * runs with no hosted search vendor.
 */
export function resolveWebProviderKind(source: NodeJS.ProcessEnv = process.env): string {
  const raw = source.WEB_PROVIDER?.trim().toLowerCase() ?? "";
  if (!raw || raw === "keyless" || raw === "keyless-http") return "keyless-http";

  const kinds = parseProviderKinds(raw);
  if (kinds.length === 0) return "keyless-http";

  const fallbackKeyless = ["true", "1", "yes"].includes(
    source.WEB_FALLBACK_KEYLESS?.trim().toLowerCase() ?? "",
  );
  if (
    fallbackKeyless &&
    !kinds.includes("keyless-http") &&
    !(kinds.length === 1 && kinds[0] === "fake")
  ) {
    kinds.push("keyless-http");
  }
  return kinds.join(",");
}

function createSingleWebProvider(kind: string, options?: WebProviderFactoryOptions): WebProvider {
  switch (kind) {
    case "brave":
      return new BraveWebProvider(options);
    case "firecrawl":
      return new FirecrawlWebProvider(options);
    case "serpapi":
      return new SerpApiWebProvider(options);
    case "parallel":
      return new ParallelWebProvider(options);
    case "keenable":
      return new KeenableWebProvider(options);
    case "fake":
      return new FakeWebProvider();
    case "keyless-http":
    case "keyless":
    case "":
      return new KeylessHttpWebProvider(options);
    default:
      throw new Error(`Unknown web provider "${kind}"`);
  }
}

const WEB_PROVIDER_LABELS: Readonly<Record<string, string>> = {
  brave: "Brave Search",
  firecrawl: "Firecrawl",
  serpapi: "SerpAPI",
  parallel: "Parallel",
  keenable: "Keenable",
  fake: "Fake search",
  "keyless-http": "Keyless HTTP (Built-in)",
};

/** The name people know a web search backend by, for text the model may repeat to them. */
export function webProviderLabel(kind: string): string {
  const normalized = normalizeProviderKind(kind);
  return WEB_PROVIDER_LABELS[normalized] ?? normalized;
}

/** Compose the explicitly selected backend or fallback chain, retaining the keyless HTTP default. */
export function createWebProvider(
  kind: string = resolveWebProviderKind(),
  options?: WebProviderFactoryOptions,
): WebProvider {
  const kinds = parseProviderKinds(kind);
  if (kinds.length === 0) return new KeylessHttpWebProvider(options);
  const providers = kinds.map((singleKind) => createSingleWebProvider(singleKind, options));
  if (providers.length === 1) return providers[0]!;
  return new FallbackWebProvider(providers);
}
