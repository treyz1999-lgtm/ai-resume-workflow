import type {ReviewResult} from "./contracts";

/** Planner alternatives inform the final reviewer; they are not a second veto.
 * reviewResume already blocks unsupported claims and failed crafting/space
 * checks. Never turn a rejected reviewer verdict into an approval here. */
export function adjudicatePageSpace(review:ReviewResult,spaceReview:unknown):ReviewResult {
  return {...review,report:{...review.report,spaceReview,spaceDecisionAuthority:"independent-reviewer"}};
}
