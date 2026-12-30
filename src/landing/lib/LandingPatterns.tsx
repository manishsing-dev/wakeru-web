import type { CardPatternKind } from "./ui";

/* Optimized marketing-only variants. Keep legacy shared decoration intact for profile. */
export function LandingWaveBands({
  variant = "card",
  flip = false,
  className = "",
}: {
  variant?: "card" | "section";
  flip?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      data-landing-pattern={variant === "section" ? "section-waves" : "waves"}
      data-pattern-flip={flip ? "true" : undefined}
      className={`landing-pattern-mask pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden select-none ${
        variant === "section" ? "h-24 sm:h-32" : "h-28 sm:h-36"
      } ${className}`}
    />
  );
}

export function LandingCardPattern({
  kind = "waves",
  flip = false,
  className = "",
}: {
  kind?: CardPatternKind;
  flip?: boolean;
  className?: string;
}) {
  if (kind === "waves") {
    return <LandingWaveBands variant="card" flip={flip} className={className} />;
  }
  return (
    <div
      aria-hidden="true"
      data-landing-pattern={kind}
      data-pattern-flip={flip ? "true" : undefined}
      className={`landing-pattern-mask pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
    />
  );
}
