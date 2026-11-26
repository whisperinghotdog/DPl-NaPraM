/**
 * Prüft die Lager-App-Schnittstelle gegen einen laufenden Server mit Demo-Daten.
 *   NAPSTOCK_API_KEY=<Schlüssel> npm start        (in einem Terminal, nach npm run db:reset && npm run build)
 *   NAPSTOCK_API_KEY=<Schlüssel> npm run test:napstock
 * Optional: BASE_URL (Standard http://localhost:3000).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000") + "/api/integration/napstock/v1";
const KEY = process.env.NAPSTOCK_API_KEY ?? "";
const auth = { Authorization: `Bearer ${KEY}` };
const DEMO = { email: "k.albers@napram.local", password: "demo1234" };

const get = (path: string, headers: Record<string, string> = auth) => fetch(BASE + path, { headers });
const login = (body: unknown, headers: Record<string, string> = auth) =>
  fetch(BASE + "/anmeldung", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("Schlüssel ist gesetzt", () => assert.ok(KEY.length >= 32, "NAPSTOCK_API_KEY (mind. 32 Zeichen) für den Test setzen"));

test("ohne oder mit falschem Schlüssel: 401 auf allen Routen", async () => {
  for (const headers of [{}, { Authorization: "Bearer falsch" }, { Authorization: `Bearer ${KEY}x` }] as Record<string, string>[]) {
    assert.equal((await get("/stammdaten", headers)).status, 401);
    assert.equal((await get("/einteilung", headers)).status, 401);
    assert.equal((await get("/sitzung", headers)).status, 401);
    assert.equal((await login(DEMO, headers)).status, 401);
  }
});

test("Dienstplan-Sitzung ersetzt den Schlüssel nicht", async () => {
  assert.equal((await get("/stammdaten", { Cookie: "napram-session=irgendwas" })).status, 401);
});

test("Stammdaten: Standorte und Mitarbeitende ohne sensible Felder", async () => {
  const res = await get("/stammdaten");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const data = await res.json();
  assert.ok(data.locations.length >= 2 && data.staff.length >= 8);
  assert.deepEqual(Object.keys(data.locations[0]).sort(), ["code", "id", "name"]);
  assert.deepEqual(Object.keys(data.staff[0]).sort(), ["id", "name", "primaryLocationCode", "professionGroup", "role"]);
  assert.ok(!JSON.stringify(data).match(/@|passwordHash|permissions/), "keine E-Mail, Hashes oder Rechte");
});

test("Einteilung heute: nur veröffentlichter Plan, Personen je Standort", async () => {
  const res = await get("/einteilung");
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.match(data.date, /^\d{4}-\d{2}-\d{2}$/);
  const staffIds = new Set((await (await get("/stammdaten")).json()).staff.map((s: { id: string }) => s.id));
  for (const loc of data.locations) {
    for (const s of loc.shifts) {
      assert.ok(staffIds.has(s.userId), "eingeteilte Person ist in den Stammdaten");
      assert.ok(new Date(s.shiftEnd) > new Date(s.shiftStart));
    }
  }
  const weekday = new Date(`${data.date}T00:00:00Z`).getUTCDay();
  if (weekday >= 1 && weekday <= 5) {
    assert.ok(data.published?.label, "Demo-Woche hat eine Veröffentlichung");
    assert.ok(data.locations.some((l: { shifts: unknown[] }) => l.shifts.length > 0), "an einem Demo-Werktag ist jemand eingeteilt");
  }
});

test("Einteilung: Woche ohne Veröffentlichung liefert published = null und keine Dienste", async () => {
  const data = await (await get("/einteilung?date=2031-01-06")).json();
  assert.equal(data.published, null);
  assert.ok(data.locations.every((l: { shifts: unknown[] }) => l.shifts.length === 0));
});

test("Einteilung: ungültiges Datum wird abgelehnt", async () => {
  assert.equal((await get("/einteilung?date=morgen")).status, 400);
  assert.equal((await get("/einteilung?date=2026-13-45")).status, 400);
});

test("Anmeldung: falsche Daten 401, richtige liefern Token; Sitzung prüfbar", async () => {
  assert.equal((await login({ email: DEMO.email, password: "falsch" })).status, 401);
  assert.equal((await login({ email: "niemand@napram.local", password: DEMO.password })).status, 401);
  assert.equal((await login({ email: DEMO.email })).status, 400);

  const res = await login(DEMO);
  assert.equal(res.status, 200);
  const { token, user, expiresAt } = await res.json();
  assert.equal(user.name, "Katrin Albers");
  assert.ok(new Date(expiresAt) > new Date());

  const ok = await get("/sitzung", { ...auth, "X-NapStock-Session": token });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).user.id, user.id);

  // verändertes Token, fehlendes Token
  const [payload, sig] = token.split(".");
  const flipped = sig.slice(0, -1) + (sig.endsWith("A") ? "B" : "A");
  assert.equal((await get("/sitzung", { ...auth, "X-NapStock-Session": `${payload}.${flipped}` })).status, 401);
  assert.equal((await get("/sitzung")).status, 401);

  // Das Lager-Token ist keine Dienstplan-Sitzung
  const page = await fetch(BASE.replace("/api/integration/napstock/v1", "/api/access"), { headers: { Cookie: `napram-session=${token}` } });
  assert.equal((await page.json()).permissions, null);
});

test("Anmelde-Bremse: nach 5 Fehlversuchen 429, auch mit richtigem Passwort", async () => {
  const email = "l.hofmann@napram.local";
  for (let i = 0; i < 5; i++) assert.equal((await login({ email, password: "falsch" })).status, 401);
  const blocked = await login({ email, password: DEMO.password });
  assert.equal(blocked.status, 429);
  assert.ok((await blocked.json()).retryAfterSeconds > 0);
});
