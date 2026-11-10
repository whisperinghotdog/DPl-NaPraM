import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const TEST_DB_DIR = path.resolve(__dirname, "../../prisma/test-dbs");
export const TEMPLATE_DB = path.join(TEST_DB_DIR, "template.db");

/** Erzeugt einmal pro Testlauf eine leere, migrierte SQLite-Datenbank als Kopiervorlage. */
export default function setup(): void {
  fs.mkdirSync(TEST_DB_DIR, { recursive: true });
  for (const file of fs.readdirSync(TEST_DB_DIR)) fs.unlinkSync(path.join(TEST_DB_DIR, file));
  execFileSync(path.resolve(__dirname, "../../node_modules/.bin/prisma"), ["migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: `file:${TEMPLATE_DB}` },
    stdio: "pipe",
  });
}
