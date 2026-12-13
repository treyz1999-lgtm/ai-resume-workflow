import {expect,it} from "vitest";
import {adjudicatePageSpace} from "./review-adjudication";
it("retains the final reviewer's supported acceptance and the planner's differing option",()=>{
 const space={decision:"revise",reason:"A possible secondary addition.",options:[]};
 const review={verified:true,score:70,problems:[],report:{craftingReview:{spaceUse:true},spaceDecision:{decision:"retain",reason:"The addition is lower-value."}}};
 expect(adjudicatePageSpace(review,space)).toEqual({...review,report:{...review.report,spaceReview:space,spaceDecisionAuthority:"independent-reviewer"}});
});
it("never overrides reviewer rejection, evidence failure or a material space defect",()=>{
 const review={verified:false,score:null,problems:["Unsupported ownership.","Material feasible addition omitted."],report:{craftingReview:{spaceUse:false},spaceDecision:{decision:"expand"}}};
 expect(adjudicatePageSpace(review,{decision:"retain"})).toMatchObject(review);
});
