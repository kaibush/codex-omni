import { describe, expect, it } from "vitest";
import { parse } from "smol-toml";
import type { BridgeRequest } from "@codex-omni/protocol";
import { codexLaunchOptions, parseCodexProviderConfig } from "./configuration.js";

const request: BridgeRequest = {
  protocolVersion: 1,
  requestId: "run-a",
  projectId: "project",
  sessionId: "session",
  cwd: "/tmp/project",
  runtimeHome: "/tmp/client-codex",
  runtimeKey: "session",
  message: "Continue",
  sandbox: "read-only",
  approvalPolicy: "never",
  networkAccessEnabled: false
};

describe("Codex process-scoped provider configuration", () => {
  it("keeps the client HOME fixed and supplies each run's route and credentials without secret argv", () => {
    const first = codexLaunchOptions({
      ...request,
      apiKey: "key-a",
      baseUrl: "https://a.invalid/v1",
      messageEnvVars: { CODEX_HOME: "/wrong-home", HOME: "/wrong-user" },
      configToml: `model_provider = "custom"\nsqlite_home = "/wrong-db"\n[model_providers.custom]\nname = "Custom"\nbase_url = "https://old.invalid/v1"\nrequires_openai_auth = true\nhttp_headers = { "X-Secret" = "header-secret" }`
    });
    const second = codexLaunchOptions({
      ...request,
      requestId: "run-b",
      apiKey: "key-b",
      baseUrl: "https://b.invalid/v1"
    });
    expect(first.env?.CODEX_HOME).toBe(request.runtimeHome);
    expect(second.env?.CODEX_HOME).toBe(request.runtimeHome);
    expect(first.env?.HOME).not.toBe("/wrong-user");
    const firstConfig = parse(first.configOverrides!.join("\n")) as any;
    const secondConfig = parse(second.configOverrides!.join("\n")) as any;
    expect(secondConfig.model_providers.openai).toBeUndefined();
    expect(secondConfig.model_providers[secondConfig.model_provider].base_url).toBe("https://b.invalid/v1");
    expect(secondConfig.model_provider).toBe(firstConfig.model_provider);
    const otherSession = codexLaunchOptions({ ...request, sessionId: "other-session" });
    expect(parse(otherSession.configOverrides!.join("\n")).model_provider).not.toBe(
      firstConfig.model_provider
    );
    const route = firstConfig.model_providers[firstConfig.model_provider];
    expect(route).toMatchObject({ base_url: "https://a.invalid/v1", requires_openai_auth: false });
    expect(first.env?.[route.env_key]).toBe("key-a");
    expect(first.env?.[route.env_http_headers["X-Secret"]]).toBe("header-secret");
    expect(firstConfig.sqlite_home).toBeUndefined();
    expect(first.configOverrides!.join("\n")).not.toMatch(/key-a|header-secret/);
    expect(second.env?.CODEX_OMNI_PROVIDER_API_KEY).toBe("key-b");
    expect(first.env?.CODEX_OMNI_PROVIDER_API_KEY).toBe("key-a");
  });

  it("reads managed API keys and bearer headers without writing auth.json", () => {
    const managed = codexLaunchOptions({
      ...request,
      authJson: '{"OPENAI_API_KEY":"managed-key"}',
      configToml:
        'model_provider = "custom"\n[model_providers.custom]\nbase_url = "https://managed.invalid/v1"'
    });
    expect(managed.env?.CODEX_OMNI_PROVIDER_API_KEY).toBe("managed-key");
    const bearer = codexLaunchOptions({
      ...request,
      configToml:
        'model_provider = "proxy"\n[model_providers.proxy]\nexperimental_bearer_token = "bearer-secret"'
    });
    expect(Object.values(bearer.env!)).toContain("bearer-secret");
    expect(bearer.configOverrides!.join("\n")).not.toContain("bearer-secret");
    expect(() => parseCodexProviderConfig("api_key = = secret")).toThrow("config.toml 格式无效");
    expect(() => parseCodexProviderConfig("", '{"tokens":{"access_token":"login"}}')).toThrow(
      "客户端原生配置"
    );
  });

  it("uses native login only when the client-native provider was selected", () => {
    expect(codexLaunchOptions({ ...request, homeMode: "native" }).configOverrides).toBeUndefined();
    expect(
      codexLaunchOptions({ ...request, homeMode: "native", reasoningEffort: "high" })
        .configOverrides
    ).toEqual(['model_reasoning_effort="high"']);
    expect(() =>
      codexLaunchOptions({
        ...request,
        configToml:
          'model_provider = "custom"\n[model_providers.custom]\nrequires_openai_auth = true'
      })
    ).toThrow("缺少 API Key");
  });

  it("drops unsupported/removed Codex config keys and applies explicit reasoningEffort override", () => {
    const launched = codexLaunchOptions({
      ...request,
      apiKey: "key-clean",
      reasoningEffort: "xhigh",
      configToml: [
        'model = "grok-4.6"',
        'model_provider = "custom"',
        "stream = true",
        'include = ["reasoning.encrypted_content"]',
        'api_protocol = "responses"',
        "store = false",
        "disable_response_storage = true",
        "model_supports_reasoning_summaries = true",
        'model_reasoning_effort = "low"',
        'model_reasoning_summary = "auto"',
        "[features]",
        "multi_agent = true",
        "concurrent_reasoning_summaries = true",
        "[model_providers.custom]",
        'base_url = "https://clean.invalid/v1"',
        'wire_api = "chat"'
      ].join("\n")
    });
    const parsed = parse(launched.configOverrides!.join("\n")) as any;
    expect(parsed.model_reasoning_effort).toBe("xhigh");
    expect(parsed.model_reasoning_summary).toBe("auto");
    expect(parsed.disable_response_storage).toBeUndefined();
    expect(parsed.model_supports_reasoning_summaries).toBeUndefined();
    expect(parsed.stream).toBeUndefined();
    expect(parsed.include).toBeUndefined();
    expect(parsed.api_protocol).toBeUndefined();
    expect(parsed.store).toBeUndefined();
    expect(parsed.features).toEqual({ concurrent_reasoning_summaries: true });
    expect(parsed.model_providers[parsed.model_provider].wire_api).toBe("responses");
  });

  it("injects process-local skills.config overrides when skills are disabled", () => {
    const launched = codexLaunchOptions({
      ...request,
      skills: {
        mode: "filtered",
        disabledPaths: ["/tmp/skills/hidden/SKILL.md"]
      }
    });
    const parsed = parse(launched.configOverrides!.join("\n")) as any;
    expect(parsed.skills?.config).toEqual([
      { path: "/tmp/skills/hidden/SKILL.md", enabled: false }
    ]);
  });
});
