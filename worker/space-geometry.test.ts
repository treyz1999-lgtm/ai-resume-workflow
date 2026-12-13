import { expect, it } from "vitest";
import { measureContentSpace } from "./tailoring-render";

const word = (top: number, bottom: number, left = 48, right = 200) => `<word xMin="${left}" yMin="${top}" xMax="${right}" yMax="${bottom}">Text</word>`;
const page = (body: string) => `<doc><page width="612" height="792">${body}</page></doc>`;

it("measures useful trailing capacity excluding the supplied registered margin", () => {
  const geometry = measureContentSpace(page([word(40,50), word(53,63), word(66,76), word(590,600)].join("")), {bottomMarginPt:36,marginSource:"registered-V5-preamble geometry margin"});
  expect(geometry).toMatchObject({pageWidthPt:612,pageHeightPt:792,contentTopPt:40,contentBottomPt:600,bottomMarginPt:36,remainingUsableHeightPt:156,estimatedLineHeightPt:13,estimatedAdditionalLines:12});
  expect(geometry.limitation).toContain("wrapping");
});

it("clusters words sharing a line instead of treating each word as another line", () => {
  const body = [word(40,50), word(40.2,50.2,220,250), word(53,63), word(66,76)].join("");
  const result = measureContentSpace(page(body), {bottomMarginPt:36});
  expect(result.estimatedLineHeightPt).toBe(13);
  expect(result.contentBottomPt).toBe(76);
});

it("does not guess capacity when a theme bottom margin is unknown", () => {
  const result = measureContentSpace(page(word(40,50)), {marginSource:"unknown-theme-margin"});
  expect(result).toMatchObject({bottomMarginPt:null,remainingUsableHeightPt:null,estimatedAdditionalLines:null,marginSource:"unknown-theme-margin"});
  expect(result.estimatedLineHeightPt).toBeGreaterThan(0);
});

it("reports zero remaining capacity when text is already inside the reserved bottom region", () => {
  const result = measureContentSpace(page(word(760,770)), {bottomMarginPt:36});
  expect(result.remainingUsableHeightPt).toBe(0);
  expect(result.estimatedAdditionalLines).toBe(0);
});

it("rejects malformed, empty or multi-page geometry and invalid margins", () => {
  expect(()=>measureContentSpace("invalid")).toThrow("exactly one");
  expect(()=>measureContentSpace(page(""))).toThrow("valid page");
  expect(()=>measureContentSpace(page(word(40,50))+page(word(40,50)))).toThrow("exactly one");
  expect(()=>measureContentSpace(page(word(40,50)),{bottomMarginPt:-1})).toThrow("invalid bottom margin");
  expect(()=>measureContentSpace(page(word(40,800)))).toThrow("valid page");
});
