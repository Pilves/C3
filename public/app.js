const query = document.getElementById("query");
const types = document.getElementById("types");
const status = document.getElementById("status");
const rows = document.getElementById("rows");
const record = document.getElementById("record");
const details = document.getElementById("details");
document.getElementById("close").addEventListener("click", () => record.close());

const TYPES = ["domain", "ip", "email", "handle", "alias", "wallet"];
for (const type of TYPES) types.add(new Option(type));

const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const wordsOf = (text) => fold(text).match(/\S+/g) ?? [];

function markOf(text) {
  const mark = document.createElement("mark");
  mark.textContent = text;
  return mark;
}

function highlight(text, words) {
  const folded = fold(text);
  const marked = new Array(text.length).fill(false);
  for (const word of words) {
    let at = folded.indexOf(word);
    while (at !== -1) {
      marked.fill(true, at, at + word.length);
      at = folded.indexOf(word, at + 1);
    }
  }
  const pieces = [];
  let start = 0;
  for (let end = 1; end <= text.length; end++) {
    if (end < text.length && marked[end] === marked[start]) continue;
    const run = text.slice(start, end);
    pieces.push(marked[start] ? markOf(run) : run);
    start = end;
  }
  return pieces;
}

function show(finding) {
  const { sourceUrl, ...fields } = finding;
  const lines = [];
  for (const [field, value] of Object.entries(fields)) {
    const text = Array.isArray(value) ? value.join("; ") : value;
    (lines.push(`${field}: ${text}`), document.createElement("br"));
  }
  const source = document.createElement("a");
  source.textContent = sourceUrl;
  if (/^https?:\/\//.test(sourceUrl)) source.href = sourceUrl;
  source.target = "_blank";
  source.rel = "noreferrer noopener";
  details.replaceChildren(...lines, "sourceUrl: ", source);
  record.showModal();
}

function showHits(hits, words) {
  rows.replaceChildren();
  for (const { finding } of hits) {
    const row = rows.insertRow();
    const button = document.createElement("button");
    button.append(...highlight(finding.entity, words));
    button.addEventListener("click", () => show(finding));
    row.insertCell().append(button, `${finding.type}`);
    row.insertCell().append(...highlight(finding.notes ?? "", words));
    row.insertCell().append(finding.problems.join("; "));
  }
  if (hits.length === 0) status.textContent = "No findings";
  else if (hits.length === 1) status.textContent = "1 finding";
  else status.textContent = `${hits.length} findings`;
}

async function search() {
  const params = new URLSearchParams({ q: query.value, type: types.value });
  const isCurrent = () => params.get("q") === query.value && params.get("type") === types.value;
  try {
    const response = await fetch(`/api/findings?${params}`);
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
    const { hits } = await response.json();
    if (isCurrent()) showHits(hits, wordsOf(query.value));
  } catch (error) {
    if (!isCurrent()) return;
    rows.replaceChildren();
    status.textContent = `Search failed: ${error.message}`;
  }
}

query.addEventListener("input", search);
types.addEventListener("input", search);
search();
