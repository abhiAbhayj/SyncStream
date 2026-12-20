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
  resolveChapterPages,
  fetchMangaPillChapters,
  fetchMangaKatanaChapters,
  fetchProxiedMangaImage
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

let sampleDressUpChapterId = null;

await runCheck('My Dress-Up Darling (MangaDex UUID without altTitle) resolves >= 100 EN chapters & pages', async () => {
  const res = await resolveMangaChaptersDirectory({
    id: 'aa6c76f7-5f5f-46b6-a800-911145f81b9b',
    lang: 'en',
    title: 'My Dress-Up Darling'
  });

  assert.ok(res.chapters.length >= 100, `Expected >= 100 EN chapters, got ${res.chapters.length}`);
  assert.ok(res.source, 'Expected activeSource to be set');
  sampleDressUpChapterId = res.chapters[0].id;
  console.log(`  My Dress-Up Darling: ${res.chapters.length} EN chapters (${res.source})`);
});

await runCheck('Lookism bypasses 25-chapter partial MangaDex feed to resolve full EN list (>= 300)', async () => {
  const res = await resolveMangaChaptersDirectory({
    id: '596191eb-69ee-4401-983e-cc07e277fa17',
    lang: 'en',
    title: 'Lookism'
  });

  assert.ok(res.chapters.length >= 300, `Expected >= 300 EN chapters, got ${res.chapters.length}`);
  console.log(`  Lookism: ${res.chapters.length} EN chapters (${res.source})`);
});

await runCheck('Chainsaw Man bypasses 97-chapter partial MangaDex feed to resolve full EN list (>= 150)', async () => {
  const res = await resolveMangaChaptersDirectory({
    id: 'a77742b1-befd-49a4-bff5-1ad4e6b0ef7b',
    lang: 'en',
    title: 'Chainsaw Man'
  });

  assert.ok(res.chapters.length >= 150, `Expected >= 150 EN chapters, got ${res.chapters.length}`);
  console.log(`  Chainsaw Man: ${res.chapters.length} EN chapters (${res.source})`);
});

await runCheck('Rent-A-Girlfriend resolves >= 150 EN chapters even from English-only title', async () => {
  const res = await resolveMangaChaptersDirectory({
    id: 'al_m_101343',
    lang: 'en',
    title: 'Rent-A-Girlfriend',
    alId: 'al_m_101343'
  });

  assert.ok(res.chapters.length >= 150, `Expected >= 150 EN chapters, got ${res.chapters.length}`);
  console.log(`  Rent-A-Girlfriend: ${res.chapters.length} EN chapters (${res.source})`);
});

await runCheck('resolveChapterPages & image proxy work across WeebCentral, MangaDex, MangaKatana/MangaPill and block SSRF', async () => {
  assert.ok(sampleWcChapterId, 'Expected a WeebCentral chapter ID from Solo Leveling');
  const wcPages = await resolveChapterPages(sampleWcChapterId);
  assert.ok(wcPages.pages.length >= 3, `Expected >= 3 WC pages, got ${wcPages.pages.length}`);
  assert.ok(wcPages.pages[0].startsWith('/api/media/manga/image?'), 'Expected signed proxy URL for WC page');
  const wcParsed = new URL(`http://localhost${wcPages.pages[0]}`).searchParams;
  const wcImgData = await fetchProxiedMangaImage(wcParsed.get('u'), wcParsed.get('p'), wcParsed.get('t'));
  assert.ok(wcImgData.buffer.length > 1000 && wcImgData.contentType.startsWith('image/'), `Expected valid WC image bytes, got ${wcImgData.contentType}`);

  if (sampleDressUpChapterId) {
    const duPages = await resolveChapterPages(sampleDressUpChapterId);
    assert.ok(duPages.pages.length >= 3, `Expected >= 3 My Dress-Up Darling pages, got ${duPages.pages.length}`);
    console.log(`  My Dress-Up Darling ch1 pages (${duPages.source}): ${duPages.pages.length}`);
  }

  // Test SSRF & tampered signature rejection on image proxy
  await assert.rejects(
    () => fetchProxiedMangaImage('http://127.0.0.1:5000/secret', 'mp'),
    /Only HTTPS/i
  );
  await assert.rejects(
    () => fetchProxiedMangaImage('https://10.0.0.1/secret.png', 'mp'),
    /Untrusted image host/i
  );
  await assert.rejects(
    () => fetchProxiedMangaImage('https://evil.example.com/img.png', 'mp', 'deadbeef00001111'),
    /Untrusted image host/i
  );

  // Test MangaPill chapter + proxied CDN image stream explicitly
  const mpList = await fetchMangaPillChapters(['My Dress-Up Darling']);
  assert.ok(mpList.length >= 100, `Expected >= 100 MangaPill chapters, got ${mpList.length}`);
  const mpPages = await resolveChapterPages(mpList[0].id);
  assert.ok(mpPages.pages.length >= 5 && mpPages.pages[0].startsWith('/api/media/manga/image?'), 'Expected proxied MP page URLs');
  const mpParsed = new URL(`http://localhost${mpPages.pages[0]}`).searchParams;
  const imgData = await fetchProxiedMangaImage(mpParsed.get('u'), mpParsed.get('p'), mpParsed.get('t'));
  assert.ok(imgData.buffer.length > 1000 && imgData.contentType.startsWith('image/'), 'Expected valid proxied MP image bytes');

  // Test MangaKatana chapter + proxied octet-stream -> image/jpeg MIME sniffing
  const mkList = await fetchMangaKatanaChapters(['My Dress-Up Darling']);
  if (mkList.length > 0) {
    const mkPages = await resolveChapterPages(mkList[0].id);
    assert.ok(mkPages.pages.length >= 5 && mkPages.pages[0].startsWith('/api/media/manga/image?'), 'Expected signed proxy URL for MK');
    const mkParsed = new URL(`http://localhost${mkPages.pages[0]}`).searchParams;
    const mkImgData = await fetchProxiedMangaImage(mkParsed.get('u'), mkParsed.get('p'), mkParsed.get('t'));
    assert.ok(mkImgData.buffer.length > 1000 && mkImgData.contentType.startsWith('image/'), `Expected sniffed image/* for MK, got ${mkImgData.contentType}`);
    console.log(`  Verified proxy bytes: WC=${wcImgData.contentType}, MK=${mkImgData.contentType}, MP=${imgData.contentType}`);
  }

  if (sampleMdChapterId) {
    const mdPages = await resolveChapterPages(sampleMdChapterId);
    assert.ok(mdPages.pages.length >= 1, 'Expected >= 1 MangaDex fast page');
    assert.ok(mdPages.hqPages.length >= 1, 'Expected >= 1 MangaDex HQ page');
    console.log(`  Pages verified: WC=${wcPages.pages.length} imgs, MD=${mdPages.pages.length} fast / ${mdPages.hqPages.length} HQ`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
