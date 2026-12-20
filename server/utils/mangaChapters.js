import axios from 'axios';

const MANGADEX_BASE = 'https://api.mangadex.org';
const WEEBCENTRAL_BASE = 'https://weebcentral.com';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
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
const chaptersCache = new Map(); // `${id}|${lang}` -> { payload, expiresAt }
const pagesCache = new Map();    // chapterId -> { payload, expiresAt }
const wcSeriesCache = new Map(); // normTitle -> { wcId, slug, title, expiresAt }
const CHAPTERS_TTL_MS = 10 * 60 * 1000;
const PAGES_TTL_MS = 12 * 60 * 1000;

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

const buildWeebCentralSearchQueries = (titles = []) => {
  const queries = [];
  const pushUnique = (q) => {
    const clean = String(q || '').replace(/\s+/g, ' ').trim();
    if (clean.length >= 2 && !queries.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      queries.push(clean);
    }
  };

  // Pass 1: Keep all caller-supplied titles first (e.g. "Omniscient Reader's Viewpoint", "Omniscient Reader")
  for (const raw of titles) {
    pushUnique(raw);
  }
  // Pass 2: Punctuation / apostrophe stripped variants for search engines like WeebCentral
  for (const raw of titles) {
    const t = String(raw || '').trim();
    if (t.length < 2) continue;
    const beforeColon = t.split(/[:(\[]/)[0].trim();
    pushUnique(beforeColon.replace(/['’`]s\b/gi, '').replace(/['’`]/g, ''));
    pushUnique(beforeColon.replace(/['’`]/g, ''));
    const singularWords = beforeColon.replace(/['’`]s\b/gi, '').replace(/['’`]/g, '').split(/\s+/).filter(Boolean);
    if (singularWords.length >= 3) pushUnique(singularWords.slice(0, 2).join(' '));
  }
  return queries;
};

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

/**
 * Resolve MangaDex UUID from an AniList ID + title(s), avoiding sequel/spinoff false positives.
 */
export const resolveVerifiedMangaDexId = async ({ alId = '', titles = [] }) => {
  const cleanTitles = [...new Set(titles.map((t) => String(t || '').trim()).filter((t) => t.length >= 2))];
  for (const q of cleanTitles.slice(0, 2)) {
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

      // Score by exact/closest title match (penalizes sequel words if query didn't include them)
      let bestId = null;
      let bestScore = 0.55;
      for (const cand of list) {
        const candTitles = [
          cand.attributes?.title?.en,
          ...Object.values(cand.attributes?.title || {}),
          ...(cand.attributes?.altTitles || []).flatMap((obj) => Object.values(obj || {}))
        ].filter(Boolean);

        let topTitleSim = 0;
        for (const ct of candTitles) {
          for (const qt of cleanTitles) {
            const sim = titleTokenScore(ct, qt);
            if (sim > topTitleSim) topTitleSim = sim;
          }
        }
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
 * Search & fetch verified English chapters from WeebCentral when MangaDex lacks readable EN chapters.
 */
export const fetchWeebCentralChapters = async (titles = []) => {
  const cleanTitles = [...new Set(titles.map((t) => String(t || '').trim()).filter((t) => t.length >= 2))];
  if (!cleanTitles.length) return [];

  const searchQueries = buildWeebCentralSearchQueries(cleanTitles);
  const scoringTitles = [...new Set([...cleanTitles, ...searchQueries])];
  let matchedSeries = null;

  for (const q of searchQueries.slice(0, 6)) {
    const cacheKey = normStr(q);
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

      // Match series anchor blocks cleanly
      const linkRegex = /href="https:\/\/weebcentral\.com\/series\/([A-Za-z0-9]+)\/([^"?#]+)"/g;
      let match;
      while ((match = linkRegex.exec(html)) !== null) {
        const wcId = match[1];
        const slug = match[2];
        if (seenIds.has(wcId)) continue;
        seenIds.add(wcId);
        const slugTitle = decodeURIComponent(slug).replace(/-/g, ' ');
        let bestSim = 0;
        for (const qt of scoringTitles) {
          const s = titleTokenScore(slugTitle, qt);
          if (s > bestSim) bestSim = s;
        }
        // Reject Volume/Novel alternates slightly unless requested
        const isAltEdition = /\b(novel|colored)\b/i.test(slugTitle) && !cleanTitles.some((t) => /\b(novel|colored)\b/i.test(t));
        const adjustedSim = isAltEdition ? bestSim - 0.15 : bestSim;
        candidates.push({ wcId, slug, slugTitle, score: adjustedSim });
      }

      candidates.sort((a, b) => b.score - a.score);
      const winner = candidates[0] && candidates[0].score >= 0.45 ? candidates[0] : null;
      setBoundedCache(wcSeriesCache, cacheKey, winner, 30 * 60 * 1000, 150);
      if (winner) {
        matchedSeries = winner;
        break;
      }
    } catch {
      // Try next candidate query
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

    // WeebCentral lists latest-first; reverse so multi-season episodes stay in exact oldest-first chronological order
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

    // Deduplicate same chapter number cleanly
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

  // Only include genuinely readable chapters (with hosted pages > 0 and NOT external redirect stubs)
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
 * Build complete multi-language chapter response with automatic English backfill.
 */
export const resolveMangaChaptersDirectory = async ({
  id,
  lang = 'en',
  title = '',
  altTitle = '',
  alId = ''
}) => {
  const reqLang = String(lang || 'en').toLowerCase().trim();
  const titleList = [title, altTitle].filter((t) => String(t || '').trim().length >= 2);
  const cacheKey = `${id}|${reqLang}|${titleList[0] || ''}`;

  const cached = chaptersCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  let mdId = UUID_RE.test(String(id || '')) ? String(id) : null;
  if (!mdId && (alId || titleList.length > 0)) {
    mdId = await resolveVerifiedMangaDexId({
      alId: alId || (UUID_RE.test(id) ? '' : id),
      titles: titleList
    });
  }

  let originalLanguage = 'ja';
  let availableLanguages = [];

  if (mdId) {
    try {
      const metaRes = await axios.get(`${MANGADEX_BASE}/manga/${mdId}`, { timeout: 4500 });
      const attrs = metaRes.data?.data?.attributes || {};
      if (attrs.originalLanguage) originalLanguage = attrs.originalLanguage;
      if (Array.isArray(attrs.availableTranslatedLanguages)) {
        availableLanguages = attrs.availableTranslatedLanguages.filter(Boolean);
      }
    } catch {
      // Optional metadata enrichment
    }
  }

  // "raw" resolves cleanly to originalLanguage (ja/ko/zh)
  const effectiveLang = reqLang === 'raw' ? originalLanguage : reqLang;

  let mdChapters = [];
  if (mdId && effectiveLang) {
    mdChapters = await fetchMangaDexLangFeed(mdId, effectiveLang).catch(() => []);
  }

  let finalChapters = mdChapters;
  let activeSource = mdChapters.length > 0 ? 'MangaDex' : null;

  // When requesting English, automatically check WeebCentral if MangaDex has no readable EN
  // chapters or only a small partial sample (<15 chapters, typical of licensed series)
  if (effectiveLang === 'en' && titleList.length > 0 && mdChapters.length < 15) {
    const wcChapters = await fetchWeebCentralChapters(titleList);
    if (wcChapters.length > mdChapters.length) {
      finalChapters = wcChapters;
      activeSource = 'WeebCentral';
    }
  }

  // Build ordered unique available languages list (English + Raw originalLanguage + all MangaDex langs)
  const langSet = new Set();
  if (effectiveLang === 'en' || finalChapters.length > 0 || availableLanguages.includes('en') || titleList.length > 0) {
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
 * Resolve fast & HQ page URLs for both MangaDex and WeebCentral chapters cleanly with in-memory cache.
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
      .filter((u) => !u.includes('/static/images/'));

    const payload = {
      hash: wcChId,
      pages: imgs,
      hqPages: imgs,
      source: 'WeebCentral'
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
