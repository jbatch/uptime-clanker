import { clsx } from "clsx";
import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
};

export function Button({
  className,
  variant = "primary",
  ...props
}: ButtonProps) {
  return (
    <button
      className={clsx(
        "inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" &&
          "bg-emerald-800 text-white hover:bg-emerald-900",
        variant === "secondary" &&
          "border border-line bg-white text-ink hover:bg-panel",
        className
      )}
      {...props}
    />
  );
}
