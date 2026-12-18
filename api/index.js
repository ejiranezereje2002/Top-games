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

const manifest = {
  id: "community.top.games",
  version: "1.0.0",
  name: "Top Games",
  description: "Pins your favorite games from other addons to one row",
  resources: ["catalog"],
  types: [TYPE],
  catalogs: [{ type: TYPE, id: "top-games", name: "🔥 Top Games" }],
};

async function fetchCatalog(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    const j = await r.json();
    return Array.isArray(j.metas) ? j.metas : [];
  } finally {
    clearTimeout(timer);
  }
}

function score(meta) {
  const text = `${meta.name || ""} ${meta.description || ""}`.toLowerCase();
  const i = KEYWORDS.findIndex(k => text.includes(k));
  return i === -1 ? 999 : i;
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
         <ul>${SOURCES.map(s => `<li>${s}</li>`).join("")}</ul>
         <p>Manifest: <a href="/manifest.json">/manifest.json</a></p>`
      );
    }

    if (path === "/manifest.json") {
      return res.end(JSON.stringify(manifest));
    }

    if (path.startsWith("/catalog/")) {
      const results = await Promise.allSettled(SOURCES.map(fetchCatalog));
      const seen = new Set();
      let metas = results
        .flatMap(r => (r.status === "fulfilled" ? r.value : []))
        .filter(m => {
          const key = String(m.name || m.id || "").toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map(m => ({ m, s: score(m) }))
        .sort((a, b) => a.s - b.s)
        .filter(x => !ONLY_MATCHES || x.s !== 999)
        .map(x => x.m);

      const search = path.match(/search=([^/]+)\.json$/);
      if (search) {
        const q = search[1].toLowerCase();
        metas = metas.filter(m => (m.name || "").toLowerCase().includes(q));
      }

      res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=600");
      return res.end(JSON.stringify({ metas }));
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: "not found", path }));
  } catch (e) {
    res.statusCode = 200;
    res.end(JSON.stringify({ metas: [], debug_error: String(e && e.message || e) }));
  }
};
