/** A stable hue per agent, so each one keeps its own colour everywhere. */
export function agentHue(id: string): number {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return [212, 262, 164, 18, 330, 190, 42, 288, 140][hash % 9];
}

export function initials(name: string): string {
  const words = name.replace(/\bagent\b/i, "").trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? name).slice(0, 2)).toUpperCase();
}

export function AgentAvatar({
  id,
  name,
  size = "md",
  online,
}: {
  id: string;
  name: string;
  size?: "sm" | "md" | "lg";
  online?: boolean;
}) {
  return (
    <span
      className={`avatar${size === "md" ? "" : ` avatar-${size}`}`}
      style={{ "--hue": agentHue(id) } as React.CSSProperties}
      data-online={online ? "true" : undefined}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
