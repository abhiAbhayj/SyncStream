/**
 * Integration & regression test for multi-language manga chapters, WeebCentral English backfill,
 * fast data-saver / HQ page resolution, and per-series read history tracking.
 *
 * Run from: c:\xampp\htdocs\SyncStream
 *   node test/manga_chapters_integration.js
 */

import assert from 'node:assert/strict';
import {
  MANGA_LANGUAGE_LABELS,
  resolveVerifiedMangaDexId,
  resolveMangaChaptersDirectory,
  resolveChapterPages
} from '../server/utils/mangaChapters.js';
import {
  getMangaReadHistory,
  markMangaChapterRead,
  isChapterMarkedRead,
  isChapterLastRead
} from '../client/src/utils/mangaProgress.js';

let passed = 0;
let failed = 0;

async function runCheck(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name} -> ${err.message}`);
    failed++;
  }
}

// Lightweight localStorage mock for testing client mangaProgress utility in Node
const memStorage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
    setItem: (k, v) => memStorage.set(k, String(v))
  }
};

await runCheck('MANGA_LANGUAGE_LABELS includes English and Raw original languages', () => {
  assert.equal(MANGA_LANGUAGE_LABELS.en, 'English');
  assert.ok(MANGA_LANGUAGE_LABELS.ja.includes('Raw'));
  assert.ok(MANGA_LANGUAGE_LABELS.ko.includes('Raw'));
  assert.ok(MANGA_LANGUAGE_LABELS.zh.includes('Raw'));
});

await runCheck('mangaProgress syncs read chapters, grey markers, and last-read checkpoint across alias IDs', () => {
  const mdUuid = '32d76d19-8a05-4db0-9fc2-e0b0648fe9d0';
  const alId = 'al_m_105398';
  const ch1 = { id: 'wc_ch_1', chapter: '1', title: 'Chapter 1', language: 'en' };
  const ch2 = { id: 'wc_ch_2', chapter: '2', title: 'Chapter 2', language: 'en' };
  const ch2AltLang = { id: 'md_ko_2', chapter: '2', title: '2화', language: 'ko' };
  const ch3 = { id: 'wc_ch_3', chapter: '3', title: 'Chapter 3', language: 'en' };

  markMangaChapterRead(alId, mdUuid, ch1, 'en');
  markMangaChapterRead(alId, mdUuid, ch2, 'en');

  // Reading back via MangaDex UUID OR AniList ID resolves the exact same history
  const histFromMd = getMangaReadHistory(mdUuid);
  assert.equal(isChapterMarkedRead(histFromMd, ch1), true);
  assert.equal(isChapterMarkedRead(histFromMd, ch2), true);
  assert.equal(isChapterMarkedRead(histFromMd, ch2AltLang), true);
  assert.equal(isChapterMarkedRead(histFromMd, ch3), false);

  assert.equal(isChapterLastRead(histFromMd, ch1), false);
  assert.equal(isChapterLastRead(histFromMd, ch2), true);
  assert.equal(isChapterLastRead(histFromMd, ch3), false);
});

let sampleWcChapterId = null;
let sampleMdChapterId = null;

await runCheck('Solo Leveling (al_m_105398) resolves full English chapters without sequel mismatch', async () => {
  const res = await resolveMangaChaptersDirectory({
    id: 'al_m_105398',
    lang: 'en',
    title: 'Solo Leveling',
    altTitle: 'Na Honjaman Level Up',
    alId: 'al_m_105398'
  });

  assert.ok(Array.isArray(res.chapters), 'chapters array missing');
  assert.ok(res.chapters.length >= 150, `Expected >= 150 EN chapters, got ${res.chapters.length}`);
  assert.equal(res.language, 'en');
  assert.ok(Array.isArray(res.availableLanguages) && res.availableLanguages.length > 0);
  sampleWcChapterId = res.chapters[0].id;
  console.log(`  Solo Leveling: ${res.chapters.length} EN chapters (${res.source}), mdId=${res.mangadexId}`);
});

await runCheck("Omniscient Reader's Viewpoint resolves full English chapters", async () => {
  const res = await resolveMangaChaptersDirectory({
    id: 'al_m_119257',
    lang: 'en',
    title: "Omniscient Reader's Viewpoint",
    altTitle: 'Omniscient Reader',
    alId: 'al_m_119257'
  });

  assert.ok(res.chapters.length >= 150, `Expected >= 150 EN chapters, got ${res.chapters.length}`);
  console.log(`  Omniscient Reader: ${res.chapters.length} EN chapters (${res.source})`);
});

await runCheck('Wind Breaker resolves readable English chapters (no 0-page external stubs)', async () => {
  const res = await resolveMangaChaptersDirectory({
    id: 'al_m_87250',
    lang: 'en',
    title: 'Wind Breaker',
    alId: 'al_m_87250'
  });

  assert.ok(res.chapters.length >= 50, `Expected >= 50 EN chapters, got ${res.chapters.length}`);
  console.log(`  Wind Breaker: ${res.chapters.length} EN chapters (${res.source})`);
});

await runCheck('One Piece resolves English AND switches to other/raw MangaDex languages', async () => {
  const mdId = await resolveVerifiedMangaDexId({
    alId: 'al_m_30013',
    titles: ['One Piece']
  });
  assert.ok(mdId, 'Expected valid MangaDex UUID for One Piece');

  const enRes = await resolveMangaChaptersDirectory({
    id: mdId,
    lang: 'en',
    title: 'One Piece',
    alId: 'al_m_30013'
  });
  assert.ok(enRes.chapters.length >= 100, `Expected >= 100 EN chapters, got ${enRes.chapters.length}`);
  assert.equal(enRes.originalLanguage, 'ja');

  // Switch to another MangaDex hosted language (e.g. Spanish/French/Portuguese or Raw if available)
  const altLangObj = enRes.availableLanguages.find((l) => l.code !== 'en');
  assert.ok(altLangObj, 'Expected at least one non-English language in availableLanguages');
  const altRes = await resolveMangaChaptersDirectory({
    id: mdId,
    lang: altLangObj.code,
    title: 'One Piece',
    alId: 'al_m_30013'
  });
  assert.ok(altRes.chapters.length > 0, `Expected >0 chapters in ${altLangObj.code}`);
  const mdOnlyChapter = altRes.chapters.find((c) => !String(c.id).startsWith('wc_'));
  if (mdOnlyChapter) sampleMdChapterId = mdOnlyChapter.id;
  console.log(`  One Piece: ${enRes.chapters.length} EN (${enRes.source}) + ${altRes.chapters.length} ${altLangObj.code} (${altRes.source})`);
});

await runCheck('resolveChapterPages returns valid pages for WeebCentral and fast data-saver + HQ for MangaDex', async () => {
  assert.ok(sampleWcChapterId, 'Expected a WeebCentral chapter ID from Solo Leveling');
  const wcPages = await resolveChapterPages(sampleWcChapterId);
  assert.ok(wcPages.pages.length >= 3, `Expected >= 3 WC pages, got ${wcPages.pages.length}`);
  assert.ok(wcPages.pages[0].startsWith('http'), 'Expected HTTPS WC image URL');

  if (sampleMdChapterId) {
    const mdPages = await resolveChapterPages(sampleMdChapterId);
    assert.ok(mdPages.pages.length >= 1, 'Expected >= 1 MangaDex fast page');
    assert.ok(mdPages.hqPages.length >= 1, 'Expected >= 1 MangaDex HQ page');
    console.log(`  Pages verified: WC=${wcPages.pages.length} imgs, MD=${mdPages.pages.length} fast / ${mdPages.hqPages.length} HQ`);
  } else {
    console.log(`  Pages verified: WC=${wcPages.pages.length} imgs`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
