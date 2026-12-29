import { describe, expect, it } from "vitest";
import { parseCliArgs } from "./args.js";

describe("parseCliArgs", () => {
  it("defaults to start", () => {
    expect(parseCliArgs(["node", "cli"])).toEqual({ kind: "start", options: {} });
  });

  it("parses start flags including hub and hybrid options", () => {
    expect(
      parseCliArgs([
        "node",
        "cli",
        "start",
        "--host",
        "127.0.0.1",
        "--port",
        "9000",
        "--data",
        "./data/app.db",
        "--no-hub",
        "--no-local-node",
        "--hub-url",
        "https://hub.example.com",
        "--hub-token",
        "omni_enroll_abc"
      ])
    ).toEqual({
      kind: "start",
      options: {
        host: "127.0.0.1",
        port: "9000",
        data: "./data/app.db",
        hub: false,
        localNode: false,
        hubUrl: "https://hub.example.com",
        hubToken: "omni_enroll_abc"
      }
    });
  });

  it("parses hub subcommand", () => {
    expect(
      parseCliArgs([
        "node",
        "cli",
        "hub",
        "--no-local-node",
        "--host",
        "0.0.0.0",
        "--port",
        "8790",
        "--data",
        "./data/hub.db"
      ])
    ).toEqual({
      kind: "hub",
      options: {
        hub: true,
        localNode: false,
        host: "0.0.0.0",
        port: "8790",
        data: "./data/hub.db"
      }
    });
  });

  it("parses agent subcommand", () => {
    expect(
      parseCliArgs([
        "node",
        "cli",
        "agent",
        "--hub",
        "https://hub.example.com",
        "--token",
        "omni_enroll_xyz",
        "--name",
        "gpu-01",
        "--node-id",
        "gpu-node-1",
        "--tags",
        "gpu, linux, gpu",
        "--data",
        "./data/agent.db"
      ])
    ).toEqual({
      kind: "agent",
      options: {
        hubUrl: "https://hub.example.com",
        token: "omni_enroll_xyz",
        name: "gpu-01",
        nodeId: "gpu-node-1",
        tags: ["gpu", "linux"],
        data: "./data/agent.db"
      }
    });
  });

  it("requires --hub for agent subcommand", () => {
    const result = parseCliArgs(["node", "cli", "agent", "--token", "omni_enroll_xyz"]);
    expect(result.kind).toBe("error");
  });

  it("parses user create", () => {
    expect(
      parseCliArgs(["node", "cli", "user", "create", "--username", "admin", "--password", "12345678"])
    ).toEqual({ kind: "user-create", username: "admin", password: "12345678" });
  });

  it("rejects short passwords", () => {
    const result = parseCliArgs([
      "node",
      "cli",
      "user",
      "create",
      "--username",
      "admin",
      "--password",
      "short"
    ]);
    expect(result.kind).toBe("error");
  });
});
