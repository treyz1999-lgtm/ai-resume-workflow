import "server-only";
import { z } from "zod";
import { ActionError } from "@/lib/action";
import { prisma } from "@/lib/prisma";
import { scanLock } from "@/lib/discovery/store";

const passingReview = z.object({
  verified: z.literal(true),
  problems: z.array(z.string()).length(0),
  score: z.number().int().min(0).max(100),
  report: z.object({ method: z.string().min(1) }),
});
const metadata = z.object({
  location: z.string().nullish(),
  salaryOriginal: z.string().nullish(),
  arrangement: z.string().nullish(),
  experienceOriginal: z.string().nullish(),
  salaryMin: z.number().nullish(),
  salaryMax: z.number().nullish(),
  salaryCurrency: z.string().nullish(),
  salaryPeriod: z.string().nullish(),
  experienceBand: z.string().nullish(),
  track: z.string().nullish(),
});
const frozenPosting = z.object({ company: z.string(), role: z.string(), jd: z.string(),url:z.string().optional(),source:z.string().optional(),extracted:metadata.nullish() });

export async function markTailoringSubmitted(
  selectionId: string, resumeRevisionId: string, letterRevisionId: string | null, date: string,
) {
  const submittedAt = new Date(z.iso.date().parse(date) + "T00:00:00Z");
  return prisma.$transaction(async tx => {
    await scanLock(tx);
    await tx.$queryRaw`SELECT id FROM "TailoringSelection" WHERE id = ${selectionId} FOR UPDATE`;
    const run = await tx.tailoringSelection.findUniqueOrThrow({
      where: { id: selectionId }, include: { posting: true, submission: true },
    });
    const existing = run.submission;
    if (existing) {
      if (existing.resumeRevisionId === resumeRevisionId && existing.letterRevisionId === letterRevisionId &&
        existing.submittedAt.getTime() === submittedAt.getTime()) return existing.applicationId;
      throw new ActionError("This attempt already has a recorded submission.");
    }
    if (run.status !== "PENDING") throw new ActionError("Finish verification before recording a submission.");
    const revisions = await tx.tailoringRevision.findMany({
      where: { runId: selectionId, id: { in: letterRevisionId ? [resumeRevisionId, letterRevisionId] : [resumeRevisionId] } },
      select: { id: true, kind: true, generation: true, matchReport: true },
    });
    const resume = revisions.find(revision => revision.id === resumeRevisionId && revision.kind === "resume");
    const review = passingReview.safeParse(resume?.matchReport);
    if (!resume || !review.success) throw new ActionError("Select a verified resume from this attempt.");
    if (letterRevisionId && !revisions.some(revision => revision.id === letterRevisionId &&
      revision.kind === "letter" && revision.generation === resume.generation && passingReview.safeParse(revision.matchReport).success)) {
      throw new ActionError("Select a verified letter from the same preparation as the resume.");
    }
    const posting = frozenPosting.parse(run.frozen);
    const selected=run.selectedPosting ? frozenPosting.parse(run.selectedPosting) : undefined;
    const origin=posting.source!==undefined ? posting : selected;
    const fields = metadata.parse((origin ? origin.extracted : run.posting.extracted) ?? {});
    const application = await tx.application.create({ data: {
      company: posting.company, role: posting.role, title: posting.role, postingText: posting.jd,
      postingUrl: origin?.url??run.posting.url, location: fields.location ?? "", salary: fields.salaryOriginal ?? "",
      trackerCsv: {
        job_source: origin?.source??run.posting.source, job_track: fields.track ?? "",
        experience_requirement: fields.experienceOriginal ?? "", salary_min: fields.salaryMin?.toString() ?? "",
        salary_max: fields.salaryMax?.toString() ?? "", resume_version: resumeRevisionId,
        cover_letter_sent: letterRevisionId ? "Yes" : "No",
        salary_currency: fields.salaryCurrency ?? "", salary_period: fields.salaryPeriod ?? "",
        experience_band: fields.experienceBand ?? "",
      },
      mode: fields.arrangement ?? "", status: "SENT", furthestStage: "SENT", sentAt: submittedAt,
      events: { create: { from: "DRAFT", to: "SENT", at: submittedAt } },
      submission: { create: {
        runId: selectionId, resumeRevisionId, letterRevisionId, submittedAt,
        score: review.data.score, scoringMethod: review.data.report.method,
      } },
    } });
    await tx.tailoringSelection.update({ where: { id: selectionId }, data: { status: "SUBMITTED", stage: "Submitted" } });
    return application.id;
  });
}
