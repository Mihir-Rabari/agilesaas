import * as React from "react";
import { cn } from "../lib-utils";

type DivProps = React.HTMLAttributes<HTMLDivElement>;

const make = (name: string, base: string, Tag: "div" | "h3" | "p" = "div") => {
  const C = React.forwardRef<HTMLDivElement, DivProps>(({ className, ...props }, ref) => {
    const El = Tag as "div";
    return <El ref={ref} className={cn(base, className)} {...props} />;
  });
  C.displayName = name;
  return C;
};

export const Card = make("Card", "rounded-lg border bg-card text-card-foreground shadow-xs");
export const CardHeader = make("CardHeader", "flex flex-col space-y-1.5 p-6");
export const CardTitle = make(
  "CardTitle",
  "text-2xl font-semibold leading-none tracking-tight",
  "h3",
);
export const CardDescription = make("CardDescription", "text-sm text-muted-foreground", "p");
export const CardContent = make("CardContent", "p-6 pt-0");
export const CardFooter = make("CardFooter", "flex items-center p-6 pt-0");
