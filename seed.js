import { ROLE_FAMILIES } from "./scoring.js";

const COMPANY_NAMES = [
  "Kitegrid", "Northstar Labs", "DevSpring", "Orbitware", "Peakbyte", "Cobalt Systems",
  "Greenline Tech", "NeuralForge", "CloudCrest", "PixelRiver", "DataLoom", "BrightStack",
  "Loopworks", "Vertex Labs", "Quantleaf", "Ironwood AI", "CodeHarbor", "NovaMesh",
  "TestPilot", "BlueCircuit", "EmberCloud", "SignalNest", "CoreMint", "Atlas Logic"
];

const CITIES = ["Bengaluru", "Hyderabad", "Pune", "Chennai", "Gurugram", "Noida"];
const MODES = ["On-site", "Hybrid", "Remote"];
const ROLE_TITLES = {
  "Software engineering": ["Software Engineer Intern", "Graduate Software Engineer", "SDE Intern"],
  Frontend: ["Frontend Intern", "UI Engineer Intern", "React Developer Intern"],
  Backend: ["Backend Intern", "Node.js Developer Intern", "API Engineer Intern"],
  "Data & AI": ["Data Analyst Intern", "ML Engineer Intern", "AI Research Intern"],
  DevOps: ["Cloud Intern", "DevOps Engineer Intern", "Platform Engineering Intern"],
  "QA & testing": ["QA Intern", "Software Test Engineer", "Automation Testing Intern"]
};
const ROLE_SKILLS = {
  "Software engineering": [0, 2, 3, 7, 14, 19],
  Frontend: [0, 4, 8, 9, 17, 19],
  Backend: [0, 1, 2, 10, 11, 12, 13, 18],
  "Data & AI": [2, 6, 12, 15, 16],
  DevOps: [3, 5, 11, 16, 18],
  "QA & testing": [0, 3, 7, 14, 19]
};

function initials(name) {
  return name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase();
}

export function seed() {
  const companies = COMPANY_NAMES.map((name, index) => ({
    id: index + 1,
    name,
    initials: initials(name),
    verified: index !== 22
  }));
  const jobs = [];

  for (let i = 0; i < 245; i += 1) {
    const companyId = (i % 24) + 1;
    const role = ROLE_FAMILIES[(Math.floor(i / 4) + companyId) % ROLE_FAMILIES.length];
    const pool = ROLE_SKILLS[role];
    const requirementCount = 3 + (i % 3);
    const req = [];
    for (let j = 0; j < requirementCount; j += 1) {
      const skill = pool[(i + j * 2 + companyId) % pool.length];
      if (!req.includes(skill)) req.push(skill);
    }
    let fallbackCursor = 0;
    while (req.length < requirementCount) {
      const skill = (i + fallbackCursor * 7) % 20;
      fallbackCursor += 1;
      if (!req.includes(skill)) req.push(skill);
    }

    const week = i % 4;
    const momentumBias = companyId <= 5 ? Math.max(0, 3 - week) * 12 : 0;
    const hours = Math.min(671, week * 168 + ((i * 29 + companyId * 7 + momentumBias) % 160));
    jobs.push({
      id: i + 1,
      companyId,
      title: ROLE_TITLES[role][i % 3],
      role,
      hours,
      req,
      city: CITIES[(Math.floor(i / 6) + companyId) % CITIES.length],
      mode: MODES[(Math.floor(i / 8) + companyId) % MODES.length],
      years: i % 4 === 0 ? 1 : 0,
      open: i % 5 !== 0,
      source: "Simulated employer careers page"
    });
  }
  return { companies, jobs };
}
