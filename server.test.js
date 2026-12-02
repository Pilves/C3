import assert from "node:assert/strict";
import { test } from "node:test";
import { byId, fold, search } from "./server.js";

const idsOf = (hits) => hits.map((hit) => hit.finding.id);

test("fold strips case and diacritics", () => {
  assert.equal(fold("ÖÖKULL"), "ookull");
});

test("search ignores diacritics and case", () => {
  assert.ok(search("ÖÖKULL").length > 0);
  assert.deepEqual(idsOf(search("ÖÖKULL")), idsOf(search("öökull")));
  assert.deepEqual(idsOf(search("öösel")), idsOf(search("oosel")));
});

test("search looks in notes", () => {
  const hits = search("ebakindel");
  assert.ok(hits.length > 0);
  assert.ok(hits.every((hit) => fold(hit.finding.notes).includes("ebakindel")));
});

test("search filters by type case-insensitively", () => {
  const hits = search("", "DOMAIN");
  assert.equal(hits.length, 179);

  assert.ok(hits.every((hit) => hit.finding.type.trim().toLowerCase() === "domain"));
});

test("search filters by case id", () => {
  const hits = search("", undefined, " c-109 ");
  assert.ok(hits.length > 0);
  assert.ok(hits.every((hit) => JSON.stringify(hit.finding.caseId).toUpperCase().includes("C-109")));
});

test("byId returns every record sharing an id, or none", () => {
  assert.equal(byId("F-10401").length, 2);
  assert.deepEqual(byId("does-not-exist"), []);
});
