import { afterEach, describe, expect, it } from "vitest";
import { LOCAL_NODE_ID, setActiveNodeId } from "./node-scope";
import {
  defaultWorkspaceView,
  desktopPath,
  hubPath,
  nodeHomePath,
  settingsPath,
  workspacePath
} from "./routes";

afterEach(() => {
  setActiveNodeId(LOCAL_NODE_ID);
});

describe("workspacePath", () => {
  it("builds project and session URLs for local node", () => {
    expect(workspacePath()).toBe("/");
    expect(workspacePath(null, "session")).toBe("/");
    expect(workspacePath("proj")).toBe("/projects/proj");
    expect(workspacePath("proj", "")).toBe("/projects/proj");
    expect(workspacePath("proj", "sess")).toBe("/projects/proj/sessions/sess");
  });

  it("prefixes project, session, desktop and node-scoped settings URLs for remote nodes", () => {
    expect(hubPath()).toBe("/hub");
    expect(nodeHomePath("local")).toBe("/");
    expect(nodeHomePath("gpu-1")).toBe("/nodes/gpu-1");
    expect(workspacePath(undefined, undefined, "gpu-1")).toBe("/nodes/gpu-1");
    expect(workspacePath("proj", undefined, "gpu-1")).toBe("/nodes/gpu-1/projects/proj");
    expect(workspacePath("proj", "sess", "gpu-1")).toBe(
      "/nodes/gpu-1/projects/proj/sessions/sess"
    );
    expect(desktopPath("gpu-1")).toBe("/nodes/gpu-1/desktop");

    setActiveNodeId("gpu-1");
    expect(workspacePath("proj", "sess")).toBe("/nodes/gpu-1/projects/proj/sessions/sess");
    expect(settingsPath("providers")).toBe("/nodes/gpu-1/settings/providers");
    expect(settingsPath("nodes")).toBe("/settings/nodes");
    expect(settingsPath("appearance")).toBe("/nodes/gpu-1/settings/appearance");
    expect(settingsPath("plugins")).toBe("/nodes/gpu-1/settings/plugins");
    expect(settingsPath("account")).toBe("/settings/account");
  });

  it("encodes reserved characters", () => {
    expect(workspacePath("a/b", "c d")).toBe("/projects/a%2Fb/sessions/c%20d");
  });
});

describe("settingsPath", () => {
  it("builds global and project settings routes", () => {
    expect(settingsPath()).toBe("/settings/system-info");
    expect(settingsPath("runtime")).toBe("/settings/runtime");
    expect(settingsPath("templates")).toBe("/settings/templates");
  });
});

describe("defaultWorkspaceView", () => {
  it("opens chat for a project and a session", () => {
    expect(defaultWorkspaceView()).toBe("chat");
    expect(defaultWorkspaceView("")).toBe("chat");
    expect(defaultWorkspaceView("sess")).toBe("chat");
  });
});
