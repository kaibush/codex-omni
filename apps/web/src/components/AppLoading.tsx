import { useTheme } from "@/context/theme-provider";

export function AppLoading() {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  return (
    <div
      role="status"
      className="fixed inset-0 grid place-items-center text-sm"
      style={{
        backgroundColor: dark ? "#161618" : "#ffffff",
        color: dark ? "#d4d4d8" : "#52525b"
      }}
    >
      正在加载工作台...
    </div>
  );
}
