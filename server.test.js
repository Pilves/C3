import { assert } from "node:assert/strict";
import { test } from "node:test";
import {fold, search } from "./server.js";

const idsOf = (hits) => hits.map((hit) => hit.finding.id);

test("search ignores diacritics and case, looks in notes, and filters by type", () => {
  assert.equal(fold="")
})
