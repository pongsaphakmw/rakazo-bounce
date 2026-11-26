import type {
  AdapterContext,
  WebFetchRequest,
  WebFetchResult,
  WebProvider,
  WebSearchHit,
  WebSearchRequest,
} from "@rakazo/adapter-kit";
import { getLogger } from "@rakazo/logging";
import { isEgressRefused } from "../../../network/network-address.js";

const NON_FALLBACK_URL_ERRORS = new Set([
  "URL is invalid",
  "Only http: and https: URLs are allowed",
  "URL must not contain credentials",
  "URL port is not allowed",
]);

function isNonFallbackFetchError(error: unknown): boolean {
  if (isEgressRefused(error)) return true;
  return error instanceof Error && NON_FALLBACK_URL_ERRORS.has(error.message);
}

/** Tries configured WebProvider instances in order until one succeeds. */
export class FallbackWebProvider implements WebProvider {
  constructor(private readonly providers: readonly WebProvider[]) {
    if (providers.length === 0) {
      throw new Error("FallbackWebProvider requires at least one provider");
    }
  }

  describe() {
    return {
      id: `fallback(${this.providers.map((provider) => provider.describe().id).join(",")})`,
      contractVersion: "1",
      adapterVersion: "0.1.0",
      capabilities: {
        search: true,
        fetch: true,
        keyless: this.providers.some((provider) => provider.describe().capabilities.keyless),
        native: false,
        readability: true,
      },
    };
  }

  async search(request: WebSearchRequest, context: AdapterContext): Promise<WebSearchHit[]> {
    let lastEmpty: WebSearchHit[] | undefined;
    let lastError: unknown;

    for (let index = 0; index < this.providers.length; index += 1) {
      if (request.signal?.aborted || context.signal.aborted) {
        throw request.signal?.reason ?? context.signal.reason ?? new Error("Aborted");
      }
      const provider = this.providers[index]!;
      try {
        const hits = await provider.search(request, context);
        if (hits.length > 0) return hits;
        lastEmpty = hits;
        if (index < this.providers.length - 1) {
          getLogger().warn("web_search returned empty results; falling back to next provider", {
            provider: provider.describe().id,
          });
        }
      } catch (error) {
        if (request.signal?.aborted || context.signal.aborted) throw error;
        if (error instanceof Error && error.message === "query is required") throw error;
        lastError = error;
        if (index < this.providers.length - 1) {
          getLogger().warn("web_search provider failed; falling back to next provider", {
            provider: provider.describe().id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    if (lastEmpty !== undefined) return lastEmpty;
    throw lastError;
  }

  async fetch(request: WebFetchRequest, context: AdapterContext): Promise<WebFetchResult> {
    let lastError: unknown;

    for (let index = 0; index < this.providers.length; index += 1) {
      if (request.signal?.aborted || context.signal.aborted) {
        throw request.signal?.reason ?? context.signal.reason ?? new Error("Aborted");
      }
      const provider = this.providers[index]!;
      try {
        return await provider.fetch(request, context);
      } catch (error) {
        if (request.signal?.aborted || context.signal.aborted) throw error;
        if (isNonFallbackFetchError(error)) throw error;
        lastError = error;
        if (index < this.providers.length - 1) {
          getLogger().warn("web_fetch provider failed; falling back to next provider", {
            provider: provider.describe().id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    throw lastError;
  }
}
