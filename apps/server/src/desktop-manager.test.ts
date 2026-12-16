import net from "node:net";
import { EventEmitter } from "node:events";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bridgeVncWebSocket, type VncWebSocket } from "./desktop-bridge.js";
import {
  DesktopManager,
  parseDesktopResolution,
  parseDisplayNumber,
  probeRfbGreeting
} from "./desktop-manager.js";

describe("desktop-manager helpers", () => {
  it("parses and clamps resolution strings to even dimensions", () => {
    expect(parseDesktopResolution("1920x1080")).toEqual({
      width: 1920,
      height: 1080,
      resolution: "1920x1080"
    });
    expect(parseDesktopResolution("900 × 1440")).toEqual({
      width: 900,
      height: 1440,
      resolution: "900x1440"
    });
    expect(parseDesktopResolution("320x200")).toEqual({
      width: 640,
      height: 480,
      resolution: "640x480"
    });
    expect(parseDesktopResolution("1001x701")).toEqual({
      width: 1000,
      height: 700,
      resolution: "1000x700"
    });
    expect(parseDesktopResolution("invalid")).toEqual({
      width: 1440,
      height: 900,
      resolution: "1440x900"
    });
  });

  it("validates local X display strings", () => {
    expect(parseDisplayNumber(":0")).toBe(0);
    expect(parseDisplayNumber(":197")).toBe(197);
    expect(parseDisplayNumber(" :199 ")).toBe(199);
    expect(parseDisplayNumber(":01")).toBeNull();
    expect(parseDisplayNumber("localhost:10")).toBeNull();
    expect(parseDisplayNumber(":70000")).toBeNull();
  });

  it("reports unsupported on non-linux platforms and missing binaries cleanly", async () => {
    const nonLinux = new DesktopManager({
      dataDir: os.tmpdir(),
      platform: "darwin",
      detectBinaries: async () => ({
        xvfb: null,
        openbox: null,
        x11vnc: null,
        xdpyinfo: null,
        browser: null,
        terminal: null
      })
    });
    const status = await nonLinux.getStatus();
    expect(status.supported).toBe(false);
    expect(status.available).toBe(false);
    await expect(nonLinux.start()).rejects.toThrow("仅支持 Linux 宿主机");

    const missingDeps = new DesktopManager({
      dataDir: os.tmpdir(),
      platform: "linux",
      detectBinaries: async () => ({
        xvfb: "/usr/bin/Xvfb",
        openbox: null,
        x11vnc: null,
        xdpyinfo: null,
        browser: null,
        terminal: null
      })
    });
    const depStatus = await missingDeps.getStatus();
    expect(depStatus.supported).toBe(true);
    expect(depStatus.available).toBe(false);
    expect(depStatus.missingBinaries).toEqual(["openbox", "x11vnc"]);
    await expect(missingDeps.start()).rejects.toThrow("openbox、x11vnc");
  });
});

describe("bridgeVncWebSocket & RFB probe", () => {
  it("probes RFB greeting and bridges binary frames bidirectionally", async () => {
    const receivedOnTcp: Buffer[] = [];
    const server = net.createServer((socket) => {
      socket.write(Buffer.from("RFB 003.008\n", "ascii"));
      socket.on("data", (chunk) => {
        receivedOnTcp.push(chunk);
        socket.write(Buffer.from("ACK:" + chunk.toString("utf8"), "utf8"));
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as net.AddressInfo;

    try {
      await expect(probeRfbGreeting(address.port)).resolves.toBeUndefined();

      class MockWs extends EventEmitter implements VncWebSocket {
        readyState = 1;
        OPEN = 1;
        sent: Buffer[] = [];
        closed = false;
        send(data: Buffer) {
          this.sent.push(data);
        }
        close() {
          this.closed = true;
          this.readyState = 3;
          this.emit("close");
        }
      }

      const ws = new MockWs();
      let closedCallback = false;
      const dispose = bridgeVncWebSocket(ws, address.port, {
        onClose: () => {
          closedCallback = true;
        }
      });

      await new Promise((resolve) => setTimeout(resolve, 60));
      ws.emit("message", Buffer.from("HELLO", "utf8"));
      await new Promise((resolve) => setTimeout(resolve, 60));

      expect(Buffer.concat(receivedOnTcp).toString("utf8")).toBe("HELLO");
      expect(Buffer.concat(ws.sent).toString("utf8")).toContain("RFB 003.008\n");
      expect(Buffer.concat(ws.sent).toString("utf8")).toContain("ACK:HELLO");

      dispose();
      expect(ws.closed).toBe(true);
      expect(closedCallback).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("tracks viewer count safely", () => {
    const manager = new DesktopManager({ dataDir: path.join(os.tmpdir(), "desktop-test") });
    const releaseA = manager.registerViewer();
    const releaseB = manager.registerViewer();
    releaseA();
    releaseA();
    releaseB();
    expect(manager.activeDisplay()).toBeNull();
  });
});
