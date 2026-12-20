import axios from 'axios';
import crypto from 'crypto';

const MANGADEX_BASE = 'https://api.mangadex.org';
const WEEBCENTRAL_BASE = 'https://weebcentral.com';
const MANGAPILL_BASE = 'https://mangapill.com';
const MANGAKATANA_BASE = 'https://mangakatana.com';
const ALLMANGA_API = 'https://api.allanime.day/api';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MANGA_LANGUAGE_LABELS = {
  en: 'English',
  ja: 'Japanese (Raw)',
  ko: 'Korean (Raw)',
  zh: 'Chinese (Raw)',
  'zh-hk': 'Chinese (HK Raw)',
  es: 'Spanish',
  'es-la': 'Spanish (LATAM)',
  'pt-br': 'Portuguese (BR)',
  fr: 'French',
  id: 'Indonesian',
  hi: 'Hindi',
  ru: 'Russian',
  de: 'German',
  it: 'Italian',
  vi: 'Vietnamese',
  th: 'Thai',
  tr: 'Turkish',
  ar: 'Arabic',
  pl: 'Polish',
  uk: 'Ukrainian',
  ms: 'Malay',
  tl: 'Filipino'
};

// In-memory TTL caches so navigating chapters and switching back is instant
const chaptersCache = new Map();
const pagesCache = new Map();
const wcSeriesCache = new Map();
const mpSeriesCache = new Map();
const mkSeriesCache = new Map();
const proxyImageCache = new Map();
const CHAPTERS_TTL_MS = 10 * 60 * 1000;
const PAGES_TTL_MS = 12 * 60 * 1000;
const IMAGE_TTL_MS = 5 * 60 * 1000;
const PROXY_HMAC_SECRET = process.env.JWT_SECRET || 'syncstream_manga_proxy_key';

const ALLOWED_PROXY_DOMAINS = [
  'readdetectiveconan.com',
  'mangapill.com',
  'mangakatana.com',
  'weebcentral.com',
  'planeptune.us',
  'lowee.us',
  'lastation.us',
  'leanbox.us',
  'ivalice.us',
  'gamindustri.us',
  'compsci88.com',
  'mangadex.org',
  'mangadex.network'
];

const computeImageProxySig = (rawUrl, providerCode) =>
  crypto.createHmac('sha256', PROXY_HMAC_SECRET).update(`${providerCode}|${rawUrl}`).digest('hex').slice(0, 16);

const signMangaImageUrl = (rawUrl, providerCode) => {
  const sig = computeImageProxySig(rawUrl, providerCode);
  return `/api/media/manga/image?p=${encodeURIComponent(providerCode)}&u=${encodeURIComponent(rawUrl)}&t=${sig}`;
};

const sniffImageMimeType = (buf, headerType = '') => {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  const headText = buf.subarray(0, 32).toString('utf8').trim().toLowerCase();
  if (headText.startsWith('<!doc') || headText.startsWith('<html')) return null;
  const cleanHeader = String(headerType || '').split(';')[0].trim().toLowerCase();
  if (cleanHeader.startsWith('image/')) return cleanHeader;
  return null;
};

const setBoundedCache = (cache, key, payload, ttlMs, maxSize = 200) => {
  if (cache.size >= maxSize) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { payload, expiresAt: Date.now() + ttlMs });
};

const normStr = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const titleTokenScore = (a, b) => {
  const nA = normStr(a);
  const nB = normStr(b);
  if (!nA || !nB) return 0;
  if (nA === nB) return 1.0;
  const setA = new Set(nA.split(' ').filter(Boolean));
  const setB = new Set(nB.split(' ').filter(Boolean));
  let inter = 0;
  for (const t of setA) if (setB.has(t)) inter++;
  const union = new Set([...setA, ...setB]).size;
  return union ? inter / union : 0;
};

const decodeHtmlEntities = (s) =>
  String(s || '')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();

const isLatinLike = (s) => /[A-Za-z0-9]/.test(String(s || ''));

const dedupeCleanTitles = (titles = []) => {
  const out = [];
  const seen = new Set();
  for (const raw of titles) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
};

const buildSearchQueryVariants = (titles = []) => {
  const queries = [];
  const pushUnique = (q) => {
    const clean = String(q || '').replace(/\s+/g, ' ').trim();
    if (clean.length >= 2 && !queries.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      queries.push(clean);
    }
  };

  for (const raw of titles) {
    if (!isLatinLike(raw)) continue;
    pushUnique(raw);
  }
  for (const raw of titles) {
    if (!isLatinLike(raw)) continue;
    const t = String(raw || '').trim();
    const beforeColon = t.split(/[:(\[]/)[0].trim();
    pushUnique(beforeColon.replace(/['’`]s\b/gi, '').replace(/['’`]/g, ''));
    pushUnique(beforeColon.replace(/['’`]/g, ''));
    pushUnique(beforeColon.replace(/[-–—]/g, ' '));
    const singularWords = beforeColon.replace(/['’`]s\b/gi, '').replace(/['’`]/g, '').split(/\s+/).filter(Boolean);
    if (singularWords.length >= 3) pushUnique(singularWords.slice(0, 2).join(' '));
  }
  return queries;
};

const isSpinoffPenaltyMatch = (candidateTitle, requestedTitles) => {
  const spinoffRx = /\b(novel|colored|another story|anthology|spin[- ]?off|4[- ]?koma|fanbook|guidebook|ragnarok|xoxo|chu)\b/i;
  return spinoffRx.test(candidateTitle) && !requestedTitles.some((t) => spinoffRx.test(t));
};

const bestMatchScore = (candidateTitles, scoringTitles) => {
  let best = 0;
  for (const ct of candidateTitles) {
    for (const qt of scoringTitles) {
      const s = titleTokenScore(ct, qt);
      if (s > best) best = s;
    }
  }
  return best;
};

/**
 * Resolve MangaDex UUID from an AniList ID + title(s), avoiding sequel/spinoff false positives.
 */
export const resolveVerifiedMangaDexId = async ({ alId = '', titles = [] }) => {
  const cleanTitles = dedupeCleanTitles(titles);
  for (const q of cleanTitles.filter(isLatinLike).slice(0, 2)) {
    try {
      const res = await axios.get(`${MANGADEX_BASE}/manga`, {
        params: { title: q, limit: 10 },
        timeout: 4500
      });
      const list = res.data?.data || [];
      if (!list.length) continue;

      if (alId) {
        const cleanAl = String(alId).replace(/^al_m_/i, '').replace(/^al_/i, '');
        const byAl = list.find((m) => String(m.attributes?.links?.al || '') === cleanAl);
        if (byAl?.id) return byAl.id;
      }

      let bestId = null;
      let bestScore = 0.55;
      for (const cand of list) {
        const candTitles = [
          cand.attributes?.title?.en,
          ...Object.values(cand.attributes?.title || {}),
          ...(cand.attributes?.altTitles || []).flatMap((obj) => Object.values(obj || {}))
        ].filter(Boolean);

        const topTitleSim = bestMatchScore(candTitles, cleanTitles);
        const hasEn = (cand.attributes?.availableTranslatedLanguages || []).includes('en') ? 0.05 : 0;
        if (topTitleSim + hasEn > bestScore) {
          bestScore = topTitleSim + hasEn;
          bestId = cand.id;
        }
      }
      if (bestId) return bestId;
    } catch {
      // Ignore transient error and try next title
    }
  }
  return null;
};

/**
 * Discover alternate Romaji / English title aliases via AllManga GraphQL search ONLY (no CAPTCHA endpoint).
 */
const fetchAllMangaTitleAliases = async (titles = []) => {
  const baseTitles = dedupeCleanTitles(titles).filter(isLatinLike);
  if (!baseTitles.length) return [];

  try {
    const query = `query($search: SearchInput, $limit: Int, $page: Int, $translationType: VaildTranslationTypeMangaEnumType, $countryOrigin: VaildCountryOriginEnumType) {
      mangas(search: $search, limit: $limit, page: $page, translationType: $translationType, countryOrigin: $countryOrigin) {
        edges { name englishName }
      }
    }`;
    const res = await axios.post(
      ALLMANGA_API,
      {
        query,
        variables: {
          search: { query: baseTitles[0], isManga: true },
          limit: 5,
          page: 1,
          translationType: 'sub',
          countryOrigin: 'ALL'
        }
      },
      {
        headers: { 'Content-Type': 'application/json', 'User-Agent': BROWSER_UA, Referer: 'https://allmanga.to/' },
        timeout: 4500
      }
    );

    const edges = res.data?.data?.mangas?.edges || [];
    const discovered = [];
    for (const edge of edges) {
      const names = [edge?.englishName, edge?.name].filter(Boolean);
      const sim = bestMatchScore(names, baseTitles);
      if (sim >= 0.45 && !isSpinoffPenaltyMatch(names.join(' '), baseTitles)) {
        discovered.push(...names);
        break;
      }
    }
    return dedupeCleanTitles(discovered);
  } catch {
    return [];
  }
};

/**
 * Search & fetch verified English chapters from WeebCentral.
 */
export const fetchWeebCentralChapters = async (titles = []) => {
  const cleanTitles = dedupeCleanTitles(titles);
  if (!cleanTitles.length) return [];

  const searchQueries = buildSearchQueryVariants(cleanTitles);
  const scoringTitles = dedupeCleanTitles([...cleanTitles, ...searchQueries]);
  let matchedSeries = null;

  for (const q of searchQueries.slice(0, 6)) {
    const cacheKey = `wc|${normStr(q)}`;
    const cachedSeries = wcSeriesCache.get(cacheKey);
    if (cachedSeries && cachedSeries.expiresAt > Date.now()) {
      matchedSeries = cachedSeries.payload;
      if (matchedSeries) break;
      continue;
    }

    try {
      const searchRes = await axios.get(`${WEEBCENTRAL_BASE}/search/data`, {
        params: { text: q, display_mode: 'Full Display' },
        headers: { 'User-Agent': BROWSER_UA, Referer: `${WEEBCENTRAL_BASE}/` },
        timeout: 6500
      });
      const html = String(searchRes.data || '');
      const candidates = [];
      const seenIds = new Set();

      const linkRegex = /href="https:\/\/weebcentral\.com\/series\/([A-Za-z0-9]+)\/([^"?#]+)"/g;
      let match;
      while ((match = linkRegex.exec(html)) !== null) {
        const wcId = match[1];
        const slug = match[2];
        if (seenIds.has(wcId)) continue;
        seenIds.add(wcId);
        const slugTitle = decodeURIComponent(slug).replace(/-/g, ' ');
        const sim = bestMatchScore([slugTitle], scoringTitles);
        const adjustedSim = isSpinoffPenaltyMatch(slugTitle, cleanTitles) ? sim - 0.25 : sim;
        candidates.push({ wcId, slug, slugTitle, score: adjustedSim });
      }

      candidates.sort((a, b) => b.score - a.score);
      const winner = candidates[0] && candidates[0].score >= 0.48 ? candidates[0] : null;
      setBoundedCache(wcSeriesCache, cacheKey, winner, 30 * 60 * 1000, 150);
      if (winner) {
        matchedSeries = winner;
        break;
      }
    } catch {
      // Try next query variant
    }
  }

  if (!matchedSeries) return [];

  try {
    const chRes = await axios.get(`${WEEBCENTRAL_BASE}/series/${matchedSeries.wcId}/full-chapter-list`, {
      headers: { 'User-Agent': BROWSER_UA, Referer: `${WEEBCENTRAL_BASE}/series/${matchedSeries.wcId}/${matchedSeries.slug}` },
      timeout: 8000
    });
    const html = String(chRes.data || '');
    const chRegex = /href="(?:https:\/\/weebcentral\.com)?\/chapters\/([A-Za-z0-9]+)"[\s\S]*?<span class="">([^<]+)<\/span>/g;
    const rawEntries = [];
    const seen = new Set();
    let m;
    while ((m = chRegex.exec(html)) !== null) {
      const chId = m[1];
      if (seen.has(chId)) continue;
      seen.add(chId);
      const label = m[2].replace(/\s+/g, ' ').trim();
      const seasonMatch = label.match(/\bS(\d+)\b/i);
      const explicitMatch = label.match(/(?:chapter|ch\.?|episode|ep\.?)\s*#?(\d+(?:\.\d+)?)/i);
      const fallbackMatch = label.match(/(\d+(?:\.\d+)?)/);
      const parsedNum = explicitMatch
        ? explicitMatch[1]
        : fallbackMatch
          ? fallbackMatch[1]
          : (/prologue/i.test(label) ? '0' : null);
      rawEntries.push({
        chId,
        label,
        season: seasonMatch ? seasonMatch[1] : null,
        parsedNum
      });
    }

    // WeebCentral lists latest-first; reverse so multi-season episodes stay oldest-first
    rawEntries.reverse();

    const seasonsPresent = new Set(rawEntries.map((e) => e.season).filter(Boolean));
    const useContinuousNumbering = seasonsPresent.size > 1;
    const startAtZero = rawEntries[0]?.parsedNum === '0';

    const rawItems = rawEntries.map((entry, idx) => {
      const chNum = useContinuousNumbering
        ? String(startAtZero ? idx : idx + 1)
        : (entry.parsedNum || String(idx + 1));
      return {
        id: `wc_${entry.chId}`,
        chapter: chNum,
        title: entry.label && entry.label.toLowerCase() !== `chapter ${chNum}` ? entry.label : `Chapter ${chNum}`,
        volume: null,
        language: 'en',
        source: 'WeebCentral',
        publishAt: null
      };
    });

    if (!useContinuousNumbering) {
      rawItems.sort((a, b) => parseFloat(a.chapter) - parseFloat(b.chapter));
    }

    const deduped = [];
    const seenNums = new Set();
    for (const ch of rawItems) {
      if (!seenNums.has(ch.chapter)) {
        seenNums.add(ch.chapter);
        deduped.push(ch);
      }
    }
    return deduped;
  } catch {
    return [];
  }
};

/**
 * Search & fetch verified English chapters from MangaKatana (direct HTTP 200 CDN images).
 */
export const fetchMangaKatanaChapters = async (titles = []) => {
  const cleanTitles = dedupeCleanTitles(titles);
  if (!cleanTitles.length) return [];

  const searchQueries = buildSearchQueryVariants(cleanTitles);
  const scoringTitles = dedupeCleanTitles([...cleanTitles, ...searchQueries]);
  let matchedUrl = null;

  for (const q of searchQueries.slice(0, 3)) {
    const cacheKey = `mk|${normStr(q)}`;
    const cached = mkSeriesCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      matchedUrl = cached.payload;
      if (matchedUrl) break;
      continue;
    }

    try {
      const res = await axios.get(MANGAKATANA_BASE, {
        params: { search: q, search_by: 'book_name' },
        headers: { 'User-Agent': BROWSER_UA, Referer: `${MANGAKATANA_BASE}/` },
        timeout: 6500
      });
      const finalUrl = res.request?.res?.responseUrl || '';
      const html = String(res.data || '');

      let winner = null;
      if (finalUrl.includes('/manga/') && !finalUrl.includes('search=')) {
        const slugPart = finalUrl.split('/manga/')[1]?.split('/')[0]?.replace(/\.\d+$/, '').replace(/-/g, ' ') || '';
        const sim = bestMatchScore([slugPart], scoringTitles);
        if (sim >= 0.45 && !isSpinoffPenaltyMatch(slugPart, cleanTitles)) {
          winner = finalUrl.split('?')[0];
        }
      } else if (html.length > 200) {
        const candidates = [];
        const seen = new Set();
        const blockRx = /href="(https:\/\/mangakatana\.com\/manga\/([a-z0-9-]+\.\d+))"[^>]*>([^<]*)<\/a>/gi;
        let m;
        while ((m = blockRx.exec(html)) !== null) {
          const url = m[1];
          const slugAndId = m[2];
          const anchorText = decodeHtmlEntities(m[3]).trim();
          if (seen.has(url)) continue;
          seen.add(url);
          const slugTitle = slugAndId.replace(/\.\d+$/, '').replace(/-/g, ' ');
          const sim = bestMatchScore([anchorText, slugTitle].filter(Boolean), scoringTitles);
          const adjusted = isSpinoffPenaltyMatch(`${anchorText} ${slugTitle}`, cleanTitles) ? sim - 0.3 : sim;
          candidates.push({ url, score: adjusted });
        }
        candidates.sort((a, b) => b.score - a.score);
        if (candidates[0] && candidates[0].score >= 0.55) {
          winner = candidates[0].url;
        }
      }

      setBoundedCache(mkSeriesCache, cacheKey, winner, 30 * 60 * 1000, 150);
      if (winner) {
        matchedUrl = winner;
        break;
      }
    } catch {
      // Try next variant
    }
  }

  if (!matchedUrl) return [];

  try {
    const res = await axios.get(matchedUrl, {
      headers: { 'User-Agent': BROWSER_UA, Referer: `${MANGAKATANA_BASE}/` },
      timeout: 7500
    });
    const html = String(res.data || '');
    const seriesSlug = matchedUrl.split('/manga/')[1]?.split('/')[0];
    if (!seriesSlug) return [];

    const escapedPrefix = `${MANGAKATANA_BASE}/manga/${seriesSlug}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const chRx = new RegExp(`href="(${escapedPrefix}/c[^"?#]+)"[^>]*>([^<]+)<`, 'gi');
    const rawItems = [];
    const seen = new Set();
    let m;
    while ((m = chRx.exec(html)) !== null) {
      const fullUrl = m[1];
      const relPath = fullUrl.replace(MANGAKATANA_BASE, '');
      const label = decodeHtmlEntities(m[2]).replace(/\s+/g, ' ').trim();
      const numMatch = relPath.match(/\/c(\d+(?:\.\d+)?)/i) || label.match(/(\d+(?:\.\d+)?)/);
      const chNum = numMatch ? numMatch[1] : String(rawItems.length + 1);
      if (seen.has(chNum)) continue;
      seen.add(chNum);
      rawItems.push({
        id: `mk_${Buffer.from(relPath, 'utf8').toString('base64url')}`,
        chapter: chNum,
        title: label && label.toLowerCase() !== `chapter ${chNum}` ? label : `Chapter ${chNum}`,
        volume: null,
        language: 'en',
        source: 'MangaKatana',
        publishAt: null
      });
    }

    rawItems.sort((a, b) => parseFloat(a.chapter) - parseFloat(b.chapter));
    return rawItems;
  } catch {
    return [];
  }
};

/**
 * Search & fetch verified English chapters from MangaPill (maps English titles reliably when Romaji differs).
 */
export const fetchMangaPillChapters = async (titles = []) => {
  const cleanTitles = dedupeCleanTitles(titles);
  if (!cleanTitles.length) return [];

  const searchQueries = buildSearchQueryVariants(cleanTitles);
  const scoringTitles = dedupeCleanTitles([...cleanTitles, ...searchQueries]);
  let matchedPath = null;

  for (const q of searchQueries.slice(0, 3)) {
    const cacheKey = `mp|${normStr(q)}`;
    const cached = mpSeriesCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      matchedPath = cached.payload;
      if (matchedPath) break;
      continue;
    }

    try {
      const res = await axios.get(`${MANGAPILL_BASE}/search`, {
        params: { q },
        headers: { 'User-Agent': BROWSER_UA, Referer: `${MANGAPILL_BASE}/` },
        timeout: 6500
      });
      const html = String(res.data || '');
      const candidates = [];
      const seen = new Set();

      // Capture path AND enclosing card title / subtitle text (MangaPill renders EN alt title right inside the card!)
      const cardRx = /href="(\/manga\/(\d+)\/([^"?#]+))"([\s\S]{0,420}?)<\/a>/gi;
      let m;
      while ((m = cardRx.exec(html)) !== null) {
        const seriesPath = m[1];
        const slug = m[3];
        if (seen.has(seriesPath)) continue;
        seen.add(seriesPath);

        const slugTitle = decodeURIComponent(slug).replace(/-/g, ' ');
        const innerLines = [...m[4].matchAll(/>([^<]{2,120})</g)]
          .map((x) => decodeHtmlEntities(x[1]).trim())
          .filter((t) => t && !/^(manga|manhwa|manhua|oneshot|novel|\d+)$/i.test(t));

        const sim = bestMatchScore([slugTitle, ...innerLines], scoringTitles);
        const combinedText = `${slugTitle} ${innerLines.join(' ')}`;
        const adjusted = isSpinoffPenaltyMatch(combinedText, cleanTitles) ? sim - 0.35 : sim;
        candidates.push({ seriesPath, slugTitle, score: adjusted });
      }

      candidates.sort((a, b) => b.score - a.score);
      const winner = candidates[0] && candidates[0].score >= 0.60 ? candidates[0].seriesPath : null;
      setBoundedCache(mpSeriesCache, cacheKey, winner, 30 * 60 * 1000, 150);
      if (winner) {
        matchedPath = winner;
        break;
      }
    } catch {
      // Try next variant
    }
  }

  if (!matchedPath) return [];

  try {
    const res = await axios.get(`${MANGAPILL_BASE}${matchedPath}`, {
      headers: { 'User-Agent': BROWSER_UA, Referer: `${MANGAPILL_BASE}/` },
      timeout: 7500
    });
    const html = String(res.data || '');
    const chRx = /href="(\/chapters\/[^"]+)"[^>]*>([^<]+)</g;
    const rawItems = [];
    const seen = new Set();
    let m;
    while ((m = chRx.exec(html)) !== null) {
      const chPath = m[1];
      const label = decodeHtmlEntities(m[2]).replace(/\s+/g, ' ').trim();
      const numMatch = label.match(/(\d+(?:\.\d+)?)/);
      const chNum = numMatch ? numMatch[1] : (/prologue/i.test(label) ? '0' : String(rawItems.length + 1));
      if (seen.has(chNum)) continue;
      seen.add(chNum);
      rawItems.push({
        id: `mp_${Buffer.from(chPath, 'utf8').toString('base64url')}`,
        chapter: chNum,
        title: label && label.toLowerCase() !== `chapter ${chNum}` ? label : `Chapter ${chNum}`,
        volume: null,
        language: 'en',
        source: 'MangaPill',
        publishAt: null
      });
    }

    rawItems.sort((a, b) => parseFloat(a.chapter) - parseFloat(b.chapter));
    return rawItems;
  } catch {
    return [];
  }
};

/**
 * Fetch MangaDex chapters for a given language, filtering out 0-page external links.
 */
const fetchMangaDexLangFeed = async (mdId, lang) => {
  let allFeedData = [];
  let offset = 0;
  const limit = 500;

  while (offset < 2500) {
    const feedRes = await axios.get(`${MANGADEX_BASE}/manga/${mdId}/feed`, {
      params: {
        'translatedLanguage[]': lang,
        limit,
        offset,
        'order[chapter]': 'asc',
        'order[volume]': 'asc'
      },
      timeout: 6500,
      validateStatus: (s) => s < 500
    });

    if (feedRes.status === 400 || feedRes.status === 404 || !feedRes.data?.data) {
      break;
    }

    allFeedData.push(...feedRes.data.data);
    if (offset + limit >= (feedRes.data.total || 0)) break;
    offset += limit;
    await new Promise((r) => setTimeout(r, 150));
  }

  const uniqueChapters = [];
  const seenChapters = new Set();

  for (const ch of allFeedData) {
    const attrs = ch?.attributes || {};
    if ((attrs.pages || 0) <= 0 || attrs.externalUrl) continue;
    const chNum = attrs.chapter || '0';
    if (!seenChapters.has(chNum)) {
      seenChapters.add(chNum);
      uniqueChapters.push({
        id: ch.id,
        chapter: chNum,
        title: attrs.title ? attrs.title : `Chapter ${chNum}`,
        volume: attrs.volume,
        language: attrs.translatedLanguage || lang,
        source: 'MangaDex',
        publishAt: attrs.publishAt
      });
    }
  }

  return uniqueChapters;
};

/**
 * Build complete multi-language chapter response across MangaDex, WeebCentral, MangaKatana & MangaPill.
 */
export const resolveMangaChaptersDirectory = async ({
  id,
  lang = 'en',
  title = '',
  altTitle = '',
  alId = '',
  extraTitles = ''
}) => {
  const reqLang = String(lang || 'en').toLowerCase().trim();
  const parsedExtras = String(extraTitles || '')
    .split('|')
    .map((t) => t.trim())
    .filter(Boolean);
  const initialTitles = dedupeCleanTitles([title, altTitle, ...parsedExtras]);
  const cacheKey = `v2|${id}|${reqLang}|${initialTitles[0] || ''}`;

  const cached = chaptersCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  let mdId = UUID_RE.test(String(id || '')) ? String(id) : null;
  if (!mdId && (alId || initialTitles.length > 0)) {
    mdId = await resolveVerifiedMangaDexId({
      alId: alId || (UUID_RE.test(id) ? '' : id),
      titles: initialTitles
    });
  }

  let originalLanguage = 'ja';
  let availableLanguages = [];
  const mdDiscoveredTitles = [];

  if (mdId) {
    try {
      const metaRes = await axios.get(`${MANGADEX_BASE}/manga/${mdId}`, { timeout: 4500 });
      const attrs = metaRes.data?.data?.attributes || {};
      if (attrs.originalLanguage) originalLanguage = attrs.originalLanguage;
      if (Array.isArray(attrs.availableTranslatedLanguages)) {
        availableLanguages = attrs.availableTranslatedLanguages.filter(Boolean);
      }
      // Pull official Romaji / English / Korean aliases directly from MangaDex metadata
      for (const v of Object.values(attrs.title || {})) {
        if (isLatinLike(v)) mdDiscoveredTitles.push(v);
      }
      for (const altObj of attrs.altTitles || []) {
        for (const k of ['en', 'ja-ro', 'ko-ro', 'zh-ro']) {
          if (altObj?.[k]) mdDiscoveredTitles.push(altObj[k]);
        }
      }
    } catch {
      // Optional metadata enrichment
    }
  }

  const expandedTitles = dedupeCleanTitles([...initialTitles, ...mdDiscoveredTitles]);
  const effectiveLang = reqLang === 'raw' ? originalLanguage : reqLang;

  let finalChapters = [];
  let activeSource = null;

  if (effectiveLang === 'en') {
    // Phase 1: Query MangaDex + WeebCentral concurrently
    const [mdRes, wcRes] = await Promise.allSettled([
      mdId ? fetchMangaDexLangFeed(mdId, 'en') : Promise.resolve([]),
      expandedTitles.length > 0 ? fetchWeebCentralChapters(expandedTitles) : Promise.resolve([])
    ]);

    const mdChapters = mdRes.status === 'fulfilled' ? mdRes.value : [];
    let wcChapters = wcRes.status === 'fulfilled' ? wcRes.value : [];

    // Prefer whichever direct CDN provider has more chapters so far
    let directBest = wcChapters.length >= mdChapters.length
      ? { chapters: wcChapters, source: wcChapters.length > 0 ? 'WeebCentral' : null }
      : { chapters: mdChapters, source: mdChapters.length > 0 ? 'MangaDex' : null };

    // Phase 2: When WeebCentral missed or count looks potentially partial/DMCA-capped (<150), check MangaPill & MangaKatana
    let mkChapters = [];
    let mpChapters = [];
    if (expandedTitles.length > 0 && (wcChapters.length === 0 || directBest.chapters.length < 150)) {
      const [mkRes, mpRes] = await Promise.allSettled([
        fetchMangaKatanaChapters(expandedTitles),
        fetchMangaPillChapters(expandedTitles)
      ]);
      mkChapters = mkRes.status === 'fulfilled' ? mkRes.value : [];
      mpChapters = mpRes.status === 'fulfilled' ? mpRes.value : [];

      if (mkChapters.length > directBest.chapters.length) {
        directBest = { chapters: mkChapters, source: 'MangaKatana' };
      }
    }

    // Phase 3: If all direct sources still have < 10 chapters, resolve Romaji/EN aliases via AllManga search and retry
    if (directBest.chapters.length < 10 && mpChapters.length < 10 && expandedTitles.length > 0) {
      const extraAliases = await fetchAllMangaTitleAliases(expandedTitles);
      const enriched = dedupeCleanTitles([...expandedTitles, ...extraAliases]);
      if (enriched.length > expandedTitles.length) {
        const [wcRetry, mkRetry, mpRetry] = await Promise.allSettled([
          fetchWeebCentralChapters(enriched),
          fetchMangaKatanaChapters(enriched),
          fetchMangaPillChapters(enriched)
        ]);
        const wc2 = wcRetry.status === 'fulfilled' ? wcRetry.value : [];
        const mk2 = mkRetry.status === 'fulfilled' ? mkRetry.value : [];
        const mp2 = mpRetry.status === 'fulfilled' ? mpRetry.value : [];
        if (wc2.length > directBest.chapters.length) directBest = { chapters: wc2, source: 'WeebCentral' };
        if (mk2.length > directBest.chapters.length) directBest = { chapters: mk2, source: 'MangaKatana' };
        if (mp2.length > mpChapters.length) mpChapters = mp2;
      }
    }

    // Only switch from direct-CDN sources to MangaPill when MangaPill actually has significantly more chapters (or direct has 0)
    if (directBest.chapters.length === 0 && mpChapters.length > 0) {
      finalChapters = mpChapters;
      activeSource = 'MangaPill';
    } else if (mpChapters.length > directBest.chapters.length + 5) {
      finalChapters = mpChapters;
      activeSource = 'MangaPill';
    } else {
      finalChapters = directBest.chapters;
      activeSource = directBest.source;
    }
  } else {
    if (mdId && effectiveLang) {
      finalChapters = await fetchMangaDexLangFeed(mdId, effectiveLang).catch(() => []);
      activeSource = finalChapters.length > 0 ? 'MangaDex' : null;
    }
  }

  // Build ordered unique available languages list (English + Raw originalLanguage + all MangaDex langs)
  const langSet = new Set();
  if (effectiveLang === 'en' || finalChapters.length > 0 || availableLanguages.includes('en') || expandedTitles.length > 0) {
    langSet.add('en');
  }
  if (originalLanguage && (availableLanguages.includes(originalLanguage) || reqLang === 'raw' || reqLang === originalLanguage)) {
    langSet.add(originalLanguage);
  }
  for (const l of availableLanguages) langSet.add(l);

  const orderedLanguages = [...langSet].map((code) => ({
    code,
    label:
      code === originalLanguage
        ? `${MANGA_LANGUAGE_LABELS[code]?.replace(' (Raw)', '') || code.toUpperCase()} (Raw)`
        : MANGA_LANGUAGE_LABELS[code] || code.toUpperCase(),
    isRaw: code === originalLanguage
  }));

  const payload = {
    chapters: finalChapters,
    language: effectiveLang,
    originalLanguage,
    availableLanguages: orderedLanguages,
    source: activeSource,
    mangadexId: mdId
  };

  setBoundedCache(chaptersCache, cacheKey, payload, CHAPTERS_TTL_MS, 200);
  return payload;
};

/**
 * Resolve fast & HQ page URLs cleanly across WeebCentral, MangaKatana, MangaPill, and MangaDex.
 */
export const resolveChapterPages = async (chapterId) => {
  const idStr = String(chapterId || '').trim();
  const cached = pagesCache.get(idStr);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  if (idStr.startsWith('wc_')) {
    const wcChId = idStr.slice(3);
    const pagesRes = await axios.get(
      `${WEEBCENTRAL_BASE}/chapters/${wcChId}/images?is_prev=False&current_page=1&reading_style=long_strip`,
      {
        headers: { 'User-Agent': BROWSER_UA, Referer: `${WEEBCENTRAL_BASE}/chapters/${wcChId}` },
        timeout: 8000
      }
    );
    const imgs = [...String(pagesRes.data || '').matchAll(/src="(https?:\/\/[^"]+)"/g)]
      .map((m) => m[1])
      .filter((u) => !u.includes('/static/images/'))
      .map((imgUrl) => signMangaImageUrl(imgUrl, 'wc'));

    const payload = {
      hash: wcChId,
      pages: imgs,
      hqPages: imgs,
      source: 'WeebCentral'
    };
    setBoundedCache(pagesCache, idStr, payload, PAGES_TTL_MS, 150);
    return payload;
  }

  if (idStr.startsWith('mk_')) {
    const relPath = Buffer.from(idStr.slice(3), 'base64url').toString('utf8');
    if (!relPath.startsWith('/manga/')) {
      throw new Error('Invalid MangaKatana chapter path');
    }
    const pagesRes = await axios.get(`${MANGAKATANA_BASE}${relPath}`, {
      headers: { 'User-Agent': BROWSER_UA, Referer: `${MANGAKATANA_BASE}/` },
      timeout: 8000
    });
    const html = String(pagesRes.data || '');
    const thzqMatch = html.match(/var\s+thzq\s*=\s*\[([^\]]+)\]/);
    let rawImgs = thzqMatch
      ? [...thzqMatch[1].matchAll(/['"](https?:\/\/[^'"]+)['"]/g)].map((m) => m[1])
      : [];
    if (rawImgs.length === 0) {
      rawImgs = [...html.matchAll(/data-src="(https?:\/\/i\d*\.mangakatana\.com\/[^"]+)"/g)].map((m) => m[1]);
    }
    const proxiedImgs = rawImgs.map((imgUrl) => signMangaImageUrl(imgUrl, 'mk'));

    const payload = {
      hash: relPath,
      pages: proxiedImgs,
      hqPages: proxiedImgs,
      source: 'MangaKatana'
    };
    setBoundedCache(pagesCache, idStr, payload, PAGES_TTL_MS, 150);
    return payload;
  }

  if (idStr.startsWith('mp_')) {
    const chPath = Buffer.from(idStr.slice(3), 'base64url').toString('utf8');
    if (!chPath.startsWith('/chapters/')) {
      throw new Error('Invalid MangaPill chapter path');
    }
    const pagesRes = await axios.get(`${MANGAPILL_BASE}${chPath}`, {
      headers: { 'User-Agent': BROWSER_UA, Referer: `${MANGAPILL_BASE}/` },
      timeout: 8000
    });
    const html = String(pagesRes.data || '');
    const rawImgs = [...html.matchAll(/data-src="(https?:\/\/[^"]+)"/g)]
      .map((m) => m[1])
      .filter((u) => !u.includes('/static/'));

    // Route MangaPill CDN images through our signed image proxy to inject required Referer
    const proxiedImgs = rawImgs.map((imgUrl) => signMangaImageUrl(imgUrl, 'mp'));

    const payload = {
      hash: chPath,
      pages: proxiedImgs,
      hqPages: proxiedImgs,
      source: 'MangaPill'
    };
    setBoundedCache(pagesCache, idStr, payload, PAGES_TTL_MS, 150);
    return payload;
  }

  const pagesRes = await axios.get(`${MANGADEX_BASE}/at-home/server/${idStr}`, { timeout: 6500 });
  const { baseUrl, chapter } = pagesRes.data;
  const dataSaverFiles = Array.isArray(chapter?.dataSaver) && chapter.dataSaver.length > 0
    ? chapter.dataSaver
    : (chapter?.data || []);
  const hqFiles = chapter?.data || [];

  const fastPages = dataSaverFiles.map((fileName) => `${baseUrl}/data-saver/${chapter.hash}/${fileName}`);
  const hqPages = hqFiles.map((fileName) => `${baseUrl}/data/${chapter.hash}/${fileName}`);

  const payload = {
    hash: chapter.hash,
    pages: fastPages.length > 0 ? fastPages : hqPages,
    hqPages: hqPages.length > 0 ? hqPages : fastPages,
    source: 'MangaDex'
  };

  setBoundedCache(pagesCache, idStr, payload, PAGES_TTL_MS, 150);
  return payload;
};

/**
 * Fetch an image safely from allowlisted manga CDN hosts with provider-appropriate Referer headers.
 */
export const fetchProxiedMangaImage = async (rawUrl, providerCode = 'mp', sig = '') => {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    const err = new Error('Invalid image URL');
    err.statusCode = 400;
    throw err;
  }

  if (parsed.protocol !== 'https:') {
    const err = new Error('Only HTTPS image URLs are allowed');
    err.statusCode = 400;
    throw err;
  }

  const host = parsed.hostname.toLowerCase();
  const isPrivateOrLocal =
    host === 'localhost' ||
    host.includes(':') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host);

  if (isPrivateOrLocal) {
    const err = new Error('Untrusted image host');
    err.statusCode = 403;
    throw err;
  }

  const expectedSig = computeImageProxySig(String(rawUrl), String(providerCode));
  const hasValidSig =
    typeof sig === 'string' &&
    sig.length === expectedSig.length &&
    crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expectedSig, 'utf8'));
  const isAllowlistedDomain = ALLOWED_PROXY_DOMAINS.some((dom) => host === dom || host.endsWith(`.${dom}`));

  if (!hasValidSig && !isAllowlistedDomain) {
    const err = new Error('Untrusted image host');
    err.statusCode = 403;
    throw err;
  }

  const cacheKey = `${providerCode}|${parsed.toString()}`;
  const cached = proxyImageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const refererMap = {
    mp: `${MANGAPILL_BASE}/`,
    mk: `${MANGAKATANA_BASE}/`,
    wc: `${WEEBCENTRAL_BASE}/`,
    md: `${MANGADEX_BASE}/`
  };
  const referer = refererMap[providerCode] || `${MANGAPILL_BASE}/`;

  let response = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await axios.get(parsed.toString(), {
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': BROWSER_UA,
          Referer: referer,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        },
        timeout: 12000
      });
      if (response.status >= 200 && response.status < 300) break;
    } catch (e) {
      lastErr = e;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 200));
    }
  }

  if (!response || !response.data) {
    const err = new Error(lastErr?.message || 'Upstream image request failed');
    err.statusCode = 502;
    throw err;
  }

  const buf = Buffer.from(response.data);
  const detectedMime = sniffImageMimeType(buf, response.headers?.['content-type']);
  if (!detectedMime) {
    const err = new Error('Upstream response is not an image');
    err.statusCode = 502;
    throw err;
  }

  const payload = { buffer: buf, contentType: detectedMime };
  if (buf.length <= 2_500_000) {
    setBoundedCache(proxyImageCache, cacheKey, payload, IMAGE_TTL_MS, 60);
  }
  return payload;
};
