export const QUALITY_RUBRIC_VERSION = "swe-resume-quality@2";

export const QUALITY_WEIGHTS = {
  jdRelevance: 20,
  engineeringDepth: 20,
  impactAndEvidence: 15,
  professionalPresentation: 15,
  competencyCoverage: 10,
  accuracyAndAttribution: 10,
  readability: 5,
  formattingAndAts: 5,
} as const;

type Criterion = keyof typeof QUALITY_WEIGHTS;

export type QualityReview = Record<Criterion, number>;

export function scoreResumeQuality(review: QualityReview) {
  const criteria = Object.keys(QUALITY_WEIGHTS) as Criterion[];
  let score = 0;
  for (const criterion of criteria) {
    const points = review[criterion];
    if (
      !Number.isInteger(points) ||
      points < 0 ||
      points > QUALITY_WEIGHTS[criterion]
    ) {
      throw new Error(`Invalid quality rating for ${criterion}`);
    }
    score += points;
  }

  return score;
}
