export const SKILLS = [
  "JavaScript", "Node.js", "SQL", "Git", "React", "AWS", "Python", "Java",
  "TypeScript", "HTML/CSS", "REST APIs", "Docker", "PostgreSQL", "MongoDB",
  "Data Structures", "Machine Learning", "Linux", "Figma", "Redis", "Testing"
];

export const ROLE_FAMILIES = [
  "Software engineering", "Frontend", "Backend", "Data & AI", "DevOps", "QA & testing"
];

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const round1 = value => Math.round(value * 10) / 10;

export function parseSkills(value) {
  if (value === undefined || value === null) return [0, 1, 2, 3, 4, 5];
  if (value === "") return [];
  const ids = String(value).split(",").map(Number);
  if (ids.some(id => !Number.isInteger(id) || id < 0 || id >= SKILLS.length)) {
    throw new RangeError("skills must contain valid numeric skill IDs");
  }
  return [...new Set(ids)];
}

export function jobOverlap(job, skills) {
  if (!job.req.length) return 1;
  const known = new Set(skills);
  return job.req.filter(id => known.has(id)).length / job.req.length;
}

export function isCompatible(job, profile = {}) {
  if (!job.open) return false;
  if (profile.role && job.role !== profile.role) return false;
  if (profile.mode && job.mode !== profile.mode) return false;
  if (profile.fresherOnly && job.years > 0) return false;
  if (profile.city && job.mode !== "Remote" && job.city !== profile.city) return false;
  return true;
}

function weeklyCounts(jobs) {
  const counts = [0, 0, 0, 0];
  for (const job of jobs) {
    const week = Math.min(3, Math.floor(job.hours / 168));
    counts[3 - week] += 1;
  }
  return counts;
}

function confidenceFor(historyTotal) {
  if (historyTotal >= 12) return "High confidence";
  if (historyTotal >= 5) return "Moderate confidence";
  return "Limited history";
}

export function scoreCompany(company, jobs, profile) {
  const skills = profile.skills || [];
  const openJobs = jobs.filter(job => job.companyId === company.id && job.open);
  const compatible = openJobs.filter(job => isCompatible(job, profile));
  const history = jobs.filter(job => job.companyId === company.id && job.hours < 672);
  const weekly = weeklyCounts(history);
  const previousTotal = weekly[0] + weekly[1] + weekly[2];
  const previousAverage = previousTotal / 3;
  const latest = weekly[3];
  const pace = (latest + 1) / (previousAverage + 1);

  const enriched = compatible.map(job => ({ ...job, overlap: jobOverlap(job, skills) }))
    .sort((a, b) => b.overlap - a.overlap || a.hours - b.hours);
  const strongest = enriched.slice(0, 3);
  const skillFit = strongest.length
    ? strongest.reduce((sum, job) => sum + job.overlap, 0) / strongest.length
    : 0;
  const relevantFresh = enriched.filter(job => job.overlap >= 0.5).slice(0, 3);
  const medianFreshHours = relevantFresh.length
    ? [...relevantFresh].sort((a, b) => a.hours - b.hours)[Math.floor((relevantFresh.length - 1) / 2)].hours
    : 168;
  const fresherRatio = compatible.length
    ? compatible.filter(job => job.years === 0).length / compatible.length
    : 0;
  const locationRatio = !profile.city || !openJobs.length
    ? (openJobs.length ? 1 : 0)
    : openJobs.filter(job => job.mode === "Remote" || job.city === profile.city).length / openJobs.length;

  const parts = {
    skill: round1(30 * skillFit),
    momentum: round1(25 * clamp(pace / 2) * clamp(previousTotal / 3)),
    freshness: round1(20 * clamp(1 - medianFreshHours / 168)),
    fresher: round1(15 * fresherRatio),
    location: round1(10 * locationRatio)
  };
  const score = Math.round(Object.values(parts).reduce((sum, value) => sum + value, 0));
  const fastHiring = previousTotal >= 3 && latest >= 3 && pace >= 1.25;
  const strongFit = skillFit >= 0.5;
  const quadrant = strongFit && fastHiring ? "Apply first"
    : strongFit ? "Worth considering"
      : fastHiring ? "Build one skill" : "Low match";

  return {
    id: company.id,
    name: company.name,
    initials: company.initials,
    verified: company.verified,
    score,
    parts,
    quadrant,
    confidence: confidenceFor(previousTotal),
    weekly,
    pace: round1(pace),
    growth: previousAverage ? Math.round(((latest - previousAverage) / previousAverage) * 100) : null,
    openRoles: openJobs.length,
    compatibleRoles: enriched.length,
    freshMatches: enriched.filter(job => job.overlap >= 0.5 && job.hours < 48).length,
    skillFit: Math.round(skillFit * 100),
    jobs: enriched
  };
}

const quadrantOrder = { "Apply first": 0, "Worth considering": 1, "Build one skill": 2, "Low match": 3 };

export function rank(companies, jobs, profile = {}, sort = "priority") {
  const normalized = {
    skills: profile.skills ?? [0, 1, 2, 3, 4, 5],
    role: profile.role || "",
    city: profile.city || "",
    mode: profile.mode || "",
    fresherOnly: Boolean(profile.fresherOnly)
  };
  return companies.filter(company => company.verified)
    .map(company => scoreCompany(company, jobs, normalized))
    .filter(company => company.compatibleRoles > 0)
    .sort((a, b) => sort === "score"
      ? b.score - a.score || a.id - b.id
      : quadrantOrder[a.quadrant] - quadrantOrder[b.quadrant] || b.score - a.score || a.id - b.id);
}

export function simulate(companies, jobs, profile, extraSkills) {
  const currentSkills = [...new Set(profile.skills || [])];
  const potentialSkills = [...new Set([...currentSkills, ...extraSkills])];
  const compatible = jobs.filter(job => isCompatible(job, profile));
  let currentFull = 0;
  let potentialFull = 0;
  let newlyComplete = 0;
  let newlyQualifying = 0;
  const improvedJobs = [];

  for (const job of compatible) {
    const before = jobOverlap(job, currentSkills);
    const after = jobOverlap(job, potentialSkills);
    if (before === 1) currentFull += 1;
    if (after === 1) potentialFull += 1;
    if (before < 1 && after === 1) newlyComplete += 1;
    if (before < 0.5 && after >= 0.5) newlyQualifying += 1;
    if (after > before) improvedJobs.push({ ...job, before, after });
  }

  return {
    currentFull,
    potentialFull,
    newlyComplete,
    newlyQualifying,
    improvedJobs: improvedJobs.sort((a, b) => (b.after - b.before) - (a.after - a.before)).slice(0, 12),
    selectedSkills: extraSkills
  };
}
