import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-semibold transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-gradient-to-b from-emerald-500 to-emerald-700 text-white shadow-[0_4px_14px_-4px_rgba(22,163,107,0.6)] ring-1 ring-inset ring-white/15 hover:from-emerald-400 hover:to-emerald-600 hover:shadow-[0_6px_18px_-4px_rgba(22,163,107,0.7)] active:translate-y-px",
        brand: "bg-gradient-to-r from-amber-400 via-orange-500 to-orange-600 text-white shadow-[0_4px_14px_-4px_rgba(249,115,22,0.65)] ring-1 ring-inset ring-white/20 hover:brightness-110 active:translate-y-px",
        whatsapp: "bg-gradient-to-b from-[#2fe07a] to-[#1da851] text-white shadow-[0_4px_14px_-4px_rgba(37,211,102,0.6)] ring-1 ring-inset ring-white/20 hover:brightness-105 active:translate-y-px",
        secondary: "border border-border bg-gradient-to-b from-surface to-surface-2 text-fg shadow-[0_1px_2px_rgba(16,33,49,0.08)] hover:border-accent/40 hover:shadow-[0_3px_10px_-4px_rgba(16,33,49,0.25)]",
        ghost: "text-fg hover:bg-surface-2",
        danger: "bg-danger text-white hover:opacity-90",
        link: "text-accent underline-offset-4 hover:underline px-0",
      },
      size: { sm: "h-8 px-3 text-xs", md: "h-9 px-4", lg: "h-10 px-5", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = "Button";
