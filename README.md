# Hiring Pulse

I made this after noticing that finding jobs is only one part of the problem. When there are too many decent openings, it is still hard to know which one is worth applying to first.

Hiring Pulse compares skill fit, how recent the roles are and whether a company seems to be hiring faster. The design follows some of InternDoor's visual language because this started as a product idea for them, but it is still an independent project.

Everything in the demo is simulated. It does not connect to InternDoor or scrape their listings.

## Run

Live Demo Link : [hiring-pulse.onrender.com](https://hiring-pulse.onrender.com/)

Node 24 is recommended because the project uses the built-in `node:sqlite` module.

```bash
npm test
npm start
```

Open <http://localhost:3000>.

## What it does

1. Choose a role, location, mode and known skills.
2. Review up to three "Apply first" recommendations.
3. Open an employer to inspect the evidence and matching roles.
4. Simulate one or more missing skills without changing the profile.
5. Track individual roles through Saved, Applied, Interview, Offer or Rejected.

## Project structure

- `public/` — accessible, responsive interface with local persistence and offline fallback.
- `server.js` — Node HTTP server, input validation, static delivery and API routes.
- `scoring.js` — shared explainable ranking and skill-gap simulation.
- `seed.js` — deterministic fixture data: 24 companies, 245 postings and 196 open roles.
- `tests/` — scoring, simulation, API and validation coverage.

This is only a concept project. InternDoor has not endorsed or integrated it.
