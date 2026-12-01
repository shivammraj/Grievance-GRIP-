import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { escapeCsvCell } from "../src/lib/csv.ts";

const ROOT_DIR = path.resolve(process.cwd(), "..");
const DATA_DIR = path.join(ROOT_DIR, "data");

test("complaints_clean.csv excludes raw PII columns and phone numbers", () => {
  const csvPath = path.join(DATA_DIR, "complaints_clean.csv");
  const content = fs.readFileSync(csvPath, "utf-8");
  const [headerLine, ...rows] = content.trim().split(/\r?\n/);
  const headers = headerLine.split(",");

  assert.ok(!headers.includes("citizen_id"), "raw citizen_id must not be in complaints_clean.csv");
  assert.ok(!headers.includes("lat"), "raw lat must not be in complaints_clean.csv");
  assert.ok(!headers.includes("lng"), "raw lng must not be in complaints_clean.csv");
  assert.ok(headers.includes("grid_cell_id"), "grid_cell_id must be present");
  assert.ok(headers.includes("citizen_hash"), "citizen_hash must be present");

  const phoneRe = /\b[6-9]\d{4}[\s-]?\d{5}\b/;
  for (const row of rows.slice(0, 200)) {
    assert.ok(!phoneRe.test(row), `Unredacted phone found in cleaned row: ${row.slice(0, 80)}`);
  }
});

test("clusters.json and hypotheses.json contain valid structured records", () => {
  const clusters = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "clusters.json"), "utf-8"));
  const hypotheses = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "hypotheses.json"), "utf-8"));

  assert.ok(Array.isArray(clusters) && clusters.length > 0, "clusters.json should be non-empty");
  assert.ok(Array.isArray(hypotheses) && hypotheses.length > 0, "hypotheses.json should be non-empty");

  for (const c of clusters.slice(0, 20)) {
    assert.ok(c.id.startsWith("CL-"), `Invalid cluster id: ${c.id}`);
    assert.ok(c.risk_score >= 0 && c.risk_score <= 100, `Risk score out of range: ${c.risk_score}`);
  }

  for (const h of hypotheses.slice(0, 20)) {
    assert.ok(h.supporting_count <= h.total_count, "supporting_count must not exceed total_count");
  }
});

test("i18n.ts has matching keys for en and hi dictionaries", () => {
  const i18nSrc = fs.readFileSync(path.join(process.cwd(), "src", "lib", "i18n.ts"), "utf-8");
  const enMatch = i18nSrc.match(/en:\s*\{([\s\S]*?)\n\s*\},\s*\n\s*hi:/);
  const hiMatch = i18nSrc.match(/hi:\s*\{([\s\S]*?)\n\s*\},\s*\n\}/);
  assert.ok(enMatch && hiMatch, "Could not locate en and hi dictionaries in i18n.ts");

  const extractKeys = (block) =>
    [...block.matchAll(/^\s*([a-zA-Z0-9_]+):/gm)].map((m) => m[1]);

  const enKeys = new Set(extractKeys(enMatch[1]));
  const hiKeys = new Set(extractKeys(hiMatch[1]));
  for (const k of enKeys) {
    assert.ok(hiKeys.has(k), `Missing Hindi translation key: ${k}`);
  }
});

test("taxonomy.json, settings.json, and interventions_seed.json satisfy schema invariants", () => {
  const taxonomy = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "taxonomy.json"), "utf-8"));
  const settings = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "settings.json"), "utf-8"));
  const interventions = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "interventions_seed.json"), "utf-8")
  );

  const cats = Object.keys(taxonomy.categories || {});
  for (const expected of ["Garbage", "Water", "Drainage", "Streetlight"]) {
    assert.ok(cats.includes(expected), `Missing category in taxonomy: ${expected}`);
  }

  assert.ok(
    settings.similarity_threshold >= 0.5 && settings.similarity_threshold <= 0.95,
    "similarity_threshold out of bounds"
  );
  assert.ok(
    settings.duplicate_threshold >= 0.8 && settings.duplicate_threshold <= 0.99,
    "duplicate_threshold out of bounds"
  );
  assert.ok(settings.repeat_window_days >= 7 && settings.repeat_window_days <= 60);
  assert.ok(Array.isArray(interventions) && interventions.length > 0);
});

test("API routes do not expose raw citizen_id or unredacted PII fields", () => {
  const overviewRoute = fs.readFileSync(
    path.join(process.cwd(), "src", "app", "api", "overview", "route.ts"),
    "utf-8"
  );
  assert.ok(!overviewRoute.includes("citizen_id"), "overview route must not reference raw citizen_id");
  assert.ok(!overviewRoute.includes("phone"), "overview route must not reference raw phone");
});

test("escapeCsvCell neutralizes CSV formula injection and quotes special characters", () => {
  assert.equal(escapeCsvCell("=CMD()"), "'=CMD()");
  assert.equal(escapeCsvCell("+SUM(A1)"), "'+SUM(A1)");
  assert.equal(escapeCsvCell("-1+1"), "'-1+1");
  assert.equal(escapeCsvCell("@alert"), "'@alert");
  assert.equal(escapeCsvCell('Ward 12, "Main"'), '"Ward 12, ""Main"""');
  assert.equal(escapeCsvCell(null), "");
});

test("security headers, upload row limit, and skip-link accessibility are configured", () => {
  const nextCfg = fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf-8");
  assert.ok(nextCfg.includes("X-Content-Type-Options"));
  assert.ok(nextCfg.includes("X-Frame-Options"));
  assert.ok(nextCfg.includes("Referrer-Policy"));

  const uploadRoute = fs.readFileSync(
    path.join(process.cwd(), "src", "app", "api", "upload", "route.ts"),
    "utf-8"
  );
  assert.ok(uploadRoute.includes("5000"), "upload route should enforce row limit");

  const appShell = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "AppShell.tsx"),
    "utf-8"
  );
  assert.ok(appShell.includes('href="#main-content"'), "AppShell should include skip-to-content link");
});
