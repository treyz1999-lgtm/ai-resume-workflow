import type { TailoredContent } from "./contracts";

/** Descriptive app facts, not a preferred count or competency judgment. */
export function allocationContext(content?: TailoredContent) {
  return {
    scope: "whole editable page; Experience and Projects compete for space",
    ...(content ? {
      experience: content.resume.experience.filter(entry => content.track === "swe" ? entry.includeSwe : entry.includeData)
        .map(entry => ({ role: entry.role, company: entry.company, bulletCount: entry.bullets.length })),
      projects: content.resume.projects.map(entry => ({ name: entry.name, bulletCount: entry.bullets.length })),
    } : {}),
    instruction: "Compare the marginal value of selected bullets with omitted complementary engineering evidence. Name a concrete cross-section exchange in existing planning/review fields; current counts are not reserved allocations. Trailing-space estimates alone do not establish whether a leaner alternative composition fits.",
  };
}
