import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { parseSkills, rank, ROLE_FAMILIES, simulate, SKILLS } from "./scoring.js";
import { seed } from "./seed.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");
const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/scoring.js", ["../scoring.js", "text/javascript; charset=utf-8"]],
  ["/seed.js", ["../seed.js", "text/javascript; charset=utf-8"]]
]);
const ALLOWED_MODES = ["", "Remote", "Hybrid", "On-site"];
const ALLOWED_CITIES = ["", "Bengaluru", "Hyderabad", "Pune", "Chennai", "Gurugram", "Noida"];

export function initialiseDatabase(databasePath = path.join(ROOT, "hiring-pulse.db")) {
  const db = new DatabaseSync(databasePath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, initials TEXT NOT NULL, verified INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL, title TEXT NOT NULL, role TEXT NOT NULL,
      hours INTEGER NOT NULL, req TEXT NOT NULL, city TEXT NOT NULL, mode TEXT NOT NULL,
      years INTEGER NOT NULL, open INTEGER NOT NULL, source TEXT NOT NULL,
      FOREIGN KEY(company_id) REFERENCES companies(id)
    );
    CREATE INDEX IF NOT EXISTS company_hours ON jobs(company_id, hours);
    CREATE VIEW IF NOT EXISTS eligible AS
      SELECT j.* FROM jobs j JOIN companies c ON c.id = j.company_id
      WHERE c.verified = 1 AND j.years <= 1;
  `);
  const count = db.prepare("SELECT COUNT(*) AS count FROM companies").get().count;
  if (count === 0) {
    const data = seed();
    const addCompany = db.prepare("INSERT INTO companies VALUES (?, ?, ?, ?)");
    const addJob = db.prepare("INSERT INTO jobs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    db.exec("BEGIN");
    try {
      data.companies.forEach(c => addCompany.run(c.id, c.name, c.initials, c.verified ? 1 : 0));
      data.jobs.forEach(j => addJob.run(
        j.id, j.companyId, j.title, j.role, j.hours, JSON.stringify(j.req), j.city,
        j.mode, j.years, j.open ? 1 : 0, j.source
      ));
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  return db;
}

function dataFromDatabase(db) {
  const companies = db.prepare("SELECT id, name, initials, verified FROM companies").all()
    .map(c => ({ ...c, verified: Boolean(c.verified) }));
  const jobs = db.prepare(`
    SELECT id, company_id, title, role, hours, req, city, mode, years, open, source
    FROM jobs
  `).all().map(j => ({
    id: j.id, companyId: j.company_id, title: j.title, role: j.role, hours: j.hours,
    req: JSON.parse(j.req), city: j.city, mode: j.mode, years: j.years,
    open: Boolean(j.open), source: j.source
  }));
  return { companies, jobs };
}

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

function parseProfile(url) {
  const mode = url.searchParams.get("mode") || "";
  const city = url.searchParams.get("city") || "";
  const role = url.searchParams.get("role") || "";
  const fresherValue = url.searchParams.get("fresher") || "false";
  if (!ALLOWED_MODES.includes(mode)) throw new RangeError("invalid mode");
  if (!ALLOWED_CITIES.includes(city)) throw new RangeError("invalid city");
  if (role && !ROLE_FAMILIES.includes(role)) throw new RangeError("invalid role");
  if (!['true', 'false'].includes(fresherValue)) throw new RangeError("invalid fresher value");
  return {
    skills: parseSkills(url.searchParams.has("skills") ? url.searchParams.get("skills") : undefined),
    mode,
    city,
    role,
    fresherOnly: fresherValue === "true"
  };
}

export function createServer({ databasePath } = {}) {
  const db = initialiseDatabase(databasePath);
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (request.method !== "GET") return json(response, 405, { error: "Unsupported method" });

      if (url.pathname === "/api/recommendations") {
        const profile = parseProfile(url);
        const sort = url.searchParams.get("sort") === "score" ? "score" : "priority";
        const data = dataFromDatabase(db);
        return json(response, 200, { profile, companies: rank(data.companies, data.jobs, profile, sort), skills: SKILLS });
      }
      if (url.pathname === "/api/skill-gaps") {
        const profile = parseProfile(url);
        const extra = parseSkills(url.searchParams.get("extra") || "");
        const data = dataFromDatabase(db);
        return json(response, 200, simulate(data.companies, data.jobs, profile, extra));
      }
      if (url.pathname === "/api/snapshot") {
        return json(response, 200, dataFromDatabase(db));
      }
      if (url.pathname === "/api/health") {
        return json(response, 200, { status: "ok", service: "hiring-pulse" });
      }
      if (url.pathname.startsWith("/api/")) return json(response, 404, { error: "Unknown API route" });

      const staticFile = STATIC_FILES.get(url.pathname);
      if (!staticFile) return json(response, 404, { error: "Not found" });
      const [file, contentType] = staticFile;
      const body = await readFile(path.resolve(PUBLIC, file));
      response.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": url.pathname === "/" ? "no-cache" : "public, max-age=300",
        "X-Content-Type-Options": "nosniff"
      });
      response.end(body);
    } catch (error) {
      if (error instanceof RangeError) return json(response, 400, { error: error.message });
      console.error(error);
      return json(response, 500, { error: "Server or database failure" });
    }
  });
  server.on("close", () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(port, () => console.log(`Hiring Pulse running at http://localhost:${port}`));
}
