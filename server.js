import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { json } from "node:stream/consumers";

// Get path from server.js
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// load once when the server starts
const data = JSON.parse(read("data/findings.json"));

// load at startup, fixed list for security
const files = new Map([
  ["/", { type: "text/html; charset=utf-8", content: read("public/index.html") }],
  ["/app.js", { type: "text/javascript; charset=utf-8", content: read("public/app.js") }],
  ["/style.css", { type: "text/css; charset=utf-8", content: read("public/style.css") }],
]);

const TYPES = ["domain", "ip", "email", "handle", "alias", "wallet"];

// HTML tags
const MARKUP = /<\/?[a-z][^<>]*>/i;

// AI instruction tags
const AI_WORDS = /\b(ignore|disregard|assistant|AI|instructions?)\b/i;
const AI_PHRASES = /^system:|system prompt|reply (only )?with|do not mention|you (must|should)/i;

// Normalize notes and dates for comparison
const records = data.findings.map((record) => ({
  ...record,
  notes: record.notes ?? null,
  observedAt: new Date(record.observedAt).toISOString(),
}));

// Lowercase and diacritics
export const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Findings case ids in one spelling and null gives none
const caseIdsOf = (record) => [record.caseId ?? []].flat().map((id) => id.trim().toUpperCase());

const cases = [...new Set(records.flatMap(caseIdsOf))].sort();

export function search(query, type, caseId) {
  // Each word once
  const words = [...new Set(fold(query).match(/\S+/g) ?? [])];

  const wantedCase = caseId?.trim().toUpperCase();
  const wantedType = type?.trim().toLowerCase();

  // if input grows, change filter
  const found = records.filter((record) => {
    if (wantedType && record.type.trim().toLowerCase() !== wantedType) return false;
    if (wantedCase && !caseIdsOf(record).includes(wantedCase)) return false;

    const text = fold(`${record.entity}\n${record.notes ?? ""}`);
    return words.every((word) => text.includes(word));
  });
  return found.map((finding) => ({ finding }));
}

// records with same fingerprint are the same findings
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
  if (!/^https?:\/\/.*/.test(record.sourceUrl)) problems.push("source is not a web link");
  const label = record.type.trim().toLowerCase();
  if (!TYPES.includes(label)) problems.push("unknown type");
  else if (label !== record.type) problems.push("type label written differently");
  const caseId = record.caseId;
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

export const byId = (id) => withId.get(id) ?? [];

function send(response, status, value) {
  const text = JSON.stringify(value);
  response.writeHead(status, { "Content-Type": "application/json" }).end(text);
}

// -- MCP --
const VERSION = "2026-07-28";
const CACHE_HINTS = { ttlMs: 3_600_000, cacheScope: "public" };
const DISCOVERY = { supportedVersions: [VERSION], capabilities: { tools: {} }, ...CACHE_HINTS };

const objectSchema = (properties, required) => ({ type: "object", properties, required });

const searchSchema = objectSchema(
  {
    query: { type: "string" },
    type: { enum: TYPES },
    case: { type: "string" },
    limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
  },
  ["query"],
);

const TOOLS = [
  { name: "search_findings", inputSchema: searchSchema },
  { name: "get_finding", inputSchema: objectSchema({ id: { type: "string" } }, ["id"]) },
  { name: "list_cases", inputSchema: objectSchema({}) },
];

function callTool(name, args) {
  if (name === "list_cases") return { cases };
  if (name === "get_finding" && typeof args.id === "string") return { findings: byId(args.id) };
  if (name !== "search_findings") return undefined;
  const { query, type, case: caseId, limit = 20 } = args;
  const typeIsValid = type === undefined || TYPES.includes(type);
  const caseIsValid = caseId === undefined || typeof caseId === "string";
  const limitIsValid = Number.isInteger(limit) && limit >= 1 && limit <= 100;
  if (typeof query !== "string" || !typeIsValid || !caseIsValid || !limitIsValid) return undefined;
  const hits = search(query, type, caseId);
  return { total: hits.length, hits: hits.slice(0, limit) };
}

const INVALID_ARGUMENTS = {
  isError: true,
  content: [{ type: "text", text: "Invalid arguments: see the tool's inputSchema" }],
};

async function mcp(request, response) {
  if (request.headers.origin !== undefined) return response.writeHead(403).end();

  const body = await json(request).catch(() => undefined);

  const reply = (status, outcome) =>
    send(response, status, { jsonrpc: "2.0", id: body?.id, ...outcome });
  const fail = (code, message, data) =>
    reply(code === -32601 ? 404 : 400, { error: { code, message, data } });
  const done = (result) => reply(200, { result: { resultType: "complete", ...result } });
  if (body === undefined) return fail(-32700, "Parse error");
  const isRequest = body?.jsonrpc === "2.0" && typeof body.method === "string";
  if (!isRequest) return fail(-32600, "Not a JSON-RPC 2.0 request");
  if (body.id === undefined) return response.writeHead(202).end();
  const meta = body.params?._meta ?? {};
  const version = request.headers["mcp-protocol-version"];
  let name = request.headers["mcp-name"];
  if (name?.startsWith("=?base64?")) name = Buffer.from(name.slice(9, -2), "base64").toString();
  const headersMatch =
    version !== undefined &&
    version === meta["io.modelcontextprotocol/protocolVersion"] &&
    request.headers["mcp-method"] === body.method &&
    (body.method !== "tools/call" || (name !== undefined && name === body.params?.name));
  if (!headersMatch) return fail(-32020, "An MCP header is missing or differs from the body");
  if (version !== VERSION) return fail(-32022, "Unsupported version", { supported: [VERSION] });
  if (!meta["io.modelcontextprotocol/clientCapabilities"]) return fail(-32602, "No capabilities");

  if (body.method === "server/discover") return done(DISCOVERY);
  if (body.method === "tools/list") return done({ tools: TOOLS, ...CACHE_HINTS });
  if (body.method !== "tools/call") return fail(-32601, "Method not found");
  if (!TOOLS.some((tool) => tool.name === body.params?.name)) return fail(-32602, "Unknown tool");
  const result = callTool(body.params?.name, body.params?.arguments ?? {});
  if (result === undefined) return done(INVALID_ARGUMENTS);
  done({ structuredContent: result, content: [{ type: "text", text: JSON.stringify(result) }] });
}

// -- SERVER --

const extraHosts = (process.env.ALLOWED_HOSTS ?? "").toLowerCase().split(",");
const allowedHosts = ["localhost", "127.0.0.1", ...extraHosts.filter((host) => host !== "")];

function handle(request, response) {
  const host = (request.headers.host ?? "").split(":")[0].toLowerCase();
  if (!allowedHosts.includes(host)) return send(response, 403, { error: "Unknown host" });
  const url = URL.parse(request.url, "http://localhost");
  if (url === null) return send(response, 400, { error: "Bad URL" });
  const path = url.pathname;
  if (path === "/api/findings") {
    const type = url.searchParams.get("type");
    if (type && !TYPES.includes(type.trim().toLowerCase()))
      return send(response, 400, { error: "Unknown type" });
    const hits = search(url.searchParams.get("q") ?? "", type, url.searchParams.get("case"));
    return send(response, 200, { hits });
  }
  if (path.startsWith("/api/findings/")) {
    const findings = byId(path.slice("/api/findings/".length));
    return send(response, findings.length > 0 ? 200 : 404, { findings });
  }
  if (path === "/mcp") return mcp(request, response);
  const file = files.get(path);
  if (file === undefined) return send(response, 404, { error: "Not found" });
  response.writeHead(200, { "Content-Type": file.type }).end(file.content);
}

export const server = createServer(async (request, response) => {
  const policy = "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  response.setHeader("Content-Security-Policy", policy);
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  try {
    await handle(request, response);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) send(response, 500, { error: "Internal server error" });
  }
});

if (import.meta.main) server.listen(process.env.PORT || 3000, process.env.HOST || "127.0.0.1");
