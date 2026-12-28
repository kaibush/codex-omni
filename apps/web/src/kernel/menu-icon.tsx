import { useEffect, useState } from "react";
import { Puzzle, SlidersHorizontal, type LucideIcon } from "lucide-react";

const normalize = (name: string) => name.replace(/[-_\s]/g, "").toLowerCase();
const commonIcons = new Map<string, LucideIcon>([
  ["puzzle", Puzzle],
  ["slidershorizontal", SlidersHorizontal]
]);
let registry: Promise<Map<string, LucideIcon>> | undefined;

function loadIcons() {
  return (registry ??= import("lucide-react")
    .then(
      ({ icons }) => new Map(Object.entries(icons).map(([name, icon]) => [normalize(name), icon]))
    )
    .catch((error) => {
      registry = undefined;
      throw error;
    }));
}

/** Menu icons use Lucide names, e.g. sliders-horizontal or SlidersHorizontal. */
export function MenuIcon({
  name,
  className
}: {
  name?: string | undefined;
  className?: string | undefined;
}) {
  const key = normalize(name ?? "");
  const [loaded, setLoaded] = useState<{ key: string; icon: LucideIcon | undefined }>();
  useEffect(() => {
    if (!key || commonIcons.has(key)) return;
    let active = true;
    void loadIcons()
      .then((icons) => {
        if (active) setLoaded({ key, icon: icons.get(key) });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [key]);
  const Icon = commonIcons.get(key) ?? (loaded?.key === key ? loaded.icon : undefined) ?? Puzzle;
  return <Icon size={16} className={className} style={{ flexShrink: 0 }} aria-hidden="true" />;
}
