import { Text as NativeText, type TextProps as NativeTextProps } from "react-native";

import { cn } from "../lib/cn";
import { mobileTheme } from "../theme";

export type TextVariant = keyof typeof mobileTheme.text;

export type TextProps = NativeTextProps & {
  className?: string;
  variant?: TextVariant;
};

export function Text({ className, variant = "body", ...props }: TextProps) {
  return <NativeText className={cn(mobileTheme.text[variant], className)} {...props} />;
}
