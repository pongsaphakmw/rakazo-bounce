import type { AdapterContext, WebProvider } from "@rakazo/adapter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { egressRefused } from "../../../network/network-address.js";
import { createWebProvider, resolveWebProviderKind } from "../../../web/web-provider-factory.js";
import { FakeWebProvider } from "../fake/fake-web.js";
import { FallbackWebProvider } from "./fallback-web.js";

const context: AdapterContext = {
  operationId: "operation",
  traceId: "trace",
  spaceId: "space",
  userId: "user",
  botId: "bot",
  signal: new AbortController().signal,
};

afterEach(() => vi.unstubAllEnvs());

describe("FallbackWebProvider and factory resolution", () => {
  it("resolves comma-separated chains, deduplicates, and honors WEB_FALLBACK_KEYLESS", () => {
    expect(resolveWebProviderKind({})).toBe("keyless-http");
    expect(resolveWebProviderKind({ WEB_PROVIDER: " brave , firecrawl , brave " })).toBe(
      "brave,firecrawl",
    );
    expect(
      resolveWebProviderKind({
        WEB_PROVIDER: "brave,serpapi",
        WEB_FALLBACK_KEYLESS: "true",
      }),
    ).toBe("brave,serpapi,keyless-http");
    expect(
      resolveWebProviderKind({
        WEB_PROVIDER: "fake",
        WEB_FALLBACK_KEYLESS: "true",
      }),
    ).toBe("fake");
    expect(
      createWebProvider("brave,firecrawl,serpapi,keyless-http").describe().id,
    ).toBe("fallback(brave,firecrawl,serpapi,keyless-http)");
  });

  it("falls back when primary search throws or returns empty results", async () => {
    const failingPrimary = new FakeWebProvider();
    failingPrimary.search = async () => {
      throw new Error("HTTP 429");
    };
    const emptySecondary = new FakeWebProvider();
    emptySecondary.searchHits = [];
    const workingTertiary = new FakeWebProvider();
    workingTertiary.searchHits = [
      { url: "https://example.test/ok", title: "OK", snippet: "Worked" },
    ];

    const fallback = new FallbackWebProvider([failingPrimary, emptySecondary, workingTertiary]);
    expect(await fallback.search({ query: "hello" }, context)).toEqual([
      { url: "https://example.test/ok", title: "OK", snippet: "Worked" },
    ]);
  });

  it("falls back on transient fetch errors but never bypasses SSRF or invalid URL errors", async () => {
    const failingFetch = new FakeWebProvider();
    failingFetch.fetch = async () => {
      throw new Error("upstream error");
    };
    const backup = new FakeWebProvider();
    backup.fetchResult = {
      url: "https://example.test/page",
      title: "Backup",
      text: "Backup content",
      truncated: false,
    };

    const chain = new FallbackWebProvider([failingFetch, backup]);
    expect(await chain.fetch({ url: "https://example.test/page" }, context)).toEqual(
      backup.fetchResult,
    );

    const ssrfPrimary: WebProvider = {
      describe: () => failingFetch.describe(),
      search: async () => [],
      fetch: async () => {
        throw egressRefused("10.0.0.1", new Error("URL resolves to a private address"));
      },
    };
    let backupCalled = false;
    const neverCalledBackup: WebProvider = {
      describe: () => backup.describe(),
      search: async () => [],
      fetch: async () => {
        backupCalled = true;
        return backup.fetchResult!;
      },
    };

    const guardedChain = new FallbackWebProvider([ssrfPrimary, neverCalledBackup]);
    await expect(guardedChain.fetch({ url: "https://intranet.example.test/" }, context)).rejects.toThrow(
      "private",
    );
    expect(backupCalled).toBe(false);
  });
});
