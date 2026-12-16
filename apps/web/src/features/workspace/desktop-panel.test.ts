import { describe, expect, it } from "vitest";
import {
  charToX11Keysym,
  DESKTOP_KEYSYM,
  DESKTOP_VIRTUAL_KEYS,
  isResolutionAspectMismatch,
  measureFitResolution,
  normalizeBrowserUrl,
  rfbViewportOptions,
  sendKeySequence,
  sendModifiedKey,
  sendTextKeystrokes
} from "./desktop-panel";

describe("desktop-panel helpers", () => {
  it("normalizes browser urls cleanly", () => {
    expect(normalizeBrowserUrl("")).toBe("about:blank");
    expect(normalizeBrowserUrl("localhost:5173")).toBe("http://localhost:5173");
    expect(normalizeBrowserUrl("127.0.0.1:8790/test")).toBe("http://127.0.0.1:8790/test");
    expect(normalizeBrowserUrl("example.com")).toBe("https://example.com");
    expect(normalizeBrowserUrl("https://openai.com")).toBe("https://openai.com");
  });

  it("maps touch modes to RFB viewport flags", () => {
    expect(rfbViewportOptions("tap")).toEqual({
      scaleViewport: true,
      clipViewport: false,
      dragViewport: false
    });
    expect(rfbViewportOptions("pan")).toEqual({
      scaleViewport: false,
      clipViewport: true,
      dragViewport: true
    });
  });

  it("sends modifier combos in press-down / release-reverse order", () => {
    const events: Array<{ keysym: number; code: string | null; down: boolean | undefined }> = [];
    const sender = {
      sendKey(keysym: number, code: string | null, down?: boolean) {
        events.push({ keysym, code, down });
      }
    };
    const ctrlV = DESKTOP_VIRTUAL_KEYS.find((item) => item.id === "ctrl-v")!;
    sendKeySequence(sender, ctrlV.sequence);
    expect(events).toEqual([
      { keysym: 0xffe3, code: "ControlLeft", down: true },
      { keysym: 0x0076, code: "KeyV", down: true },
      { keysym: 0x0076, code: "KeyV", down: false },
      { keysym: 0xffe3, code: "ControlLeft", down: false }
    ]);
  });

  it("maps ASCII and Unicode characters to X11 keysyms", () => {
    expect(charToX11Keysym("A")).toBe(0x41);
    expect(charToX11Keysym("\n")).toBe(0xff0d);
    expect(charToX11Keysym("中")).toBe(0x01000000 + "中".codePointAt(0)!);

    const sent: number[] = [];
    const count = sendTextKeystrokes(
      {
        sendKey(keysym, _code, down) {
          if (down) sent.push(keysym);
        }
      },
      "hi",
      true
    );
    expect(count).toBe(2);
    expect(sent).toEqual([0x68, 0x69, 0xff0d]);
  });

  it("computes even viewport-matched resolutions and detects aspect mismatch", () => {
    const wide = measureFitResolution(1681, 861, false);
    expect(wide).toBe("1680x860");
    const mobile = measureFitResolution(390, 740, true);
    const [mw, mh] = mobile.split("x").map(Number);
    expect(mw! % 2).toBe(0);
    expect(mh! % 2).toBe(0);
    expect(mh!).toBeGreaterThan(mw!);

    expect(isResolutionAspectMismatch(1440, 900, 1920, 860)).toBe(true);
    expect(isResolutionAspectMismatch(1680, 860, 1680, 860)).toBe(false);
  });

  it("sends modified character chords using X11 modifier keysyms", () => {
    const events: Array<{ keysym: number; code: string | null; down: boolean | undefined }> = [];
    const ok = sendModifiedKey(
      {
        sendKey(keysym, code, down) {
          events.push({ keysym, code, down });
        }
      },
      "A",
      { ctrl: true }
    );
    expect(ok).toBe(true);
    expect(events).toEqual([
      { keysym: DESKTOP_KEYSYM.XK_Control_L, code: "ControlLeft", down: true },
      { keysym: 0x0061, code: "KeyA", down: true },
      { keysym: 0x0061, code: "KeyA", down: false },
      { keysym: DESKTOP_KEYSYM.XK_Control_L, code: "ControlLeft", down: false }
    ]);
  });
});
