import type { AdapterContext, WebProvider } from "@rakazo/adapter-kit";
import { describe, expect, it } from "vitest";
import { BraveWebProvider } from "../providers/web/brave/brave-web.js";
import { FakeWebProvider } from "../providers/web/fake/fake-web.js";
import { FallbackWebProvider } from "../providers/web/fallback/fallback-web.js";
import { FirecrawlWebProvider } from "../providers/web/firecrawl/firecrawl-web.js";
import { KeenableWebProvider } from "../providers/web/keenable/keenable-web.js";
import { keenableMcpFixture } from "../providers/web/keenable/keenable-web.test-support.js";
import {
  KeylessHttpWebProvider,
  parseDuckDuckGoResults,
} from "../providers/web/keyless-http/keyless-http-web.js";
import { ParallelWebProvider } from "../providers/web/parallel/parallel-web.js";
import { parallelMcpFixture } from "../providers/web/parallel/parallel-web.test-support.js";
import { SerpApiWebProvider } from "../providers/web/serpapi/serpapi-web.js";

const ctx: AdapterContext = {
  operationId: "1",
  traceId: "1",
  spaceId: "w",
  userId: "u",
  signal: new AbortController().signal,
};

const publicResolver = async () => [{ address: "203.0.113.10", family: 4 as const }];

/**
 * Offline conformance: every WebProvider must advertise search+fetch and honor
 * the request shape. Callers inject fetch/backends so this stays offline.
 */
async function assertWebConformance(provider: WebProvider) {
  const desc = provider.describe();
  expect(desc.capabilities.search).toBe(true);
  expect(desc.capabilities.fetch).toBe(true);
  expect(desc.capabilities.readability).toBe(true);
  expect(desc.contractVersion).toBe("1");

  const hits = await provider.search({ query: "q", maxResults: 3 }, ctx);
  expect(hits.length).toBeGreaterThan(0);
  expect(hits[0]?.url).toMatch(/^https?:\/\//);

  const page = await provider.fetch({ url: hits[0]!.url, maxChars: 500 }, ctx);
  expect(page.title).toBeTruthy();
  expect(page.text.length).toBeGreaterThan(0);
}

describe("web provider conformance", () => {
  it("holds for Parallel through the real MCP transport (offline)", async () => {
    await assertWebConformance(new ParallelWebProvider(parallelMcpFixture().network));
  });
  it("holds for Keenable through the real MCP transport (offline)", async () => {
    await assertWebConformance(new KeenableWebProvider(keenableMcpFixture().network));
  });
  it("holds for fake (offline)", async () => {
    const fake = new FakeWebProvider();
    fake.searchHits = [{ title: "Hit", url: "https://example.test/page", snippet: "…" }];
    fake.fetchResult = {
      url: "https://example.test/page",
      title: "Hit",
      text: "body",
      truncated: false,
    };
    await assertWebConformance(fake);
  });

  it("holds for keyless HTTP with an injected backend (offline)", async () => {
    const searchEndpoint = "https://search.example.test/html/";
    const searchHtml = `
      <div class="result">
        <a class="result__a" href="https://example.test/a">Alpha</a>
        <div class="result__snippet">Snippet</div>
      </div>`;
    const pageHtml = `<html><title>Page</title><body><p>Readable body text for conformance.</p></body></html>`;
    const fetchMock: typeof fetch = async (input) => {
      const href = String(input);
      if (href.startsWith(searchEndpoint)) {
        return new Response(searchHtml, { status: 200 });
      }
      return new Response(pageHtml, { status: 200, headers: { "content-type": "text/html" } });
    };
    const provider = new KeylessHttpWebProvider({
      fetch: fetchMock,
      resolveHostname: publicResolver,
      searchBackend: {
        id: "test-html",
        endpoint: searchEndpoint,
        parse: parseDuckDuckGoResults,
      },
    });
    await assertWebConformance(provider);
  });

  it("holds for Brave (offline)", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const href = String(input);
      if (href.startsWith("https://api.search.brave.com/")) {
        return new Response(
          JSON.stringify({
            web: { results: [{ url: "https://example.test/brave", title: "Brave", description: "Hit" }] },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("<html><title>Page</title><body><p>Brave body.</p></body></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    };
    await assertWebConformance(
      new BraveWebProvider({ apiKey: "k", fetch: fetchMock, resolveHostname: publicResolver }),
    );
  });

  it("holds for Firecrawl (offline)", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const href = String(input);
      if (href.endsWith("/v1/search")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ url: "https://example.test/fc", title: "FC", description: "Hit" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { markdown: "Firecrawl body.", metadata: { title: "FC Page" } },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };
    await assertWebConformance(
      new FirecrawlWebProvider({ apiKey: "k", fetch: fetchMock, resolveHostname: publicResolver }),
    );
  });

  it("holds for SerpAPI (offline)", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const href = String(input);
      if (href.startsWith("https://serpapi.com/")) {
        return new Response(
          JSON.stringify({
            organic_results: [{ link: "https://example.test/serp", title: "Serp", snippet: "Hit" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("<html><title>Page</title><body><p>Serp body.</p></body></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    };
    await assertWebConformance(
      new SerpApiWebProvider({ apiKey: "k", fetch: fetchMock, resolveHostname: publicResolver }),
    );
  });

  it("holds for Fallback chain (offline)", async () => {
    const failing = new FakeWebProvider();
    failing.search = async () => {
      throw new Error("primary failed");
    };
    failing.fetch = async () => {
      throw new Error("primary fetch failed");
    };
    const backup = new FakeWebProvider();
    backup.searchHits = [{ title: "Backup", url: "https://example.test/backup", snippet: "ok" }];
    backup.fetchResult = {
      url: "https://example.test/backup",
      title: "Backup",
      text: "body",
      truncated: false,
    };
    await assertWebConformance(new FallbackWebProvider([failing, backup]));
  });
});
