const STORAGE_KEY = 'syncstream_manga_read_v1';
const MAX_SERIES_ENTRIES = 250;

const EMPTY_HISTORY = Object.freeze({
  readIds: [],
  readNumbers: [],
  lastChapterId: null,
  lastChapterNumber: null,
  lastChapterTitle: '',
  lastLang: '',
  updatedAt: 0,
});

function readStore() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store) {
  try {
    const entries = Object.entries(store);
    if (entries.length > MAX_SERIES_ENTRIES) {
      entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
      store = Object.fromEntries(entries.slice(0, MAX_SERIES_ENTRIES));
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function normalizeIds(primaryId, secondaryId) {
  const keys = [];
  for (const raw of [primaryId, secondaryId]) {
    if (raw === null || raw === undefined) continue;
    const str = String(raw).trim();
    if (str && !keys.includes(str)) keys.push(str);
  }
  return keys;
}

function normalizeChapterNumber(chapter) {
  if (chapter === null || chapter === undefined) return '';
  const s = String(chapter).trim();
  return s;
}

function mergeEntries(entries) {
  const readIds = [];
  const readNumbers = [];
  let latest = null;

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    for (const id of entry.readIds || []) {
      const s = String(id || '').trim();
      if (s && !readIds.includes(s)) readIds.push(s);
    }
    for (const num of entry.readNumbers || []) {
      const s = normalizeChapterNumber(num);
      if (s && !readNumbers.includes(s)) readNumbers.push(s);
    }
    if (!latest || (entry.updatedAt || 0) >= (latest.updatedAt || 0)) {
      latest = entry;
    }
  }

  if (!latest && readIds.length === 0 && readNumbers.length === 0) {
    return { ...EMPTY_HISTORY, readIds: [], readNumbers: [] };
  }

  return {
    readIds,
    readNumbers,
    lastChapterId: latest?.lastChapterId ?? null,
    lastChapterNumber: latest?.lastChapterNumber ?? null,
    lastChapterTitle: latest?.lastChapterTitle || '',
    lastLang: latest?.lastLang || '',
    updatedAt: latest?.updatedAt || 0,
  };
}

/**
 * Retrieve persisted chapter read history across canonical and alias series IDs.
 */
export function getMangaReadHistory(primaryId, secondaryId) {
  const keys = normalizeIds(primaryId, secondaryId);
  if (keys.length === 0) {
    return { ...EMPTY_HISTORY, readIds: [], readNumbers: [] };
  }
  const store = readStore();
  const entries = keys.map((k) => store[k]).filter(Boolean);
  return mergeEntries(entries);
}

/**
 * Persist a newly opened or read chapter and mark it as the user's latest checkpoint.
 */
export function markMangaChapterRead(primaryId, secondaryId, chapterObj, lang = '') {
  const keys = normalizeIds(primaryId, secondaryId);
  if (keys.length === 0 || !chapterObj || !chapterObj.id) {
    return getMangaReadHistory(primaryId, secondaryId);
  }

  const store = readStore();
  const merged = mergeEntries(keys.map((k) => store[k]).filter(Boolean));
  const chId = String(chapterObj.id).trim();
  const chNum = normalizeChapterNumber(chapterObj.chapter);
  const chTitle = String(chapterObj.title || '').trim();

  if (chId && !merged.readIds.includes(chId)) {
    merged.readIds.push(chId);
  }
  if (chNum && !merged.readNumbers.includes(chNum)) {
    merged.readNumbers.push(chNum);
  }

  const nextEntry = {
    readIds: merged.readIds,
    readNumbers: merged.readNumbers,
    lastChapterId: chId,
    lastChapterNumber: chNum || null,
    lastChapterTitle: chTitle,
    lastLang: String(lang || chapterObj.language || '').trim(),
    updatedAt: Date.now(),
  };

  for (const key of keys) {
    store[key] = nextEntry;
  }
  writeStore(store);
  return nextEntry;
}

/**
 * Check whether a chapter has been read by ID or normalized chapter number.
 */
export function isChapterMarkedRead(history, ch) {
  if (!history || !ch) return false;
  const chId = ch.id !== null && ch.id !== undefined ? String(ch.id).trim() : '';
  if (chId && Array.isArray(history.readIds) && history.readIds.includes(chId)) {
    return true;
  }
  const chNum = normalizeChapterNumber(ch.chapter);
  if (chNum && Array.isArray(history.readNumbers) && history.readNumbers.includes(chNum)) {
    return true;
  }
  return false;
}

/**
 * Check whether a chapter matches the user's most recently stopped checkpoint.
 */
export function isChapterLastRead(history, ch) {
  if (!history || !ch) return false;
  const chId = ch.id !== null && ch.id !== undefined ? String(ch.id).trim() : '';
  if (history.lastChapterId && chId && String(history.lastChapterId) === chId) {
    return true;
  }
  const chNum = normalizeChapterNumber(ch.chapter);
  const lastNum = normalizeChapterNumber(history.lastChapterNumber);
  return Boolean(chNum && lastNum && chNum === lastNum);
}
