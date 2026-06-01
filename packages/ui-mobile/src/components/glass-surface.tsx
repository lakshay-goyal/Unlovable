import { View, type ViewProps } from "react-native";

import { cn } from "../lib/cn";

export type GlassSurfaceProps = ViewProps & {
  tone?: "light" | "warm" | "dark";
};

export function GlassSurface({
  children,
  className,
  tone = "light",
  ...props
}: GlassSurfaceProps) {
  return (
    <View
      className={cn(
        "rounded-[26px] border p-5 shadow-sm",
        tone === "light" ? "border-white/80 bg-white/75" : null,
        tone === "warm" ? "border-[#ffd9c8] bg-[#fff5ef]/90" : null,
        tone === "dark" ? "border-white/15 bg-[#15130f]/88" : null,
        className,
      )}
      {...props}
    >
      {children}
    </View>
  );
}
