/**
 * Integration test: Verifies shared lyricsMatcher cleaning, multi-artist matching,
 * multi-tag LRC parsing, synced-first ranking, and strict anti-wrong-song guards.
 *
 * Run from: c:\xampp\htdocs\SyncStream
 *   node test/lyrics_integration.js
 */

import {
  parseDurationSecondsInput,
  extractArtistList,
  cleanLyricsTitle,
  cleanLyricsArtist,
  scoreLyricsCandidate,
  pickBestLyricsCandidate,
  parseSyncedLyrics
} from '../server/utils/lyricsMatcher.js';

const testTitles = [
  {
    desc: 'FROM series song with YouTube title format',
    rawTitle: 'Pixies - Que Sera Sera (Official Lyric Video)',
    rawArtist: 'PixiesOfficial',
    expectedTitle: 'Que Sera Sera',
    expectedArtist: 'Pixies'
  },
  {
    desc: 'FROM series song with TV attribution in brackets',
    rawTitle: 'Que Sera, Sera (From "FROM")',
    rawArtist: 'Pixies',
    expectedTitle: 'Que Sera, Sera',
    expectedArtist: 'Pixies'
  },
  {
    desc: 'JioSaavn movie song with soundtrack tag',
    rawTitle: 'Kesariya (From "Brahmastra")',
    rawArtist: 'Pritam, Arijit Singh, Amitabh Bhattacharya',
    expectedTitle: 'Kesariya',
    expectedArtist: 'Pritam'
  },
  {
    desc: 'Anime OP with channel suffix and inverted Title - Artist',
    rawTitle: 'Gurenge - LiSA (Demon Slayer OP) [Official Lyric Video]',
    rawArtist: 'LiSA - Topic',
    expectedTitle: 'Gurenge',
    expectedArtist: 'LiSA'
  },
  {
    desc: 'Standard YouTube title: Artist - Song',
    rawTitle: 'Ed Sheeran - Shape of You (Official Music Video)',
    rawArtist: 'Ed Sheeran',
    expectedTitle: 'Shape of You',
    expectedArtist: 'Ed Sheeran'
  },
  {
    desc: 'From Opening prefix (should NOT extract as artist)',
    rawTitle: 'From Opening - Que Sera, Sera (Whatever Will Be, Will Be) MGM Series',
    rawArtist: '',
    expectedTitle: 'Que Sera, Sera',
    expectedArtist: ''
  },
  {
    desc: 'JioSaavn formatted - remastered suffix',
    rawTitle: 'Hotel California (Remastered 2013)',
    rawArtist: 'Eagles',
    expectedTitle: 'Hotel California',
    expectedArtist: 'Eagles'
  },
  {
    desc: 'YouTube record label channel with multi-singer title',
    rawTitle: 'Rito Riba, Siddhant Kaushal - Dilruba Dilnasheen',
    rawArtist: 'Sony Music India',
    expectedTitle: 'Dilruba Dilnasheen',
    expectedArtist: 'Rito Riba'
  },
  {
    desc: 'YouTube Anime OP uploaded by Aniplex USA',
    rawTitle: 'LiSA - Gurenge (Demon Slayer OP)',
    rawArtist: 'Aniplex USA',
    expectedTitle: 'Gurenge',
    expectedArtist: 'LiSA'
  },
  {
    desc: 'Movie track keeping authentic "- KING Version" subtitle',
    rawTitle: 'Daddy Cool - KING Version (From "KING")',
    rawArtist: 'Sachin-Jigar, Boney M., Arijit Singh',
    expectedTitle: 'Daddy Cool - KING Version',
    expectedArtist: 'Sachin-Jigar'
  },
  {
    desc: 'Devotional title ending in "by <KnownArtist>"',
    rawTitle: 'Hanuman Chalisa by Shankar Mahadevan',
    rawArtist: 'Shankar Mahadevan',
    expectedTitle: 'Hanuman Chalisa',
    expectedArtist: 'Shankar Mahadevan'
  },
  {
    desc: 'Classic title containing "by" must NOT be stripped when unrelated to artist',
    rawTitle: 'Stand by Me',
    rawArtist: 'Ben E. King',
    expectedTitle: 'Stand by Me',
    expectedArtist: 'Ben E. King'
  },
  {
    desc: 'YouTube Anime OP where song follows pipe ("Opening 3 | Blue Bird")',
    rawTitle: 'Naruto Shippuden Opening 3 | Blue Bird',
    rawArtist: 'Crunchyroll',
    expectedTitle: 'Blue Bird',
    expectedArtist: ''
  },
  {
    desc: 'Double-single-quote movie attribution tag ((From \'\'Leo\'\'))',
    rawTitle: "Naa Ready (From ''Leo'')",
    rawArtist: 'Anirudh Ravichander, Vijay',
    expectedTitle: 'Naa Ready',
    expectedArtist: 'Anirudh Ravichander'
  }
];

console.log('=== TITLE / ARTIST CLEANING TESTS ===\n');
let passed = 0;
let failed = 0;

for (const tc of testTitles) {
  const artistInfo = extractArtistList(tc.rawArtist || '');
  const { cleanTitle, embeddedArtists } = cleanLyricsTitle(tc.rawTitle, artistInfo.allArtists);
  const resolvedArtists =
    !artistInfo.isLabelOnly && artistInfo.allArtists.length > 0
      ? artistInfo.allArtists
      : embeddedArtists;
  const cleanArtist = resolvedArtists[0] || '';

  const titleOk = cleanTitle.toLowerCase().includes(tc.expectedTitle.toLowerCase());
  const artistOk = tc.expectedArtist === ''
    ? resolvedArtists.length === 0
    : cleanArtist.toLowerCase().includes(tc.expectedArtist.toLowerCase());

  if (titleOk && artistOk) {
    passed++;
    console.log(`✅ PASS | ${tc.desc}`);
  } else {
    failed++;
    console.log(`❌ FAIL | ${tc.desc}`);
    if (!titleOk) console.log(`    Title expected to contain "${tc.expectedTitle}", got "${cleanTitle}"`);
    if (!artistOk) console.log(`    Artist expected "${tc.expectedArtist}", got "${cleanArtist}"`);
  }
  console.log(`    cleaned: title="${cleanTitle}", artists=${JSON.stringify(resolvedArtists)}`);
}

console.log('\n=== DURATION & MULTI-TAG LRC PARSER TESTS ===\n');

const durTests = [
  ['3:24', 204],
  ['01:02:05', 3725],
  [215000, 215],
  ['262', 262]
];
let durOk = true;
for (const [input, expected] of durTests) {
  const actual = parseDurationSecondsInput(input);
  if (actual !== expected) {
    durOk = false;
    console.log(`❌ FAIL duration(${input}): expected ${expected}, got ${actual}`);
  }
}
if (durOk) {
  passed++;
  console.log('✅ PASS | parseDurationSecondsInput handles MM:SS, HH:MM:SS, ms, and numeric strings');
} else {
  failed++;
}

const sampleMultiLrc = [
  '[offset:500]',
  '[ti:Test Song]',
  '[00:05.00] 作词 : Producer Name',
  '[00:45.10][01:32.50]We will rock you <00:46.20>tonight',
  '[00:12:40]Opening verse line'
].join('\n');
const parsedLines = parseSyncedLyrics(sampleMultiLrc);
const expectedTimes = [11.9, 44.6, 92.0];
const lrcParserOk =
  parsedLines.length === 3 &&
  expectedTimes.every((t, idx) => Math.abs(parsedLines[idx].time - t) < 0.05) &&
  parsedLines[1].text === 'We will rock you tonight' &&
  parsedLines[2].text === 'We will rock you tonight';
if (lrcParserOk) {
  passed++;
  console.log('✅ PASS | parseSyncedLyrics parses multi-tags, colon ms, offset, inline word tags, and skips CJK credits');
} else {
  failed++;
  console.log('❌ FAIL | parseSyncedLyrics output mismatch:', parsedLines);
}

console.log('\n=== SCORING & ACCURACY GUARD TESTS ===\n');

// Test A: Exact Pixies match vs José Feliciano, fhána, Doris Day
const mockLrcResults = [
  { trackName: 'José Feliciano Que será', artistName: 'José Feliciano', duration: 212, syncedLyrics: '[00:00.00]Pueblo\n[00:04.00]mío', plainLyrics: 'Pueblo mío' },
  { trackName: 'Que sera sera', artistName: 'fhána', duration: 300, syncedLyrics: '[00:00.00]Some\n[00:04.00]anime', plainLyrics: 'Some anime' },
  { trackName: 'Que Sera Sera', artistName: 'Pixies', duration: 180, syncedLyrics: '[00:00.00]When I was just a little boy\n[00:04.00]I asked my mother', plainLyrics: 'When I was just a little boy' },
  { trackName: 'Que Sera Sera', artistName: 'Doris Day', duration: 179, syncedLyrics: '[00:00.00]When I was just a little girl\n[00:04.00]I asked my mother', plainLyrics: 'When I was just a little girl' }
];
const bestPixies = pickBestLyricsCandidate(mockLrcResults, 'Que Sera Sera', ['Pixies'], 180);
if (bestPixies && bestPixies.artistName === 'Pixies') {
  passed++;
  console.log('✅ PASS | Best pick = "Que Sera Sera" by Pixies (rejects Doris Day & wrong artists)');
} else {
  failed++;
  console.log('❌ FAIL | Expected Pixies, got:', bestPixies?.artistName);
}

// Test B: Multi-artist matching (lyricist listed 1st by JioSaavn, lead singer listed in LRCLIB) + synced beats plain
const gehraCandidates = [
  {
    trackName: 'Gehra Hua',
    artistName: 'Sanjeet Kumar',
    duration: 192,
    syncedLyrics: '[00:10.00]Wrong cover\n[00:20.00]Line two',
    plainLyrics: 'Wrong cover'
  },
  {
    trackName: 'Gehra Hua (From "Dhurandhar")',
    artistName: 'Shashwat Sachdev, Arijit Singh, Irshad Kamil',
    duration: 362,
    syncedLyrics: null,
    plainLyrics: 'Plain only text here that is long enough to qualify as fallback plain lyrics text'
  },
  {
    trackName: 'Gehra Hua (From "Dhurandhar")',
    artistName: 'Shashwat Sachdev',
    duration: 362,
    syncedLyrics: '[00:12.00]First synced line\n[00:18.00]Second synced line\n[00:24.00]Third synced line',
    plainLyrics: 'First synced line\nSecond synced line\nThird synced line'
  }
];
const bestGehra = pickBestLyricsCandidate(
  gehraCandidates,
  'Gehra Hua',
  ['Irshad Kamil', 'Arijit Singh', 'Shashwat Sachdev', 'Armaan Khan'],
  362
);
if (bestGehra && bestGehra.artistName === 'Shashwat Sachdev' && bestGehra._parsedSynced?.length === 3) {
  passed++;
  console.log('✅ PASS | Multi-artist sync-first match picks Shashwat Sachdev synced LRC over plain & rejects wrong cover');
} else {
  failed++;
  console.log('❌ FAIL | Expected Shashwat Sachdev synced LRC, got:', bestGehra);
}

// Test C: Wrong-song guard MUST reject Mohit Chauhan (253s) when searching Tanishk Bagchi's Saiyaara (370s)
const wrongSaiyaara = {
  trackName: 'Saiyaara',
  artistName: 'Mohit Chauhan',
  duration: 253,
  syncedLyrics: '[00:10.00]Saiyaara main saiyaara\n[00:20.00]Wrong movie song',
  plainLyrics: 'Saiyaara main saiyaara'
};
const rejectScore = scoreLyricsCandidate(
  wrongSaiyaara,
  'Saiyaara',
  ['Tanishk Bagchi', 'Faheem Abdullah', 'Arslan Nizami'],
  370
);
if (rejectScore === -1) {
  passed++;
  console.log('✅ PASS | Strictly rejects different song sharing identical title ("Saiyaara" Mohit Chauhan vs Tanishk Bagchi)');
} else {
  failed++;
  console.log('❌ FAIL | Wrong Saiyaara should return -1, got:', rejectScore);
}

// Sanity check backwards-compatible cleanLyricsArtist export
if (cleanLyricsArtist('Pritam, Arijit Singh') === 'Pritam') {
  passed++;
  console.log('✅ PASS | cleanLyricsArtist preserves backward-compatible primary artist extraction');
} else {
  failed++;
  console.log('❌ FAIL | cleanLyricsArtist returned:', cleanLyricsArtist('Pritam, Arijit Singh'));
}

// Test D: Compound hyphenated artist equivalence (Ikimono-gakari == Ikimonogakari) + LRCLIB "Artist - Title" candidate cleaning
const edgeCandidates = [
  {
    trackName: 'Imagine Dragons - Believer (Audio)',
    artistName: 'Imagine Dragons',
    duration: 203,
    syncedLyrics: '[00:05.00]First things first\n[00:10.00]I am gonna say all the words inside my head',
    plainLyrics: 'First things first'
  }
];
const believerPick = pickBestLyricsCandidate(edgeCandidates, 'Believer', ['Imagine Dragons'], 204);
const ikimonoCand = {
  trackName: 'Blue Bird',
  artistName: 'Ikimono-gakari',
  duration: 218,
  syncedLyrics: '[00:05.00]Habataitara\n[00:10.00]Modoranai to itte'
};
const ikimonoScore = scoreLyricsCandidate(ikimonoCand, 'Blue Bird', ['Ikimonogakari'], 215);
const longChalisaScore = scoreLyricsCandidate(
  { trackName: 'Hanuman Chalisa', artistName: 'Shankar Mahadevan', duration: 554, syncedLyrics: '[00:05.00]Shri\n[00:10.00]Guru' },
  'Hanuman Chalisa',
  ['Shankar Mahadevan'],
  613
);
if (believerPick && ikimonoScore > 0.7 && longChalisaScore > 0.7) {
  passed++;
  console.log('✅ PASS | Matches "Artist - Title" candidates, hyphenated artists (Ikimono-gakari), and long devotional duration deltas');
} else {
  failed++;
  console.log('❌ FAIL | Edge matching check failed:', { believer: Boolean(believerPick), ikimonoScore, longChalisaScore });
}

console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
