import { describe, expect, it } from "vitest";
import { classifyJobType, greenhouseTypeLabels, typeFromLabel } from "../src/lib/jobType";

describe("typeFromLabel", () => {
  it.each([
    ["FullTime", "full_time"],
    ["PartTime", "part_time"],
    ["Intern", "internship"],
    ["Internship/Co-op", "internship"],
    ["Contract", "contract"],
    ["Temporary", "contract"],
    ["Fixed Term (Fixed Term)", "contract"],
    ["Permanent", "full_time"],
    ["Full-Time: New Grad", "full_time"],
    ["Summer Internship", "internship"],
    ["University - Graduating Intern", "internship"],
    ["Working Student", "internship"],
    ["Employee", null],
    ["Hybrid", null],
  ])("%s -> %s", (label, expected) => {
    expect(typeFromLabel(label)).toBe(expected);
  });
});

describe("classifyJobType", () => {
  it.each([
    ["Software Engineering Intern", "internship"],
    ["Co-op Student, Data Engineering (Winter 2027)", "internship"],
    ["Summer Analyst 2027", "internship"],
    ["Peloton Expert (Part-Time)", "part_time"],
    ["Marketing Specialist (Contract)", "contract"],
    ["GTM Recruiter, Contract", "contract"],
    ["Candidate Experience Specialist, Contractor (EMEA)", "contract"],
    ["Technical Recruiter (Fixed Term)", "contract"],
    ["Software Engineer", "full_time"],
  ])("title %s -> %s", (title, expected) => {
    expect(classifyJobType({ title })).toBe(expected);
  });

  it.each([
    "Contract Negotiator",
    "Contracts Manager",
    "Senior Manager, International Partnerships",
    "Internal Auditor I",
    "Temporal Data Engineer",
  ])("does not misread %s", (title) => {
    expect(classifyJobType({ title })).toBe("full_time");
  });

  it("prefers an intern title over a board label that says full-time", () => {
    expect(classifyJobType({ title: "Data Science Intern", labels: ["Full Time"] })).toBe("internship");
  });

  it("uses the board's label when the title has no signal", () => {
    expect(classifyJobType({ title: "Recruiting Coordinator", labels: [null, "Contract"] })).toBe("contract");
    expect(classifyJobType({ title: "Barista", labels: ["PartTime"] })).toBe("part_time");
  });

  it.each([
    ["Engagement: 9 month contract. Hours: Full-time.", "contract"],
    ["Please note this is a temporary position.", "contract"],
    ["Join us for a 12-week paid internship this summer.", "internship"],
    ["This is a part-time role, about 20 hours a week.", "part_time"],
    ["We work with contractors and part-time staff across the company.", "full_time"],
    ["Our internship program alumni often join full-time.", "full_time"],
  ])("reads clear phrases in the description: %s", (description, expected) => {
    expect(classifyJobType({ title: "Specialist", description })).toBe(expected);
  });
});

describe("greenhouseTypeLabels", () => {
  it("keeps only employment-type fields", () => {
    expect(
      greenhouseTypeLabels([
        { name: "Workplace Type", value: "Remote" },
        { name: "Employment Type", value: "Summer Internship" },
        { name: "Worker Sub-Type", value: "Fixed Term (Fixed Term)" },
        { name: "Time Type", value: null },
        { name: "Event Type", value: "Career fair" },
        { name: "Quota Coverage Type", value: "Overlay" },
        { name: "Req Type", value: ["University - New Grad"] },
      ])
    ).toEqual(["Summer Internship", "Fixed Term (Fixed Term)", "University - New Grad"]);
    expect(greenhouseTypeLabels(null)).toEqual([]);
  });
});
