/** Who made a screenshot: someone on the PR, or Showroom itself. */
export function shotSource(origin: string | null) {
  if (!origin) return undefined;
  return origin === "pr-body" ? "From the PR" : "Taken by Showroom";
}

/** The caption under every screenshot: where it comes from, then what it shows. */
export function ShotCaption({
  origin,
  label,
}: {
  origin: string | null;
  label: string;
}) {
  const source = shotSource(origin);
  return (
    <figcaption className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
      {source && (
        <span
          className={
            origin === "pr-body"
              ? "rounded border px-1.5 py-0.5 font-medium text-foreground"
              : "rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary"
          }
        >
          {source}
        </span>
      )}
      {label}
    </figcaption>
  );
}
