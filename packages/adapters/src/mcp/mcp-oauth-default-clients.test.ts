import { describe, expect, it } from "vitest";
import {
  defaultClientInformation,
  lookupMcpOAuthDefaultClient,
  mcpOAuthDefaultClientSecrets,
  mcpOAuthDefaultClientsFromEnv,
  normalizeOAuthIssuer,
} from "./mcp-oauth-default-clients.js";

describe("normalizeOAuthIssuer", () => {
  it("normalizes trailing slashes and rejects invalid issuer URLs", () => {
    expect(normalizeOAuthIssuer("https://auth.example.test")).toBe("https://auth.example.test");
    expect(normalizeOAuthIssuer("https://auth.example.test/")).toBe("https://auth.example.test");
    expect(normalizeOAuthIssuer("https://auth.example.test/tenant/")).toBe(
      "https://auth.example.test/tenant",
    );
    expect(normalizeOAuthIssuer("ftp://auth.example.test")).toBeUndefined();
    expect(normalizeOAuthIssuer("https://auth.example.test/?q=1")).toBeUndefined();
    expect(normalizeOAuthIssuer("https://user:pass@auth.example.test")).toBeUndefined();
    expect(normalizeOAuthIssuer("not-a-url")).toBeUndefined();
  });
});

describe("mcpOAuthDefaultClientsFromEnv", () => {
  it("returns an empty map when unset or blank", () => {
    expect(mcpOAuthDefaultClientsFromEnv({}).size).toBe(0);
    expect(mcpOAuthDefaultClientsFromEnv({ MCP_OAUTH_DEFAULT_CLIENTS: "   " }).size).toBe(0);
  });

  it("parses valid entries and looks them up across trailing-slash variations", () => {
    const clients = mcpOAuthDefaultClientsFromEnv({
      MCP_OAUTH_DEFAULT_CLIENTS: JSON.stringify({
        "https://auth.example.test/": {
          clientId: " default-id ",
          clientSecret: " default-secret ",
          scope: " openid email ",
          authorizationParams: " access_type=offline&prompt=consent ",
        },
      }),
    });

    const found = lookupMcpOAuthDefaultClient(clients, "https://auth.example.test");
    expect(found).toEqual({
      client_id: "default-id",
      client_secret: "default-secret",
      scope: "openid email",
      authorization_params: "access_type=offline&prompt=consent",
    });
    expect(defaultClientInformation(found!, "https://auth.example.test")).toEqual({
      client_id: "default-id",
      client_secret: "default-secret",
      issuer: "https://auth.example.test",
    });
    expect(mcpOAuthDefaultClientSecrets(clients)).toEqual(["default-secret"]);
  });

  it("rejects malformed values without leaking secrets in error messages", () => {
    const secret = "super-secret-value-never-leak";
    expect(() =>
      mcpOAuthDefaultClientsFromEnv({ MCP_OAUTH_DEFAULT_CLIENTS: `{bad:${secret}` }),
    ).toThrow("JSON object");
    try {
      mcpOAuthDefaultClientsFromEnv({
        MCP_OAUTH_DEFAULT_CLIENTS: JSON.stringify({
          "not-a-url": { clientId: "id", clientSecret: secret },
        }),
      });
      throw new Error("expected invalid issuer error");
    } catch (error) {
      expect((error as Error).message).toContain("invalid issuer URL");
      expect((error as Error).message).not.toContain(secret);
    }
    expect(() =>
      mcpOAuthDefaultClientsFromEnv({
        MCP_OAUTH_DEFAULT_CLIENTS: JSON.stringify({
          "https://auth.example.test": { clientId: "id-1" },
          "https://auth.example.test/": { clientId: "id-2" },
        }),
      }),
    ).toThrow("duplicate issuer URLs");
    expect(() =>
      mcpOAuthDefaultClientsFromEnv({
        MCP_OAUTH_DEFAULT_CLIENTS: JSON.stringify({
          "https://auth.example.test": { clientId: "" },
        }),
      }),
    ).toThrow("clientId");
    expect(() =>
      mcpOAuthDefaultClientsFromEnv({
        MCP_OAUTH_DEFAULT_CLIENTS: JSON.stringify({
          "https://auth.example.test": {
            clientId: "id-1",
            authorizationParams: "redirect_uri=https://evil.example.test",
          },
        }),
      }),
    ).toThrow("cannot override OAuth flow parameters");
  });
});
