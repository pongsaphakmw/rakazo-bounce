import type { SecretStore, WebProvider } from "@rakazo/adapter-kit";
import type { PrismaClient } from "@rakazo/db";
import { getLogger } from "@rakazo/logging";
import { BraveWebProvider } from "../providers/web/brave/brave-web.js";
import { FallbackWebProvider } from "../providers/web/fallback/fallback-web.js";
import { FirecrawlWebProvider } from "../providers/web/firecrawl/firecrawl-web.js";
import { KeylessHttpWebProvider } from "../providers/web/keyless-http/keyless-http-web.js";
import { SerpApiWebProvider } from "../providers/web/serpapi/serpapi-web.js";

export function serializeSearchSecret(secret: { apiKey: string }): string {
  return JSON.stringify({ apiKey: secret.apiKey });
}

export function parseSearchSecret(plaintext: string): { apiKey: string } | null {
  const trimmed = plaintext.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as { apiKey?: unknown } | null;
    if (parsed && typeof parsed === "object" && typeof parsed.apiKey === "string") {
      const apiKey = parsed.apiKey.trim();
      return apiKey ? { apiKey } : null;
    }
  } catch {
    // Legacy or raw key string fallback.
  }
  return { apiKey: trimmed };
}

type SearchProviderResolveDeps = {
  prisma?: Partial<
    Pick<PrismaClient, "userSearchProviderChoice" | "userSearchCredential" | "secret">
  >;
  secretStore?: Pick<SecretStore, "load">;
};

export async function resolveUserWebProvider(
  deps: SearchProviderResolveDeps,
  userId: string,
  fallbackProvider: WebProvider,
): Promise<{ provider: WebProvider; redact: string[] }> {
  if (
    !userId ||
    !deps.prisma?.userSearchProviderChoice ||
    !deps.prisma?.userSearchCredential ||
    !deps.prisma?.secret ||
    !deps.secretStore
  ) {
    return { provider: fallbackProvider, redact: [] };
  }

  const choices = await deps.prisma.userSearchProviderChoice.findMany({
    where: { userId },
    orderBy: { position: "asc" },
  });
  if (choices.length === 0) {
    return { provider: fallbackProvider, redact: [] };
  }

  const credentials = await deps.prisma.userSearchCredential.findMany({
    where: { userId },
  });
  const credentialByProvider = new Map(credentials.map((entry) => [entry.provider, entry]));
  const secretIds = [...new Set(credentials.map((entry) => entry.secretId).filter(Boolean))];
  const secrets =
    secretIds.length > 0
      ? await deps.prisma.secret.findMany({
          where: { id: { in: secretIds }, userId, spaceId: null },
          select: { id: true, ciphertext: true },
        })
      : [];
  const secretById = new Map(secrets.map((entry) => [entry.id, entry]));

  const providers: WebProvider[] = [];
  const redact: string[] = [];

  for (const choice of choices) {
    if (choice.provider === "keyless-http") {
      providers.push(new KeylessHttpWebProvider());
      continue;
    }
    const cred = credentialByProvider.get(choice.provider);
    if (!cred) {
      getLogger().warn("Skipping search provider without saved credentials", {
        provider: choice.provider,
        userId,
      });
      continue;
    }
    const secret = secretById.get(cred.secretId);
    if (!secret) {
      getLogger().warn("Skipping search provider without saved secret", {
        provider: choice.provider,
        userId,
      });
      continue;
    }
    try {
      const plaintext = await deps.secretStore.load(secret.ciphertext, secret.id);
      const parsed = parseSearchSecret(plaintext);
      if (!parsed) continue;
      redact.push(parsed.apiKey);
      if (choice.provider === "brave") {
        providers.push(
          new BraveWebProvider({
            apiKey: parsed.apiKey,
            ...(cred.baseUrl ? { endpoint: cred.baseUrl } : {}),
          }),
        );
      } else if (choice.provider === "firecrawl") {
        providers.push(
          new FirecrawlWebProvider({
            apiKey: parsed.apiKey,
            ...(cred.baseUrl ? { baseUrl: cred.baseUrl } : {}),
          }),
        );
      } else if (choice.provider === "serpapi") {
        providers.push(
          new SerpApiWebProvider({
            apiKey: parsed.apiKey,
            ...(cred.engine ? { engine: cred.engine } : {}),
          }),
        );
      }
    } catch (error) {
      getLogger().warn("Failed to load user search provider credential", {
        provider: choice.provider,
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (providers.length === 0) return { provider: fallbackProvider, redact };
  if (providers.length === 1) return { provider: providers[0]!, redact };
  return { provider: new FallbackWebProvider(providers), redact };
}
