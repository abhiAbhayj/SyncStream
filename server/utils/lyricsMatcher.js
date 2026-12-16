/**
 * Shared lyrics matching, cleaning, scoring, and multi-timestamp LRC parser.
 * Used by both server/controllers/musicController.js and test/lyrics_integration.js.
 */

const decodeBasicHtml = (str) => {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&copy;/g, '©');
};

/**
 * Parse duration inputs coming as seconds (number/string), ms (>20000), or "MM:SS"/"HH:MM:SS".
 */
export const parseDurationSecondsInput = (rawDur) => {
  if (rawDur === undefined || rawDur === null || rawDur === '') return 0;
  if (typeof rawDur === 'number') {
    if (!Number.isFinite(rawDur) || rawDur <= 0) return 0;
    return rawDur > 20000 ? Math.round(rawDur / 1000) : Math.round(rawDur);
  }
  const str = String(rawDur).trim();
  if (!str) return 0;
  if (str.includes(':')) {
    const parts = str.split(':').map((p) => parseInt(p, 10));
    if (parts.some((n) => Number.isNaN(n))) return 0;
    if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
    if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
  }
  const num = parseFloat(str);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num > 20000 ? Math.round(num / 1000) : Math.round(num);
};

/**
 * Identify record labels, YouTube channels, and generic credits that are NOT actual vocalists.
 */
export const isLikelyLabelOrChannel = (name) => {
  if (!name || typeof name !== 'string') return false;
  const s = name.toLowerCase().trim();
  if (!s) return false;
  if (
    /^(?:various artists|unknown artist|youtube artist|official|various)$/i.test(s) ||
    /\b(?:sony\s*music|t-?series|zee\s*music|yash\s*raj|yrf|tips\s*(?:official|music)|saregama|speed\s*records|white\s*hill|desi\s*melodies|aniplex|crunchyroll|toho\s*animation|kadokawa|avex|def\s*jam|warner\s*(?:music|records)|universal\s*music|atlantic\s*records|columbia\s*records|republic\s*records|interscope|rca\s*records|epic\s*records|coke\s*studio|spinnin|monstercat|ncs|trap\s*nation)\b/i.test(s) ||
    /\b(?:records|entertainment|music\s*(?:india|company|world|house)|official\s*channel)\s*$/i.test(s)
  ) {
    return true;
  }
  return false;
};

/**
 * Clean a single artist segment without discarding co-artists.
 */
const cleanSingleArtistSegment = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  return decodeBasicHtml(raw)
    .replace(/\s*-\s*topic\s*$/i, '')
    .replace(/\s*vevo\s*$/i, '')
    .replace(/\s*official\s*$/i, '')
    .replace(/(?<=\S)official$/i, '')
    .replace(/\s+(?:records|music|tv|channel|audio|lyrics)\s*$/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

/**
 * Split multi-artist string ("Rito Riba, Siddhant Kaushal", "Pritam, Arijit Singh") into structured list.
 */
export const extractArtistList = (rawArtist) => {
  if (!rawArtist || typeof rawArtist !== 'string') {
    return { primaryArtist: '', allArtists: [], isLabelOnly: false };
  }

  const decoded = decodeBasicHtml(rawArtist).trim();
  if (!decoded) {
    return { primaryArtist: '', allArtists: [], isLabelOnly: false };
  }

  const rawParts = decoded
    .split(/\s*(?:,|;|\/|\s+&\s+|\s+(?:feat\.?|ft\.?|featuring|with)\s+)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const nonLabel = [];
  const labelOnly = [];
  const seen = new Set();

  for (const part of rawParts) {
    const labelCheck = isLikelyLabelOrChannel(part);
    const cleaned = labelCheck ? part.trim() : cleanSingleArtistSegment(part);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    if (labelCheck) {
      labelOnly.push(cleaned);
    } else {
      nonLabel.push(cleaned);
    }
  }

  if (nonLabel.length > 0) {
    return {
      primaryArtist: nonLabel[0],
      allArtists: nonLabel.slice(0, 8),
      isLabelOnly: false
    };
  }

  return {
    primaryArtist: labelOnly[0] || cleanSingleArtistSegment(decoded),
    allArtists: labelOnly.slice(0, 8),
    isLabelOnly: true
  };
};

/**
 * Backwards-compatible primary artist cleaner.
 */
export const cleanLyricsArtist = (rawArtist) => extractArtistList(rawArtist).primaryArtist;

const stripParensAndAttribution = (str) => {
  if (!str) return '';
  let title = str
    // Strip movie/show/OST parentheticals & bracket tags (handles straight, curly, and double-single quotes ''Leo'')
    .replace(/\s*[\(\[]\s*(?:from\s+(?:'{1,2}|["“‘])?[^"”'’\)\]]*(?:'{1,2}|["”’])?|theme\s+from[^)\]]*|original\s+(?:motion\s+picture\s+|television\s+)?soundtrack[^)\]]*|ost[^)\]]*|mgm\s*series[^)\]]*|tv\s*series[^)\]]*)\s*[\)\]]/gi, '')
    .replace(/\s*-\s*(?:from\s+(?:'{1,2}|["“‘])?[^"”'’\n]+(?:'{1,2}|["”’])?|from\s+the\s+(?:original\s+)?(?:television|tv)\s*series[^\n]*|from\s+the\s+film[^\n]*|theme\s+from[^\n]*)/gi, '')
    // Strip release/version/YouTube/Anime SEO parentheticals & brackets
    .replace(/\s*[\(\[]\s*(?:official\s*(?:music\s*)?(?:lyric\s*)?(?:video|audio)?|music\s*video|lyric\s*video|audio(?:\s*song)?|full\s*(?:song|audio|video)|hd|4k|visualizer|remastered(?:\s+\d{4})?|lyrics?|lyrical|extended(?:\s*version)?|tv\s*size|anime\s*version|film\s*version|single\s*version|album\s*version|radio\s*edit|duet(?:\s*version)?|male\s*version|female\s*version|unplugged|acoustic|hindi|tamil|telugu|kannada|malayalam|punjabi|english|feat\.?[^)\]]*|ft\.?[^)\]]*|with\s+[^)\]]*|remix[^)\]]*|live[^)\]]*|[^)\]]*\b(?:op|ed|opening|ending)\b(?:\s*\d+)?)\s*[\)\]]/gi, '')
    .replace(/\s*-\s*(?:official\s*(?:music\s*)?(?:video|audio)|official\s*audio|lyrics?\s*video|hd|4k|visualizer|full\s*(?:song|video|audio)|lyrical)\s*$/gi, '')
    .trim();

  title = title
    .replace(/\b(lyrical|official\s*video|music\s*video|full\s*song|visualizer|audio\s*song)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s\-|]+$/, '')
    .trim();

  return title;
};

/**
 * Clean a raw track title from JioSaavn, YouTube, or user input.
 * Safely separates "Artist - Song" AND inverted "Song - Artist (OST)" patterns.
 */
export const cleanLyricsTitle = (rawTitle, knownArtistsInput) => {
  if (!rawTitle) return { cleanTitle: '', altTitle: '', embeddedArtists: [], embeddedArtist: null };

  let title = decodeBasicHtml(rawTitle).trim();
  let embeddedArtists = [];

  const knownInfo = Array.isArray(knownArtistsInput)
    ? { allArtists: knownArtistsInput.filter(Boolean), isLabelOnly: knownArtistsInput.every(isLikelyLabelOrChannel) }
    : extractArtistList(knownArtistsInput || '');
  const effectiveKnown = knownInfo.isLabelOnly ? [] : knownInfo.allArtists;

  // Extract trailing Ft./Feat. info inside pipes before resolving pipe segments
  const pipeFeatMatch = title.match(/\|\s*(?:feat\.?|ft\.?)\s+([^|\(\[]+)/i);
  if (pipeFeatMatch) {
    const extra = extractArtistList(pipeFeatMatch[1]).allArtists;
    if (extra.length) embeddedArtists.push(...extra);
  }

  // Handle "Series Opening/OST | Actual Song Title" (e.g. "Naruto Shippuden Opening 3 | Blue Bird")
  if (title.includes('|')) {
    const pipeParts = title.split('|').map((s) => s.trim()).filter(Boolean);
    if (
      pipeParts.length >= 2 &&
      !pipeParts[0].includes(' - ') &&
      /\b(?:opening|ending|ost|soundtrack|theme|episode|ep\.?\s*\d+|trailer)\b/i.test(pipeParts[0]) &&
      !/\b(?:official|video|audio|lyrics|ft\.?|feat\.?|records|channel|label|hd|4k)\b/i.test(pipeParts[1])
    ) {
      title = pipeParts[1];
    } else {
      title = pipeParts[0];
    }
  }

  // Extract trailing "Title by Artist" ONLY when the trailing artist verifiably matches known artists (protects titles like "Stand by Me")
  const byMatch = title.match(/^(.{3,80}?)\s+by\s+([^\(\[\-|]{2,50})$/i);
  if (byMatch && effectiveKnown.length > 0) {
    const candidateSong = byMatch[1].trim();
    const candidateByArtist = byMatch[2].trim();
    const byLower = candidateByArtist.toLowerCase();
    const matchesKnown = effectiveKnown.some((ka) => {
      const kl = ka.toLowerCase();
      return kl.length >= 2 && (byLower.includes(kl) || kl.includes(byLower));
    });
    if (matchesKnown) {
      embeddedArtists.push(...extractArtistList(candidateByArtist).allArtists);
      title = candidateSong;
    }
  }

  // Check "LHS - RHS" split cleanly
  const hyphenMatch = title.match(/^([^\(\[\-]{2,70}?)\s+-\s+(.+)$/);
  if (hyphenMatch) {
    const lhs = hyphenMatch[1].trim();
    const rhs = hyphenMatch[2].trim();
    const lhsLower = lhs.toLowerCase();
    const rhsPlain = rhs.replace(/[\(\[][^\)\]]*[\)\]]/g, '').trim();
    const rhsLower = rhsPlain.toLowerCase();

    const isSeriesPrefix = /^(from\s*opening|theme\s*song|ost|intro|opening|ending|insert\s*song)\b/.test(lhsLower);
    const isVersionSuffix = /^(?:(?:[\w]+\s+)?version|reprise|remix|unplugged|acoustic|live|slowed|lo-?fi|instrumental|tv\s*size|radio\s*edit|extended|karaoke|part\s*\d+|pt\.?\s*\d+|from\b|feat\.?|ft\.?)\b/i.test(rhsPlain);

    if (isSeriesPrefix) {
      title = rhs;
    } else {
      const matchesAnyKnown = (candidate) =>
        effectiveKnown.some((ka) => {
          const kl = ka.toLowerCase();
          return kl.length >= 2 && (candidate.includes(kl) || kl.includes(candidate));
        });

      if (matchesAnyKnown(lhsLower) && !isVersionSuffix) {
        embeddedArtists.push(...extractArtistList(lhs).allArtists);
        title = rhs;
      } else if (rhsPlain && matchesAnyKnown(rhsLower) && !isVersionSuffix) {
        // Inverted "Song - Artist (Series)" format (e.g. "Gurenge - LiSA (Demon Slayer OP)")
        embeddedArtists.push(...extractArtistList(rhsPlain).allArtists);
        title = `${lhs} ${rhs.slice(rhsPlain.length)}`.trim();
      } else if (effectiveKnown.length === 0 && !isVersionSuffix) {
        // No real artist known (missing or YouTube record label channel): split multi/single artist prefix safely
        const lhsWords = lhs.split(/\s+/);
        if (lhsWords.length <= 6 && !/[\(\[]/.test(lhs)) {
          embeddedArtists.push(...extractArtistList(lhs).allArtists);
          title = rhs;
        }
      }
    }
  }

  const cleaned = stripParensAndAttribution(title) || stripParensAndAttribution(decodeBasicHtml(rawTitle)) || rawTitle.trim();
  const altTitle = cleaned
    .replace(/\s*-\s*(?:(?:[\w]+\s+)?version|reprise|remix|unplugged|acoustic|live|radio\s*edit|extended|tv\s*size)\s*$/i, '')
    .trim();

  const dedupedEmbedded = [...new Set(embeddedArtists.filter(Boolean))];
  return {
    cleanTitle: cleaned,
    altTitle: altTitle && altTitle !== cleaned ? altTitle : '',
    embeddedArtists: dedupedEmbedded,
    embeddedArtist: dedupedEmbedded[0] || null
  };
};

/**
 * Unicode-aware normalized token similarity (folds accents, transliterates if provided).
 */
export const tokenSimilarity = (a, b, transliterateFn = null) => {
  if (!a || !b) return 0;
  const norm = (s) => {
    const roman = transliterateFn ? transliterateFn(String(s)) : String(s);
    return roman
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };
  const normA = norm(a);
  const normB = norm(b);
  if (!normA || !normB) return 0;
  // Compound hyphenated/spaced equivalence (e.g. "Ikimonogakari" vs "Ikimono-gakari")
  const compactA = normA.replace(/\s+/g, '');
  const compactB = normB.replace(/\s+/g, '');
  if (compactA.length >= 4 && compactA === compactB) return 0.96;

  const setA = new Set(normA.split(' ').filter(Boolean));
  const setB = new Set(normB.split(' ').filter(Boolean));
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter++;
  }
  const union = new Set([...setA, ...setB]).size;
  return inter / union;
};

/**
 * Check best similarity across an array of credited artists AND combined artist string.
 */
export const bestArtistSimilarity = (candArtist, targetArtistsInput, transliterateFn = null) => {
  if (!candArtist) return 0;
  const targets = Array.isArray(targetArtistsInput)
    ? targetArtistsInput.filter(Boolean)
    : extractArtistList(targetArtistsInput || '').allArtists;

  if (targets.length === 0) return 0.5;

  let best = tokenSimilarity(candArtist, targets.join(' '), transliterateFn);
  const candParts = extractArtistList(candArtist).allArtists;

  for (const target of targets) {
    const fullSim = tokenSimilarity(candArtist, target, transliterateFn);
    if (fullSim > best) best = fullSim;
    for (const cp of candParts) {
      const partSim = tokenSimilarity(cp, target, transliterateFn);
      if (partSim > best) best = partSim;
    }
  }
  return best;
};

/**
 * Strictly score a lyrics candidate against target title, credited artist(s), and duration.
 * Returns -1 on hard rejection (never returns wrong song's lyrics).
 */
export const scoreLyricsCandidate = (
  candidate,
  targetTitle,
  targetArtistsInput,
  targetDurationSec,
  transliterateFn = null
) => {
  if (!candidate || candidate.instrumental) return -1;
  const rawCandTitle = candidate.trackName || '';
  const candArtist = candidate.artistName || '';
  const candDuration = Number(candidate.duration) || 0;

  // Clean BOTH candidate title ("Artist - Title (Audio)") and target title consistently
  const cleanedCandInfo = cleanLyricsTitle(rawCandTitle, candArtist);
  const strippedCandTitle = cleanedCandInfo.cleanTitle || stripParensAndAttribution(rawCandTitle) || rawCandTitle;
  const strippedTargetTitle = stripParensAndAttribution(targetTitle) || targetTitle;

  const titleSim = Math.max(
    tokenSimilarity(rawCandTitle, targetTitle, transliterateFn),
    tokenSimilarity(strippedCandTitle, strippedTargetTitle, transliterateFn)
  );

  // Reject karaoke / instrumental / nightcore / slowed derivatives unless user actually searched for them
  const isDerivative = (s) => /\b(karaoke|instrumental|8d\s*audio|slowed|reverb|nightcore|sped\s*up|tribute)\b/i.test(s || '');
  if (!isDerivative(targetTitle) && isDerivative(rawCandTitle)) {
    return -1;
  }

  const targetArtists = Array.isArray(targetArtistsInput)
    ? targetArtistsInput.filter((a) => a && !isLikelyLabelOrChannel(a))
    : (() => {
        const info = extractArtistList(targetArtistsInput || '');
        return info.isLabelOnly ? [] : info.allArtists;
      })();

  const hasKnownArtists = targetArtists.length > 0;
  const artistSim = hasKnownArtists ? bestArtistSimilarity(candArtist, targetArtists, transliterateFn) : 0.5;

  const durDelta =
    targetDurationSec > 0 && candDuration > 0
      ? Math.abs(candDuration - targetDurationSec)
      : 999;

  // Strict title threshold (stricter when no artist metadata exists)
  const minTitleSim = hasKnownArtists ? 0.35 : 0.55;
  if (titleSim < minTitleSim) return -1;

  // Strict artist verification: refuse mismatched singers/covers
  if (hasKnownArtists && candArtist && artistSim < 0.15) return -1;

  // Duration guard: strict 30s default; scales to max(45s, 20% of duration) ONLY when BOTH title and artist strongly match
  // (Handles official YouTube MVs & long 7-10min devotional recordings safely without allowing wrong short songs)
  const strongTrackMatch = titleSim >= 0.85 && artistSim >= 0.7;
  const maxDurDelta = strongTrackMatch
    ? Math.max(45, Math.round(targetDurationSec * 0.2))
    : 30;
  if (targetDurationSec > 0 && candDuration > 0 && durDelta > maxDurDelta) return -1;

  const durScore = durDelta < 999 ? Math.max(0, 1 - durDelta / maxDurDelta) : 0.5;
  return titleSim * 0.52 + artistSim * 0.33 + durScore * 0.15;
};

/**
 * Parse LRC text cleanly into chronological { time, text } items.
 * Handles multiple timestamps per line ([00:45.12][01:32.45]Line), [mm:ss:xx], [offset:ms], and inline <mm:ss.xx> tags.
 */
export const parseSyncedLyrics = (lrcString, transliterateFn = null) => {
  if (!lrcString || typeof lrcString !== 'string') return [];

  let offsetMs = 0;
  const offsetMatch = lrcString.match(/\[offset\s*:\s*([+-]?\d+)\s*\]/i);
  if (offsetMatch) {
    offsetMs = parseInt(offsetMatch[1], 10) || 0;
  }
  const offsetSec = offsetMs / 1000;

  const linesOut = [];
  const rawLines = lrcString.split(/\r?\n|\r|\u2028|\u2029/);

  for (const rawLine of rawLines) {
    if (!rawLine) continue;
    const tagRegex = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    const timestamps = [];
    let match;
    while ((match = tagRegex.exec(rawLine)) !== null) {
      const mins = parseInt(match[1], 10);
      const secs = parseInt(match[2], 10);
      const msFrac = match[3] ? parseInt(match[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0;
      timestamps.push(mins * 60 + secs + msFrac);
    }
    if (timestamps.length === 0) continue;

    // Strip all [mm:ss.xx] tags and inline <mm:ss.xx> karaoke word tags
    const stripped = rawLine
      .replace(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g, '')
      .replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '')
      .replace(/[\r\n\u2028\u2029\s]+/g, ' ')
      .trim();

    // Skip NetEase/Asian studio credit header rows (lyricist/composer/arranger tags)
    if (/^(?:作词|作曲|编曲|制作人|混音|母带|录音|吉他|贝斯|鼓|和声|词曲|统筹|监制|出品|发行|OP|SP)\s*[:：]/i.test(stripped)) {
      continue;
    }

    const finalText = (transliterateFn ? transliterateFn(stripped) : stripped)
      .replace(/[\r\n\u2028\u2029\s]+/g, ' ')
      .trim();

    for (const t of timestamps) {
      const adjusted = Math.max(0, Number((t - offsetSec).toFixed(3)));
      linesOut.push({ time: adjusted, text: finalText });
    }
  }

  linesOut.sort((a, b) => a.time - b.time);

  // Collapse back-to-back empty instrumental rest markers within 1 second
  const deduped = [];
  for (const item of linesOut) {
    const prev = deduped[deduped.length - 1];
    if (prev && !item.text && !prev.text && Math.abs(item.time - prev.time) < 1) {
      continue;
    }
    if (prev && item.text && prev.text === item.text && Math.abs(item.time - prev.time) < 0.05) {
      continue;
    }
    deduped.push(item);
  }
  return deduped;
};

/**
 * Pick the highest-scoring candidate, strictly preferring verified synced LRC entries
 * with >= 2 timed lines over plain-only lyrics.
 */
export const pickBestLyricsCandidate = (
  candidates,
  targetTitle,
  targetArtistsInput,
  targetDurationSec,
  transliterateFn = null
) => {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  let bestSynced = null;
  let bestSyncedScore = 0.36;

  let bestPlain = null;
  let bestPlainScore = 0.36;

  for (const cand of candidates) {
    if (!cand || (!cand.syncedLyrics && !cand.plainLyrics)) continue;

    const baseScore = scoreLyricsCandidate(
      cand,
      targetTitle,
      targetArtistsInput,
      targetDurationSec,
      transliterateFn
    );
    if (baseScore < 0) continue;

    // Optional provider quality tie-breaker (keeps LRCLIB preferred when tied)
    const tieBonus = Number(cand._providerBonus || 0);
    const totalScore = baseScore + tieBonus;

    const parsed = cand.syncedLyrics ? parseSyncedLyrics(cand.syncedLyrics, transliterateFn) : [];
    const nonEmptyCount = parsed.filter((l) => Boolean(l.text)).length;

    if (nonEmptyCount >= 2) {
      // Slightly prefer complete synced tracks (>= 6 non-empty lines) over short 2-line stubs
      const completenessBonus = nonEmptyCount >= 6 ? 0.03 : 0;
      if (totalScore + completenessBonus > bestSyncedScore) {
        bestSynced = { ...cand, _parsedSynced: parsed };
        bestSyncedScore = totalScore + completenessBonus;
      }
    } else if (cand.plainLyrics && cand.plainLyrics.trim().length > 20) {
      if (totalScore > bestPlainScore) {
        bestPlain = cand;
        bestPlainScore = totalScore;
      }
    }
  }

  return bestSynced || bestPlain;
};
