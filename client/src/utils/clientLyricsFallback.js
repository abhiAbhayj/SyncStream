/**
 * Browser-direct strict LRCLIB fallback when the backend is sleeping, rate-limited,
 * or only returned plain/empty lyrics. Enforces the same strict title, multi-artist,
 * and duration verification rules so wrong-song lyrics are never shown.
 */

const isLikelyLabel = (name) => {
  if (!name) return false;
  return (
    /^(?:various artists|unknown artist|youtube artist|official|various)$/i.test(name.trim()) ||
    /\b(?:sony\s*music|t-?series|zee\s*music|yash\s*raj|yrf|tips\s*(?:official|music)|saregama|speed\s*records|white\s*hill|desi\s*melodies|aniplex|crunchyroll|toho\s*animation|kadokawa|avex|def\s*jam|warner|universal\s*music|atlantic\s*records|columbia\s*records|republic|interscope|coke\s*studio|spinnin|monstercat|ncs)\b/i.test(name) ||
    /\b(?:records|entertainment|music\s*(?:india|company)|official\s*channel)\s*$/i.test(name)
  );
};

const cleanSingleArtist = (raw) =>
  String(raw || '')
    .replace(/\s*-\s*topic\s*$/i, '')
    .replace(/\s*vevo\s*$/i, '')
    .replace(/\s*official\s*$/i, '')
    .replace(/(?<=\S)official$/i, '')
    .replace(/\s+(?:records|music|tv|channel|audio|lyrics)\s*$/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

const extractArtists = (rawArtist) => {
  if (!rawArtist) return { allArtists: [], isLabelOnly: false };
  const parts = String(rawArtist)
    .split(/\s*(?:,|;|\/|\s+&\s+|\s+(?:feat\.?|ft\.?|featuring|with)\s+)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const nonLabel = [];
  const labelOnly = [];
  const seen = new Set();
  for (const part of parts) {
    const lbl = isLikelyLabel(part);
    const cleaned = lbl ? part : cleanSingleArtist(part);
    if (!cleaned) continue;
    const k = cleaned.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    (lbl ? labelOnly : nonLabel).push(cleaned);
  }
  return nonLabel.length > 0
    ? { allArtists: nonLabel.slice(0, 6), isLabelOnly: false }
    : { allArtists: labelOnly.slice(0, 6), isLabelOnly: true };
};

const stripTags = (str) =>
  String(str || '')
    .replace(/\s*[\(\[]\s*(?:from\s+(?:'{1,2}|["“‘])?[^"”'’\)\]]*(?:'{1,2}|["”’])?|theme\s+from[^)\]]*|original\s+(?:motion\s+picture\s+|television\s+)?soundtrack[^)\]]*|ost[^)\]]*|mgm\s*series[^)\]]*|tv\s*series[^)\]]*)\s*[\)\]]/gi, '')
    .replace(/\s*-\s*(?:from\s+(?:'{1,2}|["“‘])?[^"”'’\n]+(?:'{1,2}|["”’])?|from\s+the\s+(?:original\s+)?(?:television|tv)\s*series[^\n]*|theme\s+from[^\n]*)/gi, '')
    .replace(/\s*[\(\[]\s*(?:official\s*(?:music\s*)?(?:lyric\s*)?(?:video|audio)?|music\s*video|lyric\s*video|audio(?:\s*song)?|full\s*(?:song|audio|video)|hd|4k|visualizer|remastered(?:\s+\d{4})?|lyrics?|lyrical|extended(?:\s*version)?|tv\s*size|anime\s*version|film\s*version|single\s*version|album\s*version|radio\s*edit|duet(?:\s*version)?|male\s*version|female\s*version|unplugged|acoustic|hindi|tamil|telugu|kannada|malayalam|punjabi|english|feat\.?[^)\]]*|ft\.?[^)\]]*|with\s+[^)\]]*|remix[^)\]]*|live[^)\]]*|[^)\]]*\b(?:op|ed|opening|ending)\b(?:\s*\d+)?)\s*[\)\]]/gi, '')
    .replace(/\s*-\s*(?:official\s*(?:music\s*)?(?:video|audio)|official\s*audio|lyrics?\s*video|hd|4k|visualizer|full\s*(?:song|video|audio)|lyrical)\s*$/gi, '')
    .replace(/\b(lyrical|official\s*video|music\s*video|full\s*song|visualizer|audio\s*song)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s\-|]+$/, '')
    .trim();

const cleanTitleClient = (rawTitle, knownArtists) => {
  let title = String(rawTitle || '').trim();
  const embedded = [];
  const effectiveKnown = knownArtists.filter((a) => !isLikelyLabel(a));

  if (title.includes('|')) {
    const parts = title.split('|').map((s) => s.trim()).filter(Boolean);
    if (
      parts.length >= 2 &&
      !parts[0].includes(' - ') &&
      /\b(?:opening|ending|ost|soundtrack|theme|episode|ep\.?\s*\d+|trailer)\b/i.test(parts[0]) &&
      !/\b(?:official|video|audio|lyrics|ft\.?|feat\.?|records|channel|label|hd|4k)\b/i.test(parts[1])
    ) {
      title = parts[1];
    } else {
      title = parts[0];
    }
  }

  const byMatch = title.match(/^(.{3,80}?)\s+by\s+([^\(\[\-|]{2,50})$/i);
  if (byMatch && effectiveKnown.length > 0) {
    const byLower = byMatch[2].trim().toLowerCase();
    if (effectiveKnown.some((ka) => byLower.includes(ka.toLowerCase()) || ka.toLowerCase().includes(byLower))) {
      embedded.push(...extractArtists(byMatch[2]).allArtists);
      title = byMatch[1].trim();
    }
  }

  const hyphen = title.match(/^([^\(\[\-]{2,70}?)\s+-\s+(.+)$/);
  if (hyphen) {
    const lhs = hyphen[1].trim();
    const rhs = hyphen[2].trim();
    const lhsL = lhs.toLowerCase();
    const rhsPlain = rhs.replace(/[\(\[][^\)\]]*[\)\]]/g, '').trim();
    const isSeries = /^(from\s*opening|theme\s*song|ost|intro|opening|ending|insert\s*song)\b/.test(lhsL);
    const isVer = /^(?:(?:[\w]+\s+)?version|reprise|remix|unplugged|acoustic|live|slowed|lo-?fi|instrumental|tv\s*size|radio\s*edit|extended|karaoke|part\s*\d+|pt\.?\s*\d+|from\b|feat\.?|ft\.?)\b/i.test(rhsPlain);
    if (isSeries) {
      title = rhs;
    } else if (!isVer) {
      if (effectiveKnown.some((ka) => lhsL.includes(ka.toLowerCase()) || ka.toLowerCase().includes(lhsL))) {
        embedded.push(...extractArtists(lhs).allArtists);
        title = rhs;
      } else if (rhsPlain && effectiveKnown.some((ka) => rhsPlain.toLowerCase().includes(ka.toLowerCase()) || ka.toLowerCase().includes(rhsPlain.toLowerCase()))) {
        embedded.push(...extractArtists(rhsPlain).allArtists);
        title = `${lhs} ${rhs.slice(rhsPlain.length)}`.trim();
      } else if (effectiveKnown.length === 0 && lhs.split(/\s+/).length <= 6 && !/[\(\[]/.test(lhs)) {
        embedded.push(...extractArtists(lhs).allArtists);
        title = rhs;
      }
    }
  }

  const cleaned = stripTags(title) || stripTags(rawTitle) || String(rawTitle || '').trim();
  return { cleanTitle: cleaned, embeddedArtists: [...new Set(embedded)] };
};

const tokenSim = (a, b) => {
  const norm = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const nA = norm(a);
  const nB = norm(b);
  if (!nA || !nB) return 0;
  const cA = nA.replace(/\s+/g, '');
  const cB = nB.replace(/\s+/g, '');
  if (cA.length >= 4 && cA === cB) return 0.96;
  const sA = new Set(nA.split(' ').filter(Boolean));
  const sB = new Set(nB.split(' ').filter(Boolean));
  if (!sA.size || !sB.size) return 0;
  let inter = 0;
  for (const t of sA) if (sB.has(t)) inter++;
  return inter / new Set([...sA, ...sB]).size;
};

const scoreCand = (cand, targetTitle, targetArtists, targetDur) => {
  if (!cand || cand.instrumental) return -1;
  const candTitle = cand.trackName || '';
  const candArtist = cand.artistName || '';
  const candDur = Number(cand.duration) || 0;
  const candClean = cleanTitleClient(candTitle, extractArtists(candArtist).allArtists).cleanTitle;
  const targetClean = stripTags(targetTitle) || targetTitle;

  const titleSim = Math.max(tokenSim(candTitle, targetTitle), tokenSim(candClean, targetClean));
  const isDeriv = (s) => /\b(karaoke|instrumental|8d\s*audio|slowed|reverb|nightcore|sped\s*up|tribute)\b/i.test(s || '');
  if (!isDeriv(targetTitle) && isDeriv(candTitle)) return -1;

  const validTargets = targetArtists.filter((a) => !isLikelyLabel(a));
  let artistSim = validTargets.length ? 0 : 0.5;
  if (validTargets.length && candArtist) {
    artistSim = tokenSim(candArtist, validTargets.join(' '));
    const candParts = extractArtists(candArtist).allArtists;
    for (const t of validTargets) {
      artistSim = Math.max(artistSim, tokenSim(candArtist, t));
      for (const cp of candParts) artistSim = Math.max(artistSim, tokenSim(cp, t));
    }
  }

  if (titleSim < (validTargets.length ? 0.35 : 0.55)) return -1;
  if (validTargets.length && candArtist && artistSim < 0.15) return -1;

  const durDelta = targetDur > 0 && candDur > 0 ? Math.abs(candDur - targetDur) : 999;
  const strong = titleSim >= 0.85 && artistSim >= 0.7;
  const maxDur = strong ? Math.max(45, Math.round(targetDur * 0.2)) : 30;
  if (targetDur > 0 && candDur > 0 && durDelta > maxDur) return -1;

  const durScore = durDelta < 999 ? Math.max(0, 1 - durDelta / maxDur) : 0.5;
  return titleSim * 0.52 + artistSim * 0.33 + durScore * 0.15;
};

const parseLrcClient = (lrcStr) => {
  if (!lrcStr) return [];
  const offMatch = lrcStr.match(/\[offset\s*:\s*([+-]?\d+)\s*\]/i);
  const offSec = offMatch ? (parseInt(offMatch[1], 10) || 0) / 1000 : 0;
  const out = [];
  for (const line of lrcStr.split(/\r?\n|\r|\u2028|\u2029/)) {
    if (!line) continue;
    const regex = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    const times = [];
    let m;
    while ((m = regex.exec(line)) !== null) {
      const ms = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0;
      times.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + ms);
    }
    if (!times.length) continue;
    const text = line
      .replace(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g, '')
      .replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    for (const t of times) {
      out.push({ time: Math.max(0, Number((t - offSec).toFixed(3))), text });
    }
  }
  return out.sort((a, b) => a.time - b.time);
};

export const fetchClientDirectLrclibLyrics = async ({ title, artist = '', duration = 0 }) => {
  if (!title) return null;
  const artistInfo = extractArtists(artist);
  const { cleanTitle, embeddedArtists } = cleanTitleClient(title, artistInfo.allArtists);
  const effectiveArtists = !artistInfo.isLabelOnly && artistInfo.allArtists.length
    ? artistInfo.allArtists
    : embeddedArtists;
  const primary = effectiveArtists[0] || '';
  const targetDur = Math.round(Number(duration) || 0);

  const fetchJson = async (url, timeoutMs = 4500) => {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(tid);
    }
  };

  if (primary) {
    let getUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(primary)}`;
    if (targetDur > 0) getUrl += `&duration=${targetDur}`;
    const exact = await fetchJson(getUrl, 3500);
    if (exact?.syncedLyrics && scoreCand(exact, cleanTitle, effectiveArtists, targetDur) >= 0) {
      const parsed = parseLrcClient(exact.syncedLyrics);
      if (parsed.filter((l) => Boolean(l.text)).length >= 2) {
        return {
          has_lyrics: true,
          synced: true,
          syncedLyrics: parsed,
          plainLyrics: exact.plainLyrics || '',
          source: 'LRCLIB'
        };
      }
    }
  }

  const urls = [];
  if (primary) {
    urls.push(`https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(primary)}`);
  }
  if (effectiveArtists.length > 1) {
    urls.push(`https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${effectiveArtists[1]}`)}`);
  }
  urls.push(`https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`);

  const lists = await Promise.all([...new Set(urls)].map((u) => fetchJson(u, 4500)));
  const pool = lists.flat().filter(Boolean);

  let bestSynced = null;
  let bestSyncedScore = 0.36;
  let bestPlain = null;
  let bestPlainScore = 0.36;

  for (const cand of pool) {
    const s = scoreCand(cand, cleanTitle, effectiveArtists, targetDur);
    if (s < 0) continue;
    const parsed = cand.syncedLyrics ? parseLrcClient(cand.syncedLyrics) : [];
    const nonEmpty = parsed.filter((l) => Boolean(l.text)).length;
    if (nonEmpty >= 2) {
      const bonus = nonEmpty >= 6 ? 0.03 : 0;
      if (s + bonus > bestSyncedScore) {
        bestSynced = { ...cand, _parsed: parsed };
        bestSyncedScore = s + bonus;
      }
    } else if (cand.plainLyrics && cand.plainLyrics.trim().length > 20 && s > bestPlainScore) {
      bestPlain = cand;
      bestPlainScore = s;
    }
  }

  if (bestSynced) {
    return {
      has_lyrics: true,
      synced: true,
      syncedLyrics: bestSynced._parsed,
      plainLyrics: bestSynced.plainLyrics || '',
      source: 'LRCLIB'
    };
  }
  if (bestPlain) {
    return {
      has_lyrics: true,
      synced: false,
      syncedLyrics: [],
      plainLyrics: bestPlain.plainLyrics,
      source: 'LRCLIB'
    };
  }
  return null;
};
