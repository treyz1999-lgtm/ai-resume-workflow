import { formatDateRange, type DateSpan } from "../profile";
import type { V5ResumeInput } from "../templates/v5";

export type EducationLayout = "v5-graduation-year";
type EducationRow = DateSpan & { sort: number; school: string; degree: string; notes: string };

/** App-owned protected content, never inferred or rewritten by a tailoring agent.
 * An explicit source label avoids guessing whether an arbitrary note is a city.
 * Runs without the versioned layout retain their historical date/details shape. */
export function educationBaseline(rows: readonly EducationRow[], layout?: EducationLayout): V5ResumeInput["education"] {
  return rows.toSorted((a, b) => a.sort - b.sort).map(row => {
    const lines = row.notes.split("\n").filter(Boolean);
    const base = { school: row.school, degree: row.degree, dates: formatDateRange(row), details: lines };
    if (layout !== "v5-graduation-year") return base;
    const locations = lines.filter(line => /^Location:\s*\S/i.test(line));
    if (locations.length > 1) throw new Error("Education needs a single explicit Location: note per entry.");
    const location = locations[0]?.replace(/^Location:\s*/i, "").trim();
    return {
      ...base,
      ...(location ? { location } : {}),
      dates: !row.current && row.endYear !== null ? String(row.endYear) : base.dates,
      details: lines.filter(line => !locations.includes(line)),
    };
  });
}
