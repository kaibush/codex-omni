import { useState } from "react";
import { Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "@/context/theme-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { ThemeGallery } from "@/themes/ThemeGallery";
import { getUiThemeMeta } from "@/themes/registry";

export function ThemeSwitch() {
  const { resolvedTheme, uiTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const currentMeta = getUiThemeMeta(uiTheme);

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative scale-95 rounded-full"
          title={`主题风格：${currentMeta.name}（${resolvedTheme === "dark" ? "深色" : "浅色"}）`}
          aria-label="切换主题"
        >
          {uiTheme === "studio" ? (
            <>
              <Sun className="size-[1.15rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
              <Moon className="absolute size-[1.15rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
            </>
          ) : (
            <Palette className="size-[1.1rem]" style={{ color: "var(--live-accent)" }} />
          )}
          {uiTheme !== "studio" ? (
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1.5 size-1.5 rounded-full"
              style={{ backgroundColor: "var(--live-accent)" }}
            />
          ) : null}
          <span className="sr-only">切换主题</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="max-h-[82vh] w-[23rem] overflow-y-auto rounded-2xl border-border/85 bg-popover p-2.5 shadow-2xl"
      >
        <ThemeGallery compact />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
