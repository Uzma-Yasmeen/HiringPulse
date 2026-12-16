import { rank, ROLE_FAMILIES, simulate, SKILLS } from "/scoring.js";
import { seed } from "/seed.js";

const STORAGE_KEY = "hiring-pulse-v6";
const STAGES = ["Saved", "Applied", "Interview", "Offer", "Rejected"];
const SAMPLE_SKILLS = [0, 1, 2, 3, 4, 5];
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; }
  catch { return {}; }
})();

const state = {
  view: "explore",
  profile: { skills: saved.profile?.skills || SAMPLE_SKILLS, role: "", city: "", mode: "", fresherOnly: false },
  companies: [],
  selectedCompanyId: null,
  simulationSkills: [],
  tracked: saved.tracked || {},
  bookmarks: saved.bookmarks || [],
  trackerStage: "All",
  revision: 0,
  snapshot: null
};

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    profile: { skills: state.profile.skills },
    tracked: state.tracked,
    bookmarks: state.bookmarks
  }));
}

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("show"), 2400);
}

function navigate(view) {
  state.view = view;
  $$(".view").forEach(element => element.classList.toggle("active", element.dataset.view === view));
  $$("[data-nav]").forEach(element => element.classList.toggle("active", element.dataset.nav === view));
  $("header nav").classList.remove("open");
  $("#menuButton").setAttribute("aria-expanded", "false");
  if (view === "tracker") renderTracker();
  if (view === "profile") renderProfile();
  if (view === "gaps") renderSimulationSkills();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function queryString(extra = {}) {
  const values = {
    skills: state.profile.skills.join(","),
    role: state.profile.role,
    city: state.profile.city,
    mode: state.profile.mode,
    fresher: String(state.profile.fresherOnly),
    ...extra
  };
  return new URLSearchParams(values).toString();
}

async function getSnapshot() {
  if (state.snapshot) return state.snapshot;
  try {
    const response = await fetch("/api/snapshot");
    if (!response.ok) throw new Error("Snapshot failed");
    state.snapshot = await response.json();
  } catch {
    state.snapshot = seed();
  }
  return state.snapshot;
}

async function loadRecommendations({ scroll = false, silent = false } = {}) {
  const revision = ++state.revision;
  if (!silent) {
    $("#recommendButton").disabled = true;
    $("#recommendButton").textContent = "Updating recommendations…";
  }
  let companies;
  try {
    const response = await fetch(`/api/recommendations?${queryString({ sort: $("#sortFilter").value })}`);
    if (!response.ok) throw new Error("Recommendation request failed");
    const payload = await response.json();
    companies = payload.companies;
    $("#offlineNotice").classList.add("hidden");
  } catch {
    const data = seed();
    companies = rank(data.companies, data.jobs, state.profile, $("#sortFilter").value);
    state.snapshot = data;
    $("#offlineNotice").classList.remove("hidden");
  }
  if (revision !== state.revision) return;
  state.companies = companies;
  if (!companies.some(c => c.id === state.selectedCompanyId)) state.selectedCompanyId = companies[0]?.id || null;
  renderRecommendations();
  if (!silent) {
    $("#recommendButton").disabled = false;
    $("#recommendButton").textContent = "Show where to apply first";
  }
  if (scroll) {
    $("#resultsTitle").scrollIntoView({ behavior: "smooth", block: "start" });
    toast("Recommendations updated");
  }
}

function showInstantRecommendations() {
  const data = seed();
  state.snapshot = data;
  state.companies = rank(data.companies, data.jobs, state.profile, $("#sortFilter").value);
  state.selectedCompanyId = state.companies[0]?.id || null;
  renderRecommendations();
}

function renderRecommendations() {
  const applyFirst = state.companies.filter(company => company.quadrant === "Apply first").slice(0, 3);
  const fallback = state.companies.slice(0, 3);
  const top = applyFirst.length ? applyFirst : fallback;
  $("#resultSummary").textContent = `${state.companies.length} employers match these filters. Scores explain priority—not the probability of an offer.`;
  $("#recommendationStrip").innerHTML = top.map((company, index) => `
    <button class="recommendation" data-company="${company.id}">
      <span class="rank">${index + 1} / ${company.quadrant}</span>
      <strong>${company.name}</strong>
      <span>${company.skillFit}% skill fit · ${company.compatibleRoles} compatible roles · ${company.confidence}</span>
    </button>
  `).join("");
  $("#companyList").innerHTML = state.companies.map(company => `
    <button class="company-card ${company.id === state.selectedCompanyId ? "active" : ""}" data-company="${company.id}" aria-pressed="${company.id === state.selectedCompanyId}">
      <span class="company-logo">${company.initials}</span>
      <span class="company-main">
        <h3>${company.name}</h3>
        <p>${company.jobs[0]?.title || "Engineering roles"}</p>
        <span class="meta-row">
          <span class="chip good">${company.quadrant}</span>
          <span class="chip">${company.compatibleRoles} roles</span>
          <span class="chip">${company.freshMatches} fresh matches</span>
        </span>
      </span>
      <span class="score"><strong>${company.score}</strong><span>priority score</span></span>
    </button>
  `).join("") || `<div class="empty-tracker"><h2>No compatible employers</h2><p>Broaden the role, city or work-mode filters and try again.</p></div>`;
  bindCompanyButtons();
  renderDetail();
}

function bindCompanyButtons() {
  $$('[data-company]').forEach(button => button.addEventListener("click", () => {
    state.selectedCompanyId = Number(button.dataset.company);
    $$(".company-card").forEach(card => {
      const active = Number(card.dataset.company) === state.selectedCompanyId;
      card.classList.toggle("active", active);
      card.setAttribute("aria-pressed", String(active));
    });
    renderDetail();
    if (window.innerWidth < 901) $("#detailPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  }));
}

function formatAge(hours) {
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function renderDetail() {
  const company = state.companies.find(item => item.id === state.selectedCompanyId);
  if (!company) {
    $("#detailPanel").innerHTML = `<div class="detail-empty"><span class="pulse-orbit"></span><h2>Pick an employer</h2><p>See the roles and evidence behind its recommendation.</p></div>`;
    return;
  }
  const bookmarked = state.bookmarks.includes(company.id);
  const maxWeek = Math.max(...company.weekly, 1);
  const scoreMax = { skill: 30, momentum: 25, freshness: 20, fresher: 15, location: 10 };
  const labels = { skill: "Skill match", momentum: "Momentum", freshness: "Freshness", fresher: "Fresher fit", location: "Location" };
  $("#detailPanel").innerHTML = `
    <div class="detail-header">
      <div class="detail-title-row">
        <div class="detail-company"><span class="company-logo">${company.initials}</span><div><h2>${company.name}</h2><p>${company.quadrant} · ${company.confidence}</p></div></div>
        <span class="score"><strong>${company.score}</strong><span>priority score</span></span>
      </div>
      <div class="detail-actions">
        <button class="button primary" id="viewTopRole">View best role</button>
        <button class="button secondary" id="bookmarkCompany">${bookmarked ? "Watching company" : "Watch company"}</button>
      </div>
    </div>
    <div class="detail-body">
      <div class="signal-grid">
        <div class="signal"><strong>${company.skillFit}%</strong><span>average fit across strongest roles</span></div>
        <div class="signal"><strong>${company.growth === null ? "—" : `${company.growth > 0 ? "+" : ""}${company.growth}%`}</strong><span>weekly posting change</span></div>
        <div class="signal"><strong>${company.freshMatches}</strong><span>fresh matching roles</span></div>
      </div>
      <div class="section-title"><h3>Recent hiring activity</h3><span>Oldest week → now</span></div>
      <div class="weeks">${company.weekly.map((count, index) => `<div class="week"><i style="height:${Math.max(5, count / maxWeek * 58)}px"></i><span>${index === 3 ? "Now" : `W${index + 1}`} · ${count}</span></div>`).join("")}</div>
      <div class="section-title"><h3>Why this ranks here</h3><span>Explainable weighted score</span></div>
      <div class="score-bars">${Object.entries(company.parts).map(([key, value]) => `<div class="score-bar"><span>${labels[key]}</span><div class="bar-track"><div class="bar-fill" style="width:${value / scoreMax[key] * 100}%"></div></div><strong>${value}</strong></div>`).join("")}</div>
      <div class="section-title"><h3>Matching openings</h3><span>${company.jobs.length} compatible</span></div>
      <div class="job-list">${company.jobs.slice(0, 4).map(job => {
        const tracked = state.tracked[job.id];
        return `<div class="job-row"><div><h4>${job.title}</h4><p>${job.city} · ${job.mode} · ${Math.round(job.overlap * 100)}% match · ${formatAge(job.hours)}</p></div><button class="mini-button ${tracked ? "active" : ""}" data-track="${job.id}">${tracked ? tracked.stage : "Track role"}</button></div>`;
      }).join("")}</div>
    </div>
  `;
  $("#bookmarkCompany").addEventListener("click", () => toggleBookmark(company.id));
  $("#viewTopRole").addEventListener("click", () => $(".job-row")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  $$('[data-track]').forEach(button => button.addEventListener("click", () => trackJob(company, Number(button.dataset.track))));
}

function toggleBookmark(companyId) {
  const index = state.bookmarks.indexOf(companyId);
  if (index >= 0) state.bookmarks.splice(index, 1);
  else state.bookmarks.push(companyId);
  persist();
  renderDetail();
  toast(index >= 0 ? "Company removed from watchlist" : "Company added to watchlist");
}

function trackJob(company, jobId) {
  const job = company.jobs.find(item => item.id === jobId);
  if (!job) return;
  if (state.tracked[jobId]) {
    toast(`Already tracked as ${state.tracked[jobId].stage}`);
    return;
  }
  state.tracked[jobId] = {
    jobId, companyId: company.id, companyName: company.name, initials: company.initials,
    title: job.title, city: job.city, mode: job.mode, stage: "Saved", addedAt: Date.now()
  };
  persist();
  renderDetail();
  toast("Role saved to your tracker");
}

function renderSkillButtons(container, selected, onToggle, disabled = []) {
  container.innerHTML = SKILLS.map((skill, id) => `
    <button class="skill-button ${selected.includes(id) ? "selected" : ""}" data-skill="${id}" ${disabled.includes(id) ? "disabled title=\"Already in your profile\"" : ""}>${skill}</button>
  `).join("");
  container.querySelectorAll("[data-skill]").forEach(button => button.addEventListener("click", () => onToggle(Number(button.dataset.skill))));
}

function renderSimulationSkills() {
  state.simulationSkills = state.simulationSkills.filter(id => !state.profile.skills.includes(id));
  const known = state.profile.skills.map(id => `<span class="skill-button locked">${SKILLS[id]} <small>✓</small></span>`).join("");
  const available = SKILLS.map((skill, id) => ({ skill, id })).filter(item => !state.profile.skills.includes(item.id));
  $("#simulationSkills").innerHTML = `
    <div class="skill-group">
      <p class="skill-group-label"><span>Already in your profile</span><small>These do not need to be simulated</small></p>
      <div class="skill-cloud">${known || `<span class="chip">No skills saved yet</span>`}</div>
    </div>
    <div class="skill-group">
      <p class="skill-group-label"><span>Skills you can simulate</span><small>Pick one or more</small></p>
      <div class="skill-cloud">${available.map(({ skill, id }) => `<button class="skill-button ${state.simulationSkills.includes(id) ? "selected" : ""}" data-sim-skill="${id}">${skill}</button>`).join("")}</div>
    </div>
  `;
  $$('[data-sim-skill]').forEach(button => button.addEventListener("click", () => {
    const id = Number(button.dataset.simSkill);
    const index = state.simulationSkills.indexOf(id);
    if (index >= 0) state.simulationSkills.splice(index, 1);
    else state.simulationSkills.push(id);
    renderSimulationSkills();
  }));
}

async function runSimulation() {
  if (!state.simulationSkills.length) return toast("Choose at least one new skill");
  let result;
  try {
    const response = await fetch(`/api/skill-gaps?${queryString({ extra: state.simulationSkills.join(",") })}`);
    if (!response.ok) throw new Error("Simulation failed");
    result = await response.json();
  } catch {
    const data = seed();
    result = simulate(data.companies, data.jobs, state.profile, state.simulationSkills);
  }
  $("#simulationResult").innerHTML = `
    <p class="eyebrow"><span>Scenario result</span> / ${state.simulationSkills.map(id => SKILLS[id]).join(" + ")}</p>
    <h2>${result.newlyComplete ? `${result.newlyComplete} new complete ${result.newlyComplete === 1 ? "match" : "matches"}` : "Stronger coverage, no new complete match"}</h2>
    <div class="simulation-metrics">
      <div class="metric"><strong>${result.potentialFull}</strong><span>full matches after</span></div>
      <div class="metric"><strong>+${result.newlyComplete}</strong><span>newly complete</span></div>
      <div class="metric"><strong>+${result.newlyQualifying}</strong><span>crossing 50% fit</span></div>
    </div>
    <div class="section-title"><h3>Roles that improve most</h3><button class="text-button" id="applySimulatedSkills">Add these skills to profile</button></div>
    <div class="improvement-list">${result.improvedJobs.slice(0, 5).map(job => `<div class="improvement"><strong>${job.title}</strong><span>${Math.round(job.before * 100)}% → ${Math.round(job.after * 100)}% skill coverage</span></div>`).join("") || `<p>No compatible role improves under the current filters.</p>`}</div>
  `;
  $("#applySimulatedSkills").addEventListener("click", () => {
    state.profile.skills = [...new Set([...state.profile.skills, ...state.simulationSkills])];
    state.simulationSkills = [];
    persist();
    renderSimulationSkills();
    renderProfile();
    toast("Skills added to your profile");
  });
}

function renderTracker() {
  const tracked = Object.values(state.tracked).sort((a, b) => b.addedAt - a.addedAt);
  $("#trackedCount").textContent = tracked.length;
  const availableStages = ["All", ...STAGES.filter(stage => tracked.some(item => item.stage === stage))];
  if (!availableStages.includes(state.trackerStage)) state.trackerStage = "All";
  $("#stageTabs").innerHTML = availableStages.map(stage => `<button class="stage-tab ${state.trackerStage === stage ? "active" : ""}" data-stage="${stage}">${stage}${stage === "All" ? ` · ${tracked.length}` : ` · ${tracked.filter(item => item.stage === stage).length}`}</button>`).join("");
  $$('[data-stage]').forEach(button => button.addEventListener("click", () => { state.trackerStage = button.dataset.stage; renderTracker(); }));
  const visible = state.trackerStage === "All" ? tracked : tracked.filter(item => item.stage === state.trackerStage);
  $("#trackerList").innerHTML = visible.length ? visible.map(item => `
    <article class="tracked-card">
      <span class="company-logo">${item.initials}</span>
      <div><h3>${item.title}</h3><p>${item.companyName} · ${item.city} · ${item.mode}</p></div>
      <select class="stage-select" data-stage-job="${item.jobId}" aria-label="Application stage for ${item.title}">${STAGES.map(stage => `<option ${stage === item.stage ? "selected" : ""}>${stage}</option>`).join("")}</select>
    </article>
  `).join("") : `
    <div class="empty-tracker"><span class="pulse-orbit small" style="margin:auto"></span><h2>${tracked.length ? "Nothing in this stage" : "No tracked roles yet"}</h2><p>${tracked.length ? "Choose another stage to see your applications." : "Open an employer recommendation and select Track role on an individual opening."}</p>${tracked.length ? "" : `<button class="button primary" id="exploreFromTracker">Explore recommendations</button>`}</div>
  `;
  $$('[data-stage-job]').forEach(select => select.addEventListener("change", () => {
    state.tracked[select.dataset.stageJob].stage = select.value;
    persist(); renderTracker(); toast(`Moved to ${select.value}`);
  }));
  $("#exploreFromTracker")?.addEventListener("click", () => navigate("explore"));
}

function renderProfile() {
  renderSkillButtons($("#profileSkills"), state.profile.skills, id => {
    const index = state.profile.skills.indexOf(id);
    if (index >= 0) state.profile.skills.splice(index, 1);
    else state.profile.skills.push(id);
    state.profile.skills.sort((a, b) => a - b);
    renderProfile();
  });
  $("#skillCount").textContent = `${state.profile.skills.length} selected`;
  $("#profileHeadline").textContent = state.profile.skills.length >= 8 ? "Broad engineering profile" : state.profile.skills.length >= 4 ? "Focused starter profile" : "Early skill profile";
  $("#profileDescription").textContent = state.profile.skills.length ? `${state.profile.skills.map(id => SKILLS[id]).join(", ")}.` : "No skills selected yet.";
}

function syncFilters() {
  state.profile.role = $("#roleFilter").value;
  state.profile.city = $("#cityFilter").value;
  state.profile.mode = $("#modeFilter").value;
  state.profile.fresherOnly = $("#fresherFilter").checked;
}

function initialise() {
  $("#roleFilter").insertAdjacentHTML("beforeend", ROLE_FAMILIES.map(role => `<option>${role}</option>`).join(""));
  $$("[data-nav]").forEach(button => button.addEventListener("click", event => { event.preventDefault(); navigate(button.dataset.nav); }));
  $("#menuButton").addEventListener("click", () => {
    const open = $("header nav").classList.toggle("open");
    $("#menuButton").setAttribute("aria-expanded", String(open));
  });
  $("#recommendButton").addEventListener("click", () => { syncFilters(); loadRecommendations({ scroll: true }); });
  ["roleFilter", "cityFilter", "modeFilter", "sortFilter", "fresherFilter"].forEach(id => $("#" + id).addEventListener("change", () => {
    $("#recommendButton").textContent = "Apply these filters";
  }));
  $("#runSimulation").addEventListener("click", runSimulation);
  $("#clearSimulation").addEventListener("click", () => { state.simulationSkills = []; renderSimulationSkills(); });
  $("#saveProfile").addEventListener("click", () => { persist(); toast("Profile saved in this browser"); loadRecommendations(); });
  $("#resetProfile").addEventListener("click", () => { state.profile.skills = [...SAMPLE_SKILLS]; persist(); renderProfile(); toast("Sample profile restored"); });
  renderSimulationSkills();
  renderProfile();
  renderTracker();
  showInstantRecommendations();
  loadRecommendations({ silent: true });
}

initialise();
