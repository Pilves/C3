# Findings search

A small tool for searching and browsing investigation findings: domains, IPs, emails,
handles, aliases and crypto wallets. There's a web page, a JSON API and an MCP endpoint,
all served by one Node file with no dependencies.

## Running it

With Podman:

```bash
podman build -t findings-search .
podman run --rm --init -p 127.0.0.1:3000:3000 findings-search
```

Then open http://127.0.0.1:3000.

Without a container you need Node 22.18 or newer:

```bash
npm start      # port 3000, or PORT=3100 npm start
npm test
```

## Endpoints

| Path | What |
|---|---|
| `/` | The search page |
| `GET /api/findings?q=&type=&case=` | Search. All parameters are optional; returns every hit |
| `GET /api/findings/<id>` | The record(s) with that id, or 404 |
| `POST /mcp` | MCP, spec 2026-07-28, Streamable HTTP |

MCP tools: `search_findings` (`query`, optional `type`, `case` and `limit` 1-100, default
20), `get_finding` (`id`) and `list_cases`.

Every finding comes back with a `problems` list: short notes on what's off about that
record (see "The data" below). It's empty when nothing is.

## How it's built and why

- **No framework.** `node:http` is enough for a handful of routes, and it leaves nothing to
  install or audit. The page is plain HTML and JS with no build step.
- **Data in memory, search is a scan.** 1032 small records. Scanning all of them takes a
  few milliseconds, so an index would just be more code. The file is read once at startup.
- **Search.** The query is split into words. A record matches if every word appears
  somewhere in its entity or notes, in any order. Both sides are lowercased and have
  diacritics stripped first, so `ookull` finds `Öökull` and `zurnaal` finds `Žurnaal`.
  That way Estonian text can be searched from any keyboard. There's no ranking; hits
  come in file order.
- **One search function.** The page, the API and MCP all call it, so they never
  disagree. The only difference is that MCP returns at most `limit` hits plus a `total`,
  because a model doesn't need 1000 records in its context. The API returns everything,
  since the page shows everything.
- **Highlighting happens in the browser** with the same folding, wrapped in `<mark>`. No
  regex is built from user input, and there's no `innerHTML` anywhere, so HTML inside
  notes is shown as text.
- **MCP is stateless and JSON only** (no sessions, no SSE). Each request is checked in
  order: Origin, JSON-RPC shape, MCP headers against the body, protocol version and
  `_meta`, then the tool arguments. Bad arguments come back as a tool result with
  `isError: true`, so the model can fix its call.

`scripts/explore.js` is the throwaway script I used to look at the data before writing
anything.

## Security

The data is investigation material and there's no login, so the main goal is that it can
only be reached from this machine:

- It listens on 127.0.0.1. The container port is published on 127.0.0.1 only.
- Any `Host` other than `localhost` or `127.0.0.1` gets 403, which blocks DNS rebinding.
  `ALLOWED_HOSTS` adds names if you put it behind a proxy.
- `/mcp` refuses requests that carry an `Origin` header, so web pages can't call the tools.
- CSP `default-src 'self'`, `nosniff` and `no-referrer`. Source links open with
  `noreferrer noopener`, so a suspect's site can't see where the click came from.
- The container runs as the non-root `node` user.
- An error in one request gets a 500, and the server keeps running.

Not done: auth, rate limiting, limits on request body size, and HTTPS. That's fine for a
local tool, but not for anything exposed to a network.

## The data

`_meta.count` says 1032 and there are 1032 records, but they aren't 1032 clean findings.
I didn't delete or "fix" anything. Records come back as they are in the file, apart from
timestamps and missing notes (see below). Anything odd is flagged in `problems`, so the
analyst sees it next to the record. Silently hiding or correcting evidence seemed worse
than showing it with a warning.

| What | Records | How I handled it |
|---|---|---|
| Re-imports (F-20000 to F-20029) | 30 | Same case, time, notes and entity (ignoring case and whitespace) as an earlier record. Kept and flagged `re-import of F-…`. 12 have a different source URL, so they aren't exact copies. |
| Shared ids (F-10578, F-10401) | 4 | Two unrelated records per id. Get-by-id always returns a list, so neither gets lost. |
| Type spelled differently (`" email "`, `Domain`, `IP`, ...) | 5 | Filtered as trimmed lowercase, shown as recorded. |
| Unknown type (`ipv4`, `url`) | 2 | Kept. No type filter matches them; text search does. |
| Messy case id (`" c-117"`, a list, `null`) | 3 | Normalised for filtering and `list_cases`. A record with a list matches either case. |
| No notes (field missing or `null`) | 7 | Returned as `null`, searched as empty text. |
| Markup in notes (`<script>`, `<img onerror>`, ...) | 6 | Always rendered as text. The API returns it unescaped; escaping is the display side's job. |
| Source not a web link (`javascript:`, `data:`, no scheme, empty) | 4 | Shown as plain text, not a link. |
| Notes that give instructions to an AI | 4 | Flagged by a keyword check. It's crude, and rewording gets past it, but a model that reads the record also reads the warning. |

Some labels contradict the entity. F-10819 is an IP labelled `domain`, F-10582 is a
handle labelled `ip`, and F-10380 is an email labelled `handle`. The label wins; I don't
guess types from what an entity looks like.

Timestamps come in three formats: 730 ISO with `Z`, 180 with a `+02:00`/`+03:00` offset,
and 122 epoch milliseconds. All are converted to ISO in UTC on load. The instant is kept;
the original offset isn't.

## Limitations

- Search is substring matching, so it doesn't know Estonian word forms. `kampaaniat`
  doesn't find `kampaanias`. Nothing is translated either: `phishing` doesn't find
  `õngitsus`. Folding also merges õ, ö and o.
- The tests cover search and lookup, not the HTTP or MCP layer.
- From the MCP spec I left out the optional parts: sessions, SSE, `initialize` and tool
  descriptions. Access control and rate limiting are MUSTs that aren't met; see Security.
  Notifications skip the header, version and `_meta` checks and get a 202, because the
  server doesn't act on them.
