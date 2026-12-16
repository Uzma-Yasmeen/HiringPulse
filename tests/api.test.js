import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "../server.js";

let server;
let origin;

before(async () => {
  server = createServer({ databasePath: ":memory:" });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await once(server, "close");
});

test("recommendations endpoint returns ranked evidence", async () => {
  const response = await fetch(`${origin}/api/recommendations?skills=0,1,2&mode=Remote`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.companies.length > 0);
  assert.ok(body.companies[0].parts.skill >= 0);
  assert.ok(Array.isArray(body.companies[0].weekly));
});

test("invalid filters, unknown routes and unsupported methods are distinct", async () => {
  const invalid = await fetch(`${origin}/api/recommendations?skills=99`);
  const missing = await fetch(`${origin}/api/not-real`);
  const method = await fetch(`${origin}/api/recommendations`, { method: "POST" });
  assert.equal(invalid.status, 400);
  assert.equal(missing.status, 404);
  assert.equal(method.status, 405);
});
