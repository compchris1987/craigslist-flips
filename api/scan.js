const catalog = require("./catalog.json");

const LOCATIONS = {
  sfbay: { label: "SF bay", host: "sfbay" },
  losangeles: { label: "Los Angeles", host: "losangeles" },
  sandiego: { label: "San Diego", host: "sandiego" },
  sacramento: { label: "Sacramento", host: "sacramento" },
  newyork: { label: "New York", host: "newyork" },
  chicago: { label: "Chicago", host: "chicago" },
  seattle: { label: "Seattle", host: "seattle" },
  portland: { label: "Portland", host: "portland" },
  austin: { label: "Austin", host: "austin" },
  dallas: { label: "Dallas", host: "dallas" },
  houston: { label: "Houston", host: "houston" },
  denver: { label: "Denver", host: "denver" },
  phoenix: { label: "Phoenix", host: "phoenix" },
  boston: { label: "Boston", host: "boston" },
  atlanta: { label: "Atlanta", host: "atlanta" },
  miami: { label: "Miami", host: "miami" },
  philadelphia: { label: "Philadelphia", host: "philadelphia" },
  washington: { label: "Washington DC", host: "washingtondc" },
};

const CATEGORIES = [
  ["mob", "Cell phones"],
  ["sys", "Computers"],
  ["ele", "Electronics"],
  ["tls", "Tools"],
  ["bik", "Bikes"],
  ["vgm", "Video games"],
  ["fua", "Furniture"],
  ["ppa", "Appliances"],
  ["hsh", "Household"],
  ["pho", "Photo"],
  ["spo", "Sporting"],
];

const SELL_FRICTION = 0.1;
const MIN_PROFIT = 50;

const terms = [];
for (const entry of catalog) {
  const seen = new Set();
  for (const term of entry.terms || []) {
    const clean = String(term || "").toLowerCase().trim();
    if (clean.length < 4 || seen.has(clean)) continue;
    seen.add(clean);
    terms.push({ term: clean, entry });
  }
}
terms.sort((a, b) => b.term.length - a.term.length);

function decode(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function priceOf(text) {
  const match = String(text || "").replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function parseCategory(html, categoryLabel) {
  const out = [];
  const chunks = String(html || "").split('<li class="cl-static-search-result"').slice(1);
  for (const chunk of chunks) {
    const end = chunk.indexOf("</li>");
    const block = end >= 0 ? chunk.slice(0, end) : chunk;
    const titleMatch = block.match(/title="([^"]*)"/);
    const urlMatch = block.match(/<a href="([^"]+)"/);
    const priceMatch = block.match(/class="price">([^<]*)</);
    const locMatch = block.match(/class="location">([\s\S]*?)<\/div>/);
    const title = decode(titleMatch ? titleMatch[1] : "");
    const priceText = decode(priceMatch ? priceMatch[1] : "");
    const url = decode(urlMatch ? urlMatch[1] : "");
    const location = decode(locMatch ? locMatch[1] : "");
    if (!title || !url || !priceText) continue;
    const ask = priceOf(priceText);
    if (!(ask > 0)) continue;
    out.push({ title, url, ask, location, search: categoryLabel });
  }
  return out;
}

function looksLikeAccessory(title) {
  const lower = title.toLowerCase();
  if (/\b(parts|for parts|broken|damaged|repair|cracked|wanted|looking for|iso)\b/.test(lower)) return true;
  if (/\b(cases?|covers?|chargers?|cables?|adapters?|screen protectors?|manuals?|box only|controller only|controllers?|remotes?|pouches|holsters|mounts?|stands?|keyboards?)\b/.test(lower)) return true;
  if (/\blocked\b/.test(lower.replace(/\bunlocked\b/g, ""))) return true;
  return false;
}

function matchCatalog(title) {
  const lower = title.toLowerCase();
  for (const item of terms) {
    if (lower.includes(item.term)) return item.entry;
  }
  return null;
}

async function fetchCategory(host, abbr, label) {
  const url = "https://" + host + ".craigslist.org/search/" + abbr + "?purveyor=owner";
  const response = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36",
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Craigslist returned " + response.status + " for " + label);
  return parseCategory(await response.text(), label);
}

let cache = new Map();

module.exports = async function handler(req, res) {
  const requested = String(req.query && (req.query.location || req.query.city) || "sfbay").toLowerCase();
  const location = LOCATIONS[requested] || LOCATIONS.sfbay;
  const cacheKey = location.host;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) {
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "s-maxage=120, stale-while-revalidate=600");
    return res.status(200).send(JSON.stringify(cached.data));
  }
  try {
    const pages = await Promise.all(
      CATEGORIES.map(([abbr, label]) =>
        fetchCategory(location.host, abbr, label).catch(() => []),
      ),
    );
    const byUrl = new Map();
    for (const page of pages) {
      for (const item of page) if (!byUrl.has(item.url)) byUrl.set(item.url, item);
    }
    const listings = [...byUrl.values()];
    const scored = [];
    for (const item of listings) {
      if (looksLikeAccessory(item.title)) continue;
      const match = matchCatalog(item.title);
      if (!match) continue;
      const resale = match.resale;
      const net = resale * (1 - SELL_FRICTION);
      const profit = Math.round(net - item.ask);
      const suspicious = item.ask < resale * 0.35;
      scored.push({
        ...item,
        product_id: match.id,
        product: match.product,
        matched: match.terms[0] || match.product,
        resale_value: resale,
        probable_sell: Math.round(net),
        market_sell: null,
        deal_profit: profit,
        profit,
        market_profit: null,
        basis: "catalog resale estimate",
        confidence: "medium",
        suspicious,
        sold_url: null,
        adjustments: [],
      });
    }
    scored.sort((a, b) => b.profit - a.profit);
    const profitable = scored.filter((item) => item.profit >= MIN_PROFIT);
    const data = {
      fetched_at: new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour12: false }),
      city: location.label,
      method:
        "Fetches current Craigslist owner listings for the selected city and estimates resale from the app's model catalog. Ask is the Craigslist price; profit subtracts " +
        Math.round(SELL_FRICTION * 100) +
        "% selling friction.",
      questions: [],
      min_profit: MIN_PROFIT,
      sell_friction: SELL_FRICTION,
      listing_count: listings.length,
      scored_count: scored.length,
      alert_count: scored.filter((item) => item.suspicious).length,
      profitable_count: profitable.length,
      searches: CATEGORIES.map(([abbr, label]) => ({
        label,
        url: "https://" + location.host + ".craigslist.org/search/" + abbr + "?purveyor=owner",
      })),
      profitable: profitable.slice(0, 60),
      bikes: [],
      scored: scored.slice(0, 120),
      location: location.host,
    };
    cache.set(cacheKey, { at: Date.now(), data });
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "s-maxage=120, stale-while-revalidate=600");
    res.status(200).send(JSON.stringify(data));
  } catch (error) {
    res.setHeader("content-type", "application/json");
    res.status(502).send(JSON.stringify({ error: error && error.message ? error.message : "The scan failed." }));
  }
};

module.exports.config = { maxDuration: 60 };