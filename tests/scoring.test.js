import test from "node:test";
import assert from "node:assert/strict";
import { jobOverlap, rank, simulate } from "../scoring.js";
import { seed } from "../seed.js";

const profile = { skills: [0, 1, 2, 3, 4, 5], role: "", city: "", mode: "", fresherOnly: false };

test("seed produces the documented deterministic snapshot", () => {
  const data = seed();
  assert.equal(data.companies.length, 24);
  assert.equal(data.jobs.length, 245);
  assert.equal(data.jobs.filter(job => job.open).length, 196);
});

test("ranking is deterministic and excludes unverified companies", () => {
  const data = seed();
  const first = rank(data.companies, data.jobs, profile);
  const second = rank(data.companies, data.jobs, profile);
  assert.deepEqual(first, second);
  assert.equal(first.some(company => company.id === 23), false);
});

test("closed jobs never become compatible recommendation roles", () => {
  const companies = [{ id: 1, name: "Closed Co", initials: "CC", verified: true }];
  const jobs = [{ id: 1, companyId: 1, title: "Role", role: "Backend", hours: 2, req: [0], city: "Pune", mode: "Remote", years: 0, open: false }];
  assert.equal(rank(companies, jobs, { ...profile, skills: [0] }).length, 0);
});

test("skill overlap treats exact 50 percent as a qualifying match", () => {
  assert.equal(jobOverlap({ req: [0, 1, 2, 3] }, [0, 1]), 0.5);
});

test("fresh match boundary excludes a job exactly 48 hours old", () => {
  const companies = [{ id: 1, name: "Boundary", initials: "BD", verified: true }];
  const base = { companyId: 1, title: "Role", role: "Backend", req: [0], city: "Pune", mode: "Remote", years: 0, open: true };
  const jobs = [{ ...base, id: 1, hours: 47 }, { ...base, id: 2, hours: 48 }];
  const result = rank(companies, jobs, { ...profile, skills: [0] });
  assert.equal(result[0].freshMatches, 1);
});

test("combined simulation evaluates each job once", () => {
  const jobs = [{ id: 1, companyId: 1, title: "Role", role: "Backend", hours: 2, req: [0, 1, 2, 3], city: "Pune", mode: "Remote", years: 0, open: true }];
  const result = simulate([], jobs, { ...profile, skills: [0, 1] }, [2, 3]);
  assert.equal(result.currentFull, 0);
  assert.equal(result.potentialFull, 1);
  assert.equal(result.newlyComplete, 1);
  assert.equal(result.newlyQualifying, 0);
});
