/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OmniKernel, OmniPluginManifestSchema } from "@codex-omni/plugin-sdk";
import { DropdownMenu, DropdownMenuContent } from "@/components/ui/dropdown-menu";
import { HeaderPluginTools } from "./extensions";

const kernel = new OmniKernel({ enforcePermissions: true });
vi.mock("./PluginHostProvider", () => ({ useOmniKernel: () => kernel }));

it("shows tools only when contributed, dispatches once with context and cleans up on disable", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const run = vi.fn();
  const manifest = OmniPluginManifestSchema.parse({
    id: "test.tools",
    schemaVersion: 3,
    name: "tools",
    author: "test",
    description: "test",
    version: "1.0.0",
    kind: "ui-region",
    permissions: ["ui:workbench"],
    contributes: { menus: { "header/more": [{ command: "test.toggle", when: "sessionId" }] } }
  });
  try {
    await act(async () => root.render(<HeaderPluginTools />));
    expect(host.querySelector("button")).toBeNull();
    await act(async () => {
      kernel.registerPlugin({
        manifest,
        loader: () => ({
          activate(ctx) {
            ctx.commands.register({ id: "test.toggle", title: "工具", run });
            ctx.ui.registerMenu({
              id: "test.item",
              menuId: "header/more",
              label: "调光",
              icon: "sliders-horizontal",
              command: "test.toggle"
            });
          }
        })
      });
      await kernel.start();
    });
    expect(host.querySelector('[aria-label="更多操作"]')).toBeTruthy();
    await act(async () =>
      root.render(
        <DropdownMenu open modal={false}>
          <DropdownMenuContent>
            <HeaderPluginTools projectId="p" sessionId="s" />
          </DropdownMenuContent>
        </DropdownMenu>
      )
    );
    expect(document.body.textContent).toContain("插件工具");
    const items = document.querySelectorAll<HTMLElement>('[role="menuitem"]');
    expect(items).toHaveLength(1);
    expect(items[0]?.textContent).toBe("调光");
    expect(
      items[0]?.querySelector("svg.lucide-sliders-horizontal")?.getAttribute("aria-hidden")
    ).toBe("true");
    await act(async () => items[0]!.click());
    expect(run).toHaveBeenCalledExactlyOnceWith({ projectId: "p", sessionId: "s" });
    await act(async () => kernel.setPluginEnabled(manifest.id, false));
    expect(document.body.textContent).not.toContain("插件工具");
  } finally {
    act(() => root.unmount());
    await kernel.dispose();
    vi.unstubAllGlobals();
  }
});
