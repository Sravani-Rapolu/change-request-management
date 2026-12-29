// Shared severity styling/ordering helpers.
// Centralized here so new severity values coming back from the API (e.g. "Urgent",
// "Minor") automatically get a distinct, deterministic color and a sensible sort
// position everywhere severity is rendered, instead of each component needing its
// own hardcoded map updated in lockstep.

export type SeverityStyle = { label: string; text: string; color: string; dot: string; bar: string };

// Known severities get fixed, intentional colors and an explicit sort rank.
const SEVERITY_STYLES: Record<string, SeverityStyle> = {
  critical: { label: "Critical", text: "text-red-600", color: "text-red-600", dot: "bg-red-500", bar: "bg-red-500" },
  urgent: { label: "Urgent", text: "text-rose-600", color: "text-rose-600", dot: "bg-rose-500", bar: "bg-rose-500" },
  high: { label: "High", text: "text-orange-600", color: "text-orange-600", dot: "bg-orange-500", bar: "bg-orange-500" },
  medium: { label: "Medium", text: "text-yellow-600", color: "text-yellow-600", dot: "bg-yellow-500", bar: "bg-yellow-500" },
  minor: { label: "Minor", text: "text-cyan-600", color: "text-cyan-600", dot: "bg-cyan-500", bar: "bg-cyan-500" },
  low: { label: "Low", text: "text-slate-500", color: "text-slate-500", dot: "bg-slate-400", bar: "bg-slate-500" },
  unknown: { label: "Unknown", text: "text-gray-600", color: "text-gray-600", dot: "bg-gray-500", bar: "bg-gray-500" },
};

const SEVERITY_RANK: Record<string, number> = {
  critical: 0,
  urgent: 1,
  high: 2,
  medium: 3,
  minor: 4,
  low: 5,
};

// Fallback palette for any future/unrecognized severity values, so new severities
// get a distinct color instead of all bucketing into "unknown" gray. Color is
// chosen deterministically from the severity name (same name -> same color).
const FALLBACK_PALETTE: Omit<SeverityStyle, "label">[] = [
  { text: "text-purple-600", color: "text-purple-600", dot: "bg-purple-500", bar: "bg-purple-500" },
  { text: "text-teal-600", color: "text-teal-600", dot: "bg-teal-500", bar: "bg-teal-500" },
  { text: "text-indigo-600", color: "text-indigo-600", dot: "bg-indigo-500", bar: "bg-indigo-500" },
  { text: "text-pink-600", color: "text-pink-600", dot: "bg-pink-500", bar: "bg-pink-500" },
  { text: "text-lime-600", color: "text-lime-600", dot: "bg-lime-500", bar: "bg-lime-500" },
  { text: "text-amber-600", color: "text-amber-600", dot: "bg-amber-500", bar: "bg-amber-500" },
];

export const getSeverityKey = (severity: string | undefined | null): string =>
  (severity ?? "").trim().toLowerCase() || "unknown";

const hashString = (value: string): number => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
};

export function getSeverityStyle(rawSeverity: string | undefined | null): SeverityStyle {
  const key = getSeverityKey(rawSeverity);
  if (SEVERITY_STYLES[key]) return SEVERITY_STYLES[key];

  const palette = FALLBACK_PALETTE[hashString(key) % FALLBACK_PALETTE.length];
  const label = rawSeverity ? rawSeverity.trim().replace(/^\w/, (c) => c.toUpperCase()) : "Unknown";
  return { label, ...palette };
}

// Orders known severities by rank; any unrecognized severity sorts after all known
// ones (alphabetically among themselves), with the literal "unknown" always last.
export function compareSeverityKeys(aKey: string, bKey: string): number {
  const aRank = SEVERITY_RANK[aKey];
  const bRank = SEVERITY_RANK[bKey];
  if (aRank !== undefined && bRank !== undefined) return aRank - bRank;
  if (aRank !== undefined) return -1;
  if (bRank !== undefined) return 1;
  if (aKey === bKey) return 0;
  if (aKey === "unknown") return 1;
  if (bKey === "unknown") return -1;
  return aKey.localeCompare(bKey);
}
