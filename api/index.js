const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());

// 1. Add the manifest.json URLs of your existing sports addons here
const SOURCE_ADDONS = [
  "https://pengu.uk/%7B%22auth_token%22%3A%222rd755HIj1QqyKdgl9nZSil8pGab37U4UPpSkUiPflI%22%7D/manifest.json"
];

// 2. Keywords to filter for "Top Games" (case-insensitive)
const TOP_KEYWORDS = [
  "premier league", "champions league", "la liga", "serie a", "bundesliga",
  "real madrid", "barcelona", "arsenal", "liverpool", "man city", "man united",
  "bayern", "psg", "inter", "juventus", "nba", "lakers", "warriors", "celtics",
  "nfl", "chiefs", "ufc", "boxing", "main event", "ppv", "final", "derby"
];

const manifest = {
  id: "org.custom.topgames.aggregator",
  version: "1.0.0",
  name: "🔥 Top Live Games",
  description: "Aggregates big matches from your other sports addons to the top.",
  resources: ["catalog", "meta", "stream"],
  types: ["tv", "movie", "channel"],
  catalogs: [
    {
      type: "tv",
      id: "top_games_feed",
      name: "🔥 Top Games Right Now"
    }
  ]
};

// Helper to strip '/manifest.json' to get base URL
const getBaseUrl = (manifestUrl) => manifestUrl.replace(/\/manifest\.json\/?$/, '');

// Helper to check if a match title is a "Top Game"
const isTopGame = (name = "") => {
  const lowerName = name.toLowerCase();
  return TOP_KEYWORDS.some(keyword => lowerName.includes(keyword.toLowerCase()));
};

// Manifest Route
app.get('/manifest.json', (req, res) => {
  res.json(manifest);
});

// Catalog Route: Fetches from all source addons and filters top games
app.get('/catalog/:type/:id.json', async (req, res) => {
  if (req.params.id !== 'top_games_feed') {
    return res.json({ metas: [] });
  }

  let topMetas = [];

  for (let i = 0; i < SOURCE_ADDONS.length; i++) {
    const baseUrl = getBaseUrl(SOURCE_ADDONS[i]);
    try {
      const manifestRes = await fetch(SOURCE_ADDONS[i]);
      const sourceManifest = await manifestRes.json();

      if (!sourceManifest.catalogs) continue;

      // Fetch every catalog listed in the source addon
      for (const cat of sourceManifest.catalogs) {
        const catUrl = `${baseUrl}/catalog/${cat.type}/${cat.id}.json`;
        const catRes = await fetch(catUrl);
        const catData = await catRes.json();

        if (catData.metas && Array.isArray(catData.metas)) {
          const filtered = catData.metas
            .filter(item => isTopGame(item.name))
            .map(item => ({
              ...item,
              // Tag the ID with the source index so we know where to fetch streams later
              id: `agg_${i}::${item.type}::${item.id}`,
              type: "tv"
            }));

          topMetas.push(...filtered);
        }
      }
    } catch (err) {
      console.error(`Failed to fetch from ${baseUrl}:`, err.message);
    }
  }

  // Remove duplicates by match name
  const uniqueMetas = Array.from(new Map(topMetas.map(m => [m.name, m])).values());

  res.json({ metas: uniqueMetas });
});

// Meta Route: Forwards the metadata request to the original addon
app.get('/meta/:type/:id.json', async (req, res) => {
  const rawId = decodeURIComponent(req.params.id);
  if (!rawId.startsWith('agg_')) return res.json({ meta: null });

  const [prefix, origType, ...origIdParts] = rawId.split('::');
  const sourceIndex = parseInt(prefix.replace('agg_', ''), 10);
  const origId = origIdParts.join('::');
  const baseUrl = getBaseUrl(SOURCE_ADDONS[sourceIndex]);

  try {
    const response = await fetch(`${baseUrl}/meta/${origType}/${encodeURIComponent(origId)}.json`);
    const data = await response.json();
    if (data.meta) {
      data.meta.id = rawId;
      data.meta.type = "tv";
    }
    res.json(data);
  } catch (err) {
    res.json({ meta: null });
  }
});

// Stream Route: Forwards the stream request to the original addon
app.get('/stream/:type/:id.json', async (req, res) => {
  const rawId = decodeURIComponent(req.params.id);
  if (!rawId.startsWith('agg_')) return res.json({ streams: [] });

  const [prefix, origType, ...origIdParts] = rawId.split('::');
  const sourceIndex = parseInt(prefix.replace('agg_', ''), 10);
  const origId = origIdParts.join('::');
  const baseUrl = getBaseUrl(SOURCE_ADDONS[sourceIndex]);

  try {
    const response = await fetch(`${baseUrl}/stream/${origType}/${encodeURIComponent(origId)}.json`);
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.json({ streams: [] });
  }
});

module.exports = app;
