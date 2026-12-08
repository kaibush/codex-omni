import { describe, expect, it } from "vitest";
import { sanitizeCodexConfigToml } from "./codex-config.js";

describe("sanitizeCodexConfigToml", () => {
  it("strips unsupported API body fields and removed Codex config keys while preserving valid config", () => {
    const input = [
      'sandbox_mode = "workspace-write"',
      'model_provider = "custom"',
      'model = "grok-4.6"',
      "stream = true",
      "include = [",
      '  "reasoning.encrypted_content"',
      "]",
      'api_protocol = "responses"',
      "store = false",
      "disable_response_storage = true",
      'model_reasoning_effort = "high"',
      'model_reasoning_summary = "auto"',
      "model_supports_reasoning_summaries = true",
      "",
      "[features]",
      "multi_agent = true",
      "concurrent_reasoning_summaries = true",
      "",
      "[model_providers.custom]",
      'name = "Custom"',
      'base_url = "https://example.invalid/v1"',
      'wire_api = "chat"',
      ""
    ].join("\n");

    const result = sanitizeCodexConfigToml(input);
    expect(result.changed).toBe(true);
    expect(result.removedKeys).toEqual([
      "stream",
      "include",
      "api_protocol",
      "store",
      "disable_response_storage",
      "model_supports_reasoning_summaries",
      "features.multi_agent",
      "model_providers.custom.wire_api=chat"
    ]);
    expect(result.content).toContain('model = "grok-4.6"');
    expect(result.content).toContain('model_reasoning_effort = "high"');
    expect(result.content).toContain('model_reasoning_summary = "auto"');
    expect(result.content).toContain("concurrent_reasoning_summaries = true");
    expect(result.content).toContain('wire_api = "responses"');
    expect(result.content).not.toContain("disable_response_storage");
    expect(result.content).not.toContain("model_supports_reasoning_summaries");
    expect(result.content).not.toContain("api_protocol");
    expect(result.content).not.toContain("multi_agent");
    expect(result.content).not.toContain("reasoning.encrypted_content");
  });

  it("drops an empty [features] header when all its entries were removed", () => {
    const input = [
      'model = "gpt-5"',
      "",
      "[features]",
      "multi_agent = true",
      "collaboration_modes = true",
      "",
      "[model_providers.custom]",
      'base_url = "https://example.invalid/v1"',
      ""
    ].join("\n");

    const result = sanitizeCodexConfigToml(input);
    expect(result.changed).toBe(true);
    expect(result.content).not.toContain("[features]");
    expect(result.content).toContain("[model_providers.custom]");
  });

  it("leaves already valid config untouched", () => {
    const input = [
      'model = "gpt-5"',
      'model_provider = "custom"',
      "",
      "[model_providers.custom]",
      'name = "Custom"',
      'base_url = "https://example.invalid/v1"',
      'wire_api = "responses"',
      "stream_idle_timeout_ms = 600000",
      ""
    ].join("\n");
    const result = sanitizeCodexConfigToml(input);
    expect(result.changed).toBe(false);
    expect(result.removedKeys).toEqual([]);
    expect(result.content).toBe(input);
  });
});
