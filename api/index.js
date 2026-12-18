// Env vars (set in Vercel):
//  SOURCES      JSON array of catalog URLs from your other addons
//  KEYWORDS     comma-separated, highest priority first
//  CATALOG_TYPE type used by your sports addons (tv / movie / events ...)
//  ONLY_MATCHES "true" = show only items matching KEYWORDS

const SOURCES = JSON.parse(process.env.SOURCES || "[]");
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
    return j.metas || [];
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
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json");
  const path = req.url.split("?")[0];

  if (path.endsWith("/manifest.json")) {
    return res.end(JSON.stringify(manifest));
  }

  if (path.startsWith("/catalog/")) {
    const results = await Promise.allSettled(SOURCES.map(fetchCatalog));
    const seen = new Set();
    let metas = results
      .flatMap(r => (r.status === "fulfilled" ? r.value : []))
      .filter(m => {
        const key = (m.name || m.id).toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map(m => ({ m, s: score(m) }))
      .sort((a, b) => a.s - b.s)
      .filter(x => !ONLY_MATCHES || x.s !== 999)
      .map(x => x.m);

    // optional search support: /catalog/tv/top-games/search=liverpool.json
    const search = decodeURIComponent(path).match(/search=([^/]+)\.json$/);
    if (search) {
      const q = search[1].toLowerCase();
      metas = metas.filter(m => (m.name || "").toLowerCase().includes(q));
    }

    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=600");
    return res.end(JSON.stringify({ metas }));
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: "not found" }));
};
