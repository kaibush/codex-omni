/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { AMBIENT_SCENE_CATALOG } from "./ambient-scenes-catalog";
import {
  createMechanicalRuntime,
  isMechanicalSceneKind,
  type MechanicalSceneKind
} from "./ambient-scenes-mechanical";
import { sanitizeAmbientScene } from "./layout-config";

const NEW_MECHANICAL: MechanicalSceneKind[] = [
  "escapement-atelier",
  "cam-follower",
  "geneva-index",
  "harmonic-wave"
];

describe("new precision mechanical ambient scenes", () => {
  it("catalog exposes only the 4 new mechanical entries and legacy IDs map to their replacements", () => {
    const mech = AMBIENT_SCENE_CATALOG.filter((e) => e.category === "mechanical");
    expect(mech.map((e) => e.id)).toEqual([...NEW_MECHANICAL]);
    expect(mech[0]?.name).not.toContain("游标");
    expect(sanitizeAmbientScene("skeleton-clock")).toBe("escapement-atelier");
    expect(sanitizeAmbientScene("tourbillon-cage")).toBe("cam-follower");
    expect(sanitizeAmbientScene("clockwork-gears")).toBe("geneva-index");
    expect(sanitizeAmbientScene("piston-automaton")).toBe("harmonic-wave");
    expect(sanitizeAmbientScene("unknown-id")).toBe("theme-auto");

    for (const id of NEW_MECHANICAL) {
      expect(isMechanicalSceneKind(id)).toBe(true);
      expect(sanitizeAmbientScene(id)).toBe(id);
    }
    expect(isMechanicalSceneKind("pearl-bokeh")).toBe(false);
  });

  it("renders every mechanical scene in light/dark modes using bounded batched strokes and cached plates", () => {
    const draws: Array<{ scene: string; dark: boolean }> = [];
    const fakeCtx = {
      strokeCount: 0,
      drawImageCount: 0,
      fillRectCount: 0,
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {
        fakeCtx.strokeCount++;
      },
      arc() {},
      fillRect() {
        fakeCtx.fillRectCount++;
      },
      strokeRect() {},
      fillText() {},
      setLineDash() {},
      save() {},
      restore() {},
      clip() {},
      rect() {},
      quadraticCurveTo() {},
      translate() {},
      rotate() {},
      closePath() {},
      fill() {},
      clearRect() {},
      drawImage() {
        fakeCtx.drawImageCount++;
      },
      strokeStyle: "",
      fillStyle: "",
      lineWidth: 1,
      font: ""
    } as unknown as CanvasRenderingContext2D & {
      strokeCount: number;
      drawImageCount: number;
      fillRectCount: number;
    };

    // Offscreen document.createElement('canvas') returns the same stub context in jsdom
    const origCreate = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      if (tag === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx
        } as unknown as HTMLCanvasElement;
      }
      return origCreate(tag);
    }) as typeof document.createElement);

    try {
      const runtime = createMechanicalRuntime();
      for (const isDark of [false, true]) {
        for (const scene of NEW_MECHANICAL) {
          for (let i = 0; i < 30; i++) {
            const s0 = fakeCtx.strokeCount;
            const f0 = fakeCtx.fillRectCount;
            runtime.draw(fakeCtx, scene, {
              width: 1440,
              height: 900,
              sec: i * 0.137,
              isDark,
              energy: 0.4,
              pointer: { x: 500, y: 300, active: true }
            });
            draws.push({ scene, dark: isDark });
            if (i === 0) continue; // Frame 0 bakes static blueprint plate once; below is steady-state budget
            const frameStrokes = fakeCtx.strokeCount - s0;
            expect(frameStrokes).toBeGreaterThan(0);
            expect(frameStrokes).toBeLessThan(12);
            // Static plate is cached -> dynamic frame should issue at most a handful of fillRect ruby jewels
            expect(fakeCtx.fillRectCount - f0).toBeLessThanOrEqual(8);
          }
        }
      }
      expect(draws).toHaveLength(240);
    } finally {
      spy.mockRestore();
    }
  });
});
