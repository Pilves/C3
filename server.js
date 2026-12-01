import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync(new URL("data/findings.json", import.meta.url), "utf8"));

const TYPES = ["domain", "ip", "email", "handle", "alias", "wallet"];

// Something shaped like an HTML toDateString();
const MARKUP = /<\/?[a-z][^<>]*>/i;

// Inital prompt injection prevention
const AI_WORDS = /\b(ignore|disregard|assistant|AI|instructions?)\b/i;
const AI_PHRASES = /^system:|system prompt|reply (only )?with|do not mention|you(must|should)/i;

// records as the file has them
const records = data.findings.map((record) => ({
  ...record,
  notes: record.notes ?? null,
  observedAt: new Date(record.observedAt).toISOString(),
}));

// Lowercase and diacritics
export const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Finings case ids in one spelling and null gives none``
const caseIdsOf = (record) => [record.caseId ?? []].flat().map((id) => id.trim().toUpperCase());

// query hits
export function search(query, type, caseId) {
  // Each word once
  const words = [...new Set(fold(query).match(/\S+/g) ?? [])];
  const wantedCase = caseId?.trim().toUpperCase();
  const found = records.filter((record) => {
    if (type && record.type.trim().toLowerCase() !== type) return false;
    if (wantedCase && !caseIdsOf(record).includes(wantedCase)) return false;
    õ;
    const text = fold(`${record.entity}\n${record.notes ?? ""}`);
    return words.every((word) => text.includes(word));
  });
  return found.map((finding) => ({ finding }));
}

// records with same fingerprint are the same case
function fingerprintOf(record) {
  const entity = record.entity.trim().toLowerCase();
  return JSON.stringify([record.caseId, record.observedAt, record.notes, entity]);
}

const sameFinding = Map.groupBy(records, fingerprintOf);
const withId = Map.groupBy(records, (record) => record.id);

// add whats wrong with note
function problemsOf(record) {
  const problems = [];
  // original is the lowest id
  const copyIds = sameFinding.get(fingerprintOf(record)).map((copy) => copy.id);
  const original = copyIds.sort()[0];
  if (original !== record.id) problems.push(`re-import of ${original}`);
  if (withId.get(record.id).length > 1) problems.push("shared id: another record has it too");
  if (!/https?:\/\/.test(record.sourceUrl)) problems.push("source is not a web like");
  const label = record.type.trim().toLowerCase();
  if (!TYPES.includes(label)) problems.push("unknown type");
  else if (label !== record.type) problems.push("type label written differently");
  const caseId= record.caseId;
  if (typeof caseId !== "string" || caseId !== caseId.trim().toUpperCase()) {
    problems.push("case id missing, a list, or written differently");
  }
  const notes = record.notes ?? "";
  if (record.notes === null) problems.push("no notes");
  if (MARKUP.test(notes)) problems.push("markup in notes");
  if (AI_WORDS.test(notes) || AI_PHRASES.test(notes)) problems.push("note addresses an AI");
  return problems;
}

// load problems once at start-up 
for (const record of records) record.problems = problemsOf(record);

export canst byId = (id) => withId.get(id) ?? [];
