import { describe, expect, it } from "vitest";
import { resolveStudioIntegration } from "./studio-integration";

describe("Studio integration configuration", () => {
  it("does not require or contact an external service by default", () => {
    expect(resolveStudioIntegration({})).toEqual({ studioUrl: "", registryUrl: "" });
  });

  it("supports separate self-hosted Studio and registry endpoints", () => {
    expect(
      resolveStudioIntegration({
        VITE_STUDIO_URL: "https://studio.example.test/editor/",
        VITE_PLUGIN_REGISTRY_URL: "https://registry.example.test/api/"
      })
    ).toEqual({
      studioUrl: "https://studio.example.test/editor",
      registryUrl: "https://registry.example.test/api"
    });
  });

  it("uses Studio as the registry unless a separate endpoint is configured", () => {
    expect(resolveStudioIntegration({ VITE_STUDIO_URL: "http://localhost:8080/studio" })).toEqual({
      studioUrl: "http://localhost:8080/studio",
      registryUrl: "http://localhost:8080/studio"
    });
  });

  it.each([
    "javascript:alert(1)",
    "not a URL",
    "https://user:secret@example.test",
    "https://example.test/?key=value"
  ])("ignores invalid integration URLs (%s)", (url) => {
    expect(
      resolveStudioIntegration({ VITE_STUDIO_URL: url, VITE_PLUGIN_REGISTRY_URL: url })
    ).toEqual({ studioUrl: "", registryUrl: "" });
  });
});
