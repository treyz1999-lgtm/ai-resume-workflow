import { expect, it } from "vitest";
import { educationBaseline } from "./education-baseline";

const row = { school: "Fixture University", degree: "B.S. Mathematics", sort: 0,
  startYear: 2020, startMonth: 1, endYear: 2024, endMonth: 5, current: false,
  notes: "Location: Fixture City, AZ\nRelevant Coursework: Data Structures, Linear Algebra" };

it("places an explicit location on the heading and keeps only coursework below a completed degree", () => {
  expect(educationBaseline([row], "v5-graduation-year")).toEqual([{
    school: row.school, degree: row.degree, location: "Fixture City, AZ", dates: "2024",
    details: ["Relevant Coursework: Data Structures, Linear Algebra"],
  }]);
});

it("replays historical Education without changing the date range or interpreting notes", () => {
  expect(educationBaseline([row])).toEqual([{
    school: row.school, degree: row.degree, dates: "Jan 2020 – May 2024", details: row.notes.split("\n"),
  }]);
});

it("does not guess a city from ordinary notes or invent a graduation year for ongoing education", () => {
  const current = educationBaseline([{ ...row, current: true, notes: "Fixture City, AZ\nCapstone completed." }], "v5-graduation-year")[0];
  expect(current.location).toBeUndefined();
  expect(current.details).toEqual(["Fixture City, AZ", "Capstone completed."]);
  expect(current.dates).toBe("Jan 2020 – Present");
  expect(educationBaseline([{ ...row, endYear: null, endMonth: null }], "v5-graduation-year")[0].dates).toBe("Jan 2020");
});

it("rejects ambiguous location labels instead of silently dropping one source value", () => {
  expect(() => educationBaseline([{ ...row, notes: "Location: First City\nLocation: Second City" }], "v5-graduation-year")).toThrow("single explicit Location:");
});
