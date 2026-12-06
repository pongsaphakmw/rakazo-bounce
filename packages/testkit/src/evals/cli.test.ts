import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

it("lists eval cases without importing a generated database client or runtime adapters", () => {
  const guard = `
    import { registerHooks } from 'node:module';
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === '@rakazo/db' || specifier === '@rakazo/adapters') {
          throw new Error('Runtime imported before database generation');
        }
        return nextResolve(specifier, context);
      }
    });
  `;
  const output = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--import",
      `data:text/javascript,${encodeURIComponent(guard)}`,
      path.resolve(import.meta.dirname, "../cli/evals.ts"),
      "--list",
    ],
    { encoding: "utf8", timeout: 20_000 },
  );
  expect(output).toContain("workspace-memory-isolation:");
  expect(output.trim().split("\n")).toHaveLength(19);
});

it("plans one trial per case and strategy by default and records why it did not run", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "eval-offline-"));
  const output = path.join(dir, "report.json");
  try {
    expect(() =>
      execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          path.resolve(import.meta.dirname, "../cli/evals.ts"),
          "--strategy",
          "current",
          "--strategy",
          "retrieval",
          "--suite",
          "history",
          "--case",
          "history-100-exact",
          "--output",
          output,
        ],
        { encoding: "utf8", stdio: "pipe", timeout: 20000 },
      ),
    ).toThrow();
    const report = JSON.parse(readFileSync(output, "utf8"));
    expect(report.trials[0].status).toBe("not-run");
    expect(report.trials[0].reason).toContain("--live");
    expect(report.trials[0].costUsd).toBeNull();
    expect(report.controls.trials).toBe(1);
    expect(report.trials).toHaveLength(2);
    expect(report.summary.map((row: { strategy: string }) => row.strategy)).toEqual([
      "current",
      "retrieval",
    ]);
    expect(report.spendCapUsd).toBe(5);
    expect(report.caseFixtureVersions).toEqual({ "history-100-exact": "history-v2-seed-73" });
    expect(report.limitations.join(" ")).toContain("graded by a calibrated LLM judge");

    expect(() =>
      execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          path.resolve(import.meta.dirname, "../cli/evals.ts"),
          "--suite",
          "bot-files",
          "--case",
          "send-folder-on-shared-computer",
          "--trials",
          "2",
          "--output",
          output,
        ],
        { encoding: "utf8", stdio: "pipe", timeout: 20000 },
      ),
    ).toThrow();
    const unjudged = JSON.parse(readFileSync(output, "utf8"));
    expect(unjudged.trials).toHaveLength(2);
    expect(unjudged.limitations.join(" ")).toContain("no LLM judge");
    expect(unjudged.limitations.join(" ")).not.toContain("calibrated");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("plans three trials of each completion case, with the judge's rubric on the report", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "eval-completion-"));
  const output = path.join(dir, "report.json");
  try {
    expect(() =>
      execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          path.resolve(import.meta.dirname, "../cli/evals.ts"),
          "--suite",
          "completion",
          "--trials",
          "3",
          "--output",
          output,
        ],
        { encoding: "utf8", stdio: "pipe", timeout: 20_000 },
      ),
    ).toThrow();
    const report = JSON.parse(readFileSync(output, "utf8"));
    expect(report.suite).toBe("completion");
    expect(report.summary.length).toBeGreaterThan(0);
    expect(
      report.summary.every((row: { planned: number; notRun: number }) => row.planned === 3),
    ).toBe(true);
    expect(report.trials.every((trial: { status: string }) => trial.status === "not-run")).toBe(
      true,
    );
    expect(report.limitations.join(" ")).toContain("graded by a calibrated LLM judge");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("fingerprints a tracked report diff larger than the child-process default buffer", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "eval-large-diff-"));
  const output = path.join(dir, "report.json");
  const git = (args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });
  try {
    git(["init", "--quiet"]);
    writeFileSync(path.join(dir, "notes.md"), "before\n");
    git(["add", "notes.md"]);
    git([
      "-c",
      "user.name=Synthetic Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--quiet",
      "-m",
      "Synthetic baseline",
    ]);
    writeFileSync(path.join(dir, "notes.md"), `${"synthetic line ".repeat(100)}\n`.repeat(1200));
    const fingerprint = (cwd: string) => {
      expect(() =>
        execFileSync(
          process.execPath,
          [
            "--import",
            import.meta.resolve("tsx"),
            path.resolve(import.meta.dirname, "../cli/evals.ts"),
            "--suite",
            "history",
            "--case",
            "history-100-exact",
            "--trials",
            "1",
            "--output",
            output,
          ],
          { cwd, stdio: "pipe", timeout: 20_000 },
        ),
      ).toThrow();
      return JSON.parse(readFileSync(output, "utf8")).workingDiffHash;
    };
    const packageDir = path.join(dir, "packages/testkit");
    mkdirSync(packageDir, { recursive: true });
    const rootHash = fingerprint(dir);
    expect(rootHash).toMatch(/^[a-f0-9]{64}$/);
    expect(fingerprint(packageDir)).toBe(rootHash);
    const source = path.join(packageDir, "src/new source.ts");
    mkdirSync(path.dirname(source), { recursive: true });
    writeFileSync(source, "export const synthetic = 1;\n");
    const first = fingerprint(dir);
    expect(first).not.toBe(rootHash);
    writeFileSync(source, "export const synthetic = 2;\n");
    expect(fingerprint(packageDir)).not.toBe(first);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("requires explicit judge configuration before scheduling semantic live cases", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "eval-judge-missing-"));
  try {
    const output = path.join(dir, "report.json");
    const connection = path.join(dir, "connection.json");
    const pricing = path.join(dir, "pricing.json");
    writeFileSync(
      connection,
      JSON.stringify({
        provider: "openai-compatible",
        modelId: "fixture",
        apiKey: "fake-key",
        baseUrl: "http://127.0.0.1:1/v1",
      }),
    );
    writeFileSync(
      pricing,
      JSON.stringify({
        source: "synthetic",
        version: "1",
        input: 1,
        output: 1,
        cacheRead: 1,
        cacheWrite: 1,
      }),
    );
    expect(() =>
      execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          path.resolve(import.meta.dirname, "../cli/evals.ts"),
          "--live",
          "--suite",
          "silence",
          "--case",
          "silence-failed-check",
          "--trials",
          "1",
          "--connection",
          connection,
          "--pricing",
          pricing,
          "--output",
          output,
        ],
        { encoding: "utf8", stdio: "pipe", timeout: 20_000 },
      ),
    ).toThrow();
    const report = JSON.parse(readFileSync(output, "utf8"));
    expect(report.trials[0].status).toBe("not-run");
    expect(report.trials[0].reason).toContain("--judge-connection");
    expect(report.workflowTotals.modelCalls).toBe(0);
    expect(report.judge).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Missing and malformed files share one read-and-parse path per file.
it.each([
  { file: "pricing", kind: "missing" },
  { file: "connection", kind: "malformed" },
])("records a safe failure when judge $file is $kind", ({ file, kind }) => {
  const dir = mkdtempSync(path.join(tmpdir(), "eval-judge-config-"));
  try {
    const output = path.join(dir, "report.json");
    const connection = path.join(dir, "connection.json");
    const pricing = path.join(dir, "pricing.json");
    const privateFile = path.join(dir, "private-config.json");
    writeFileSync(
      connection,
      JSON.stringify({
        provider: "openai-compatible",
        modelId: "fixture",
        apiKey: "synthetic-secret",
        baseUrl: "http://127.0.0.1:1/v1",
      }),
    );
    writeFileSync(
      pricing,
      JSON.stringify({
        source: "synthetic",
        version: "1",
        input: 1,
        output: 1,
        cacheRead: 1,
        cacheWrite: 1,
      }),
    );
    if (kind === "malformed") writeFileSync(privateFile, '{ "synthetic-private-canary": ');
    let diagnostic = "";
    try {
      execFileSync(
        process.execPath,
        [
          "--import",
          "tsx",
          path.resolve(import.meta.dirname, "../cli/evals.ts"),
          "--live",
          "--suite",
          "silence",
          "--case",
          "silence-failed-check",
          "--trials",
          "1",
          "--connection",
          connection,
          "--pricing",
          pricing,
          "--judge-connection",
          file === "connection" ? privateFile : connection,
          "--judge-pricing",
          file === "pricing" ? privateFile : pricing,
          "--output",
          output,
        ],
        { encoding: "utf8", stdio: "pipe", timeout: 20_000 },
      );
    } catch (error) {
      diagnostic = (error as { stderr: string }).stderr;
    }
    expect(diagnostic).toContain(
      file === "pricing" ? "valid judge pricing" : "valid judge model connection",
    );
    expect(diagnostic).not.toContain(dir);
    expect(diagnostic).not.toContain("synthetic-private-canary");
    const report = JSON.parse(readFileSync(output, "utf8"));
    expect(report.trials[0].status).toBe("not-run");
    expect(report.trials[0].reason).toContain(
      file === "pricing" ? "valid judge pricing" : "valid judge model connection",
    );
    expect(report.model).toBe("fixture");
    expect(report.workflowTotals.modelCalls).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("a decision model as the judge", () => {
  const evalsCli = path.resolve(import.meta.dirname, "../cli/evals.ts");
  const zeroPrice = {
    source: "synthetic",
    version: "1",
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
  };

  function plan(live: boolean, judgeConnection: object) {
    const dir = mkdtempSync(path.join(tmpdir(), "eval-decision-judge-"));
    try {
      const file = (name: string, content: object) => {
        const target = path.join(dir, name);
        writeFileSync(target, JSON.stringify(content));
        return target;
      };
      const connection = file("connection.json", {
        provider: "openai-compatible",
        modelId: "fixture",
        apiKey: "fake-key",
        baseUrl: "http://127.0.0.1:1/v1",
      });
      const pricing = file("pricing.json", { ...zeroPrice, input: 1, output: 1 });
      const output = path.join(dir, "report.json");
      expect(() =>
        execFileSync(
          process.execPath,
          [
            "--import",
            "tsx",
            evalsCli,
            ...(live ? ["--live"] : []),
            "--suite",
            "silence",
            "--case",
            "silence-failed-check",
            "--trials",
            "1",
            "--connection",
            connection,
            "--pricing",
            pricing,
            "--judge-connection",
            file("judge-connection.json", judgeConnection),
            "--judge-pricing",
            file("judge-pricing.json", zeroPrice),
            "--judge-protocol",
            "decisions",
            "--output",
            output,
          ],
          { encoding: "utf8", stdio: "pipe", timeout: 20_000 },
        ),
      ).toThrow();
      return JSON.parse(readFileSync(output, "utf8"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("accepts the connection without --live and plans every trial not-run", () => {
    const report = plan(false, {
      provider: "openrouter",
      modelId: "decider",
      apiKey: "fake-key",
    });
    expect(report.trials[0].status).toBe("not-run");
    expect(report.trials[0].reason).toContain("--live");
    expect(report.judge).toBeNull();
  });

  it("records a free decision judge, then stops before any call when its host cannot serve the connection", () => {
    // Zero data retention is only enforceable on some hosts, so the provider refuses to be built.
    const report = plan(true, {
      provider: "typesafe",
      modelId: "decider",
      apiKey: "synthetic-key",
      zeroDataRetention: true,
    });
    expect(report.judge).toMatchObject({
      provider: "typesafe",
      model: "decider",
      protocol: "decisions",
      pricing: { input: 0, output: 0 },
    });
    expect(report.trials[0].status).toBe("not-run");
    expect(report.trials[0].reason).toContain("cannot call a decision model");
    expect(report.workflowTotals.modelCalls).toBe(0);
  });
});
