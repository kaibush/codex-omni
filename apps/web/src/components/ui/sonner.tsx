import { createPortal } from "react-dom";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useTheme } from "@/context/theme-provider";

export function Toaster({ ...props }: ToasterProps) {
  const { theme } = useTheme();

  const node = (
    <Sonner
      theme={theme}
      position="top-center"
      visibleToasts={2}
      gap={8}
      offset={{ top: "calc(3.75rem + env(safe-area-inset-top))" }}
      mobileOffset={{
        top: "calc(3.75rem + env(safe-area-inset-top))",
        left: "0.75rem",
        right: "0.75rem"
      }}
      className="toaster group pointer-events-auto !z-[9999] [&_div[data-content]]:w-full"
      style={
        {
          zIndex: 2147483647,
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)"
        } as React.CSSProperties
      }
      {...props}
    />
  );

  if (typeof document !== "undefined") {
    return createPortal(node, document.body);
  }
  return node;
}
