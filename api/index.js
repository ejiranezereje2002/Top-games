function parseSources(raw) {
  if (!raw) return [];
  const cleaned = raw.replace(/[“”]/g, '"').trim();
  try {
    const j = JSON.parse(cleaned);
    if (Array.isArray(j)) return j.map(String);
  } catch {}
  return cleaned.split(/[\s,\[\]"']+/).filter(s => s.startsWith("http"));
}

const SOURCES = parseSources(process.env.SOURCES);
const KEYWORDS = (process.env.KEYWORDS || "")
  .toLowerCase().split(",").map(s => s.trim()).filter(Boolean);
const TYPE = process.env.CATALOG_TYPE || "tv";
const ONLY_MATCHES = process.env.ONLY_MATCHES === "true";
const HIDE_FINISHED = process.env.HIDE_FINISHED !== "false";

const FINISHED = /\b(FT|full[\s-]?time|finished|final score|ended|completed|replay)\b/i;

const manifest = {
  id: "community.top.games",
  version: "1.1.0",
  name: "Top Games",
  description: "Live and upcoming games from your favorite leagues in one row",
  resources: ["catalog"],
  types: [TYPE],
  catalogs: [{ type: TYPE, id: "top-games", name: "🔥 Top Games" }],
};

async function fetchCatalog(url, order) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    const j = await r.json();
    const metas = Array.isArray(j.metas) ? j.metas : [];
    return metas.map(m => ({ m, order }));
  } finally {
    clearTimeout(timer);
  }
}

function score(meta) {
  const text = `${meta.name || ""} ${meta.description || ""}`.toLowerCase();
  const i = KEYWORDS.findIndex(k => text.includes(k));
  return i === -1 ? 999 : i;
}

function isFinished(meta) {
  const text = `${meta.name || ""} ${meta.description || ""} ${meta.releaseInfo || ""}`;
  return FINISHED.test(text);
}

module.exports = async (req, res) => {
  try {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    const u = new URL(req.url, "http://localhost");
    let path = "/" + (u.searchParams.get("path") || "");
    try { path = decodeURIComponent(path); } catch {}

    if (path === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(
        `<h2>Top Games addon is running ✅</h2>
         <p>Sources loaded: ${SOURCES.length}</p>
         <p>Manifest: <a href="/manifest.json">/manifest.json</a></p>`
      );
    }

    if (path === "/manifest.json") {
      return res.end(JSON.stringify(manifest));
    }

    if (path.startsWith("/catalog/")) {
      const results = await Promise.allSettled(
        SOURCES.map((url, i) => fetchCatalog(url, i))
      );
      const seen = new Set();
      let items = results
        .flatMap(r => (r.status === "fulfilled" ? r.value : []))
        .filter(({ m }) => !(HIDE_FINISHED && isFinished(m)))
        .map(x => ({ ...x, s: score(x.m) }))
        .filter(x => !ONLY_MATCHES || x.s !== 999)
        .sort((a, b) => a.order - b.order || a.s - b.s)
        .filter(({ m }) => {
          const key = String(m.name || m.id || "").toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });

      let metas = items.map(x => x.m);

      const search = path.match(/search=([^/]+)\.json$/);
      if (search) {
        const q = search[1].toLowerCase();
        metas = metas.filter(m => (m.name || "").toLowerCase().includes(q));
      }

      res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
      return res.end(JSON.stringify({ metas }));
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: "not found", path }));
  } catch (e) {
    res.statusCode = 200;
    res.end(JSON.stringify({ metas: [], debug_error: String(e && e.message || e) }));
  }
};
