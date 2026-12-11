import { cn } from "cn";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

const SIZE_CLASS: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "size-6 rounded-md",
  md: "size-8 rounded-lg",
  lg: "size-9 rounded-xl",
};

/** Consistent DocLens emblem + optional wordmark using `public/doclens-logo.png`. */
export function BrandLogo({
  size = "md",
  showWordmark = true,
  subtitle,
  className,
}: BrandLogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center overflow-hidden bg-white p-0.5 ring-1 ring-border/80 shadow-xs",
          SIZE_CLASS[size],
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/doclens-logo.png"
          alt="DocLens"
          className="size-full object-contain"
        />
      </span>
      {showWordmark ? (
        <span className="flex flex-col leading-none">
          <span className="font-semibold tracking-tight text-foreground">DocLens</span>
          {subtitle ? (
            <span className="mt-0.5 text-xs font-normal text-muted-foreground">{subtitle}</span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
