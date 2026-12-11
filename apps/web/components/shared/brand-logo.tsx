import { cn } from "cn";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

const SIZE_CLASS: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "size-8",
  md: "size-10",
  lg: "size-12",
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
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/doclens-logo.png"
        alt="DocLens"
        className={cn("shrink-0 object-contain", SIZE_CLASS[size])}
      />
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
