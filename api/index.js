module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json");

  const u = new URL(req.url, "http://localhost");
  let path = "/" + (u.searchParams.get("path") || "");
  try { path = decodeURIComponent(path); } catch {}

  // landing page
  if (path === "/") {
    res.setHeader("Content-Type", "text/html; charset=utf-8"););
    return res.end(
      `<h2>Top Games addon is running ✅</h2>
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
        const key = (m.name || m.id).toLowerCase();
        if (seen.has(key)) return false;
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
};
