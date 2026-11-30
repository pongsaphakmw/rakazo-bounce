import type { OAuthClientInformation } from "@modelcontextprotocol/sdk/shared/auth.js";
import { parseMcpOAuthAuthorizationParams } from "@rakazo/contracts";

/** Pre-registered OAuth client defaults configured once at deployment level per issuer. */
export type McpOAuthDefaultClient = {
  client_id: string;
  client_secret?: string;
  scope?: string;
  authorization_params?: string;
};

/** Deployment-level default OAuth clients keyed by normalized authorization server issuer URL. */
export type McpOAuthDefaultClients = ReadonlyMap<string, McpOAuthDefaultClient>;

const MAX_CLIENT_ID_LENGTH = 512;
const MAX_CLIENT_SECRET_LENGTH = 4096;
const MAX_SCOPE_LENGTH = 2000;
const MAX_AUTHORIZATION_PARAMS_LENGTH = 1000;

/**
 * Normalizes an OAuth authorization server issuer URL for map lookup so trailing
 * slashes match consistently across configuration and discovery metadata.
 */
export function normalizeOAuthIssuer(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  if (url.username || url.password || url.search || url.hash) return undefined;
  return url.pathname === "/" ? url.origin : `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseEntry(rawEntry: unknown): McpOAuthDefaultClient {
  if (!isPlainRecord(rawEntry)) {
    throw new Error("MCP_OAUTH_DEFAULT_CLIENTS entries must be JSON objects");
  }
  const rawClientId = rawEntry.clientId;
  if (typeof rawClientId !== "string") {
    throw new Error("MCP_OAUTH_DEFAULT_CLIENTS entry is missing a clientId string");
  }
  const clientId = rawClientId.trim();
  if (!clientId || clientId.length > MAX_CLIENT_ID_LENGTH) {
    throw new Error(
      `MCP_OAUTH_DEFAULT_CLIENTS clientId must be 1 to ${MAX_CLIENT_ID_LENGTH} characters`,
    );
  }

  let clientSecret: string | undefined;
  if (rawEntry.clientSecret !== undefined) {
    if (typeof rawEntry.clientSecret !== "string") {
      throw new Error("MCP_OAUTH_DEFAULT_CLIENTS clientSecret must be a string");
    }
    const trimmed = rawEntry.clientSecret.trim();
    if (!trimmed || trimmed.length > MAX_CLIENT_SECRET_LENGTH) {
      throw new Error(
        `MCP_OAUTH_DEFAULT_CLIENTS clientSecret must be 1 to ${MAX_CLIENT_SECRET_LENGTH} characters`,
      );
    }
    clientSecret = trimmed;
  }

  let scope: string | undefined;
  if (rawEntry.scope !== undefined) {
    if (typeof rawEntry.scope !== "string") {
      throw new Error("MCP_OAUTH_DEFAULT_CLIENTS scope must be a string");
    }
    const trimmed = rawEntry.scope.trim();
    if (trimmed.length > MAX_SCOPE_LENGTH) {
      throw new Error(`MCP_OAUTH_DEFAULT_CLIENTS scope must be at most ${MAX_SCOPE_LENGTH} chars`);
    }
    if (trimmed) scope = trimmed;
  }

  let authorizationParams: string | undefined;
  if (rawEntry.authorizationParams !== undefined) {
    if (typeof rawEntry.authorizationParams !== "string") {
      throw new Error("MCP_OAUTH_DEFAULT_CLIENTS authorizationParams must be a string");
    }
    const trimmed = rawEntry.authorizationParams.trim();
    if (trimmed.length > MAX_AUTHORIZATION_PARAMS_LENGTH) {
      throw new Error(
        `MCP_OAUTH_DEFAULT_CLIENTS authorizationParams must be at most ${MAX_AUTHORIZATION_PARAMS_LENGTH} chars`,
      );
    }
    if (trimmed) {
      try {
        parseMcpOAuthAuthorizationParams(trimmed);
      } catch {
        throw new Error(
          "MCP_OAUTH_DEFAULT_CLIENTS authorizationParams cannot override OAuth flow parameters",
        );
      }
      authorizationParams = trimmed;
    }
  }

  return {
    client_id: clientId,
    ...(clientSecret ? { client_secret: clientSecret } : {}),
    ...(scope ? { scope } : {}),
    ...(authorizationParams ? { authorization_params: authorizationParams } : {}),
  };
}

/**
 * Parses `MCP_OAUTH_DEFAULT_CLIENTS` from environment variables into an issuer-indexed map.
 * Never includes raw JSON or secret values in thrown errors.
 */
export function mcpOAuthDefaultClientsFromEnv(
  source: NodeJS.ProcessEnv = process.env,
): McpOAuthDefaultClients {
  const raw = source.MCP_OAUTH_DEFAULT_CLIENTS?.trim();
  if (!raw) return new Map();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("MCP_OAUTH_DEFAULT_CLIENTS must be a JSON object keyed by issuer URL");
  }
  if (!isPlainRecord(parsed)) {
    throw new Error("MCP_OAUTH_DEFAULT_CLIENTS must be a JSON object keyed by issuer URL");
  }
  const clients = new Map<string, McpOAuthDefaultClient>();
  for (const [rawIssuer, rawEntry] of Object.entries(parsed)) {
    const issuer = normalizeOAuthIssuer(rawIssuer);
    if (!issuer) {
      throw new Error("MCP_OAUTH_DEFAULT_CLIENTS contains an invalid issuer URL");
    }
    if (clients.has(issuer)) {
      throw new Error("MCP_OAUTH_DEFAULT_CLIENTS contains duplicate issuer URLs");
    }
    clients.set(issuer, parseEntry(rawEntry));
  }
  return clients;
}

/** Finds a deployment default client matching the discovered authorization server URL. */
export function lookupMcpOAuthDefaultClient(
  defaults: McpOAuthDefaultClients | undefined,
  authorizationServerUrl: string | undefined,
): McpOAuthDefaultClient | undefined {
  if (!defaults?.size || !authorizationServerUrl) return undefined;
  const issuer = normalizeOAuthIssuer(authorizationServerUrl);
  return issuer ? defaults.get(issuer) : undefined;
}

/**
 * Converts a deployment default client into SDK client information stamped with `issuer`
 * so the SDK does not re-persist deployment secrets into per-user server secret rows.
 */
export function defaultClientInformation(
  client: McpOAuthDefaultClient,
  issuer: string,
): OAuthClientInformation & { issuer: string } {
  return {
    client_id: client.client_id,
    ...(client.client_secret ? { client_secret: client.client_secret } : {}),
    issuer,
  };
}

/** Returns deduplicated client secrets from configured default clients for log/error redaction. */
export function mcpOAuthDefaultClientSecrets(
  defaults: McpOAuthDefaultClients | undefined,
): string[] {
  if (!defaults?.size) return [];
  const secrets = new Set<string>();
  for (const client of defaults.values()) {
    if (client.client_secret) secrets.add(client.client_secret);
  }
  return [...secrets];
}
