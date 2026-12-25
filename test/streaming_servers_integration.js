import {
  STREAMING_SERVERS,
  DEFAULT_SERVER_KEY,
  normalizeServerKey,
  supportsDirectAnimeId,
  getEmbedStreamUrl
} from '../client/src/utils/streamingServers.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`❌ FAIL: ${message}`);
    failed++;
  }
}

console.log('=== TEST 1: STREAMING_SERVERS Definition (Exact 10 Chrome-Verified Non-Vid Working Servers) ===');
assert(STREAMING_SERVERS.length === 10, `Contains exactly 10 servers (got ${STREAMING_SERVERS.length})`);
const keys = new Set(STREAMING_SERVERS.map(s => s.key));
assert(keys.size === 10, `All 10 server keys are unique (got ${keys.size})`);
assert(DEFAULT_SERVER_KEY === 'twoembed', `Default server is twoembed (got ${DEFAULT_SERVER_KEY})`);
assert(STREAMING_SERVERS[0].key === 'twoembed', `Server 1 is 2Embed PRO (got ${STREAMING_SERVERS[0].name})`);
assert(STREAMING_SERVERS[1].key === 'primesrc', `Server 2 is PrimeSRC PRO (got ${STREAMING_SERVERS[1].name})`);
assert(STREAMING_SERVERS[2].key === 'nxsha', `Server 3 is Nxsha Cinema (got ${STREAMING_SERVERS[2].name})`);
assert(STREAMING_SERVERS[3].key === 'cinesrc', `Server 4 is CineSrc PRO (got ${STREAMING_SERVERS[3].name})`);
assert(STREAMING_SERVERS[4].key === 'zxcstream', `Server 5 is ZXC Stream (got ${STREAMING_SERVERS[4].name})`);
assert(STREAMING_SERVERS[5].key === 'nontongo', `Server 6 is NontonGo Cinema (got ${STREAMING_SERVERS[5].name})`);
assert(STREAMING_SERVERS[6].key === 'framextv', `Server 7 is FrameX Cinema (got ${STREAMING_SERVERS[6].name})`);
assert(STREAMING_SERVERS[7].key === 'fourmovie', `Server 8 is 4Movie PRO (got ${STREAMING_SERVERS[7].name})`);
assert(STREAMING_SERVERS[8].key === 'cinevu', `Server 9 is CineVu PRO (got ${STREAMING_SERVERS[8].name})`);
assert(STREAMING_SERVERS[9].key === 'atlantic', `Server 10 is Atlantic Stream (got ${STREAMING_SERVERS[9].name})`);

// Ensure NO server has "vid" in its key, name, or generated URLs
for (const server of STREAMING_SERVERS) {
  assert(!server.key.includes('vid'), `Server key ${server.key} does not contain 'vid'`);
  assert(!server.name.toLowerCase().includes('vid'), `Server name ${server.name} does not contain 'vid'`);
}

console.log('\n=== TEST 2: normalizeServerKey Legacy Aliases (All Map to 10 Active Servers) ===');
assert(normalizeServerKey('twoembed') === 'twoembed', 'twoembed maps to twoembed');
assert(normalizeServerKey('primesrc') === 'primesrc', 'primesrc maps to primesrc');
assert(normalizeServerKey('nxsha') === 'nxsha', 'nxsha maps to nxsha');
assert(normalizeServerKey('cinesrc') === 'cinesrc', 'cinesrc maps to cinesrc');
assert(normalizeServerKey('rivestream') === 'cinesrc', 'rivestream maps to cinesrc');
assert(normalizeServerKey('zxcstream') === 'zxcstream', 'zxcstream maps to zxcstream');
assert(normalizeServerKey('nontongo') === 'nontongo', 'nontongo maps to nontongo');
assert(normalizeServerKey('framextv') === 'framextv', 'framextv maps to framextv');
assert(normalizeServerKey('fourmovie') === 'fourmovie', 'fourmovie maps to fourmovie');
assert(normalizeServerKey('cinevu') === 'cinevu', 'cinevu maps to cinevu');
assert(normalizeServerKey('vumeto') === 'cinevu', 'vumeto maps to cinevu');
assert(normalizeServerKey('atlantic') === 'atlantic', 'atlantic maps to atlantic');

// Legacy fallback mappings
assert(normalizeServerKey('twoembedskin') === 'twoembed', 'twoembedskin maps to twoembed');
assert(normalizeServerKey('twoembedbiz') === 'twoembed', 'twoembedbiz maps to twoembed');
assert(normalizeServerKey('velarium') === 'cinevu', 'velarium maps to cinevu');
assert(normalizeServerKey('peachify') === 'primesrc', 'peachify maps to primesrc');
assert(normalizeServerKey('anyembed') === 'nxsha', 'anyembed maps to nxsha');
assert(normalizeServerKey('vidlink') === 'primesrc', 'vidlink maps to primesrc');
assert(normalizeServerKey('bingeapi') === 'primesrc', 'bingeapi maps to primesrc');
assert(normalizeServerKey('varkai') === 'nontongo', 'varkai maps to nontongo');
assert(normalizeServerKey('vidsrcto') === 'nontongo', 'vidsrcto maps to nontongo');
assert(normalizeServerKey('autoembed') === 'nxsha', 'autoembed maps to nxsha');
assert(normalizeServerKey('smashystream') === 'nxsha', 'smashystream maps to nxsha');
assert(normalizeServerKey('vidfastpro') === 'twoembed', 'vidfastpro maps to twoembed');
assert(normalizeServerKey('vidsrcme') === 'twoembed', 'vidsrcme maps to twoembed');
assert(normalizeServerKey('vidsrccc') === 'twoembed', 'vidsrccc maps to twoembed');
assert(normalizeServerKey('embedsu') === 'twoembed', 'embedsu maps to twoembed');
assert(normalizeServerKey('cinemaos') === 'primesrc', 'cinemaos maps to primesrc');
assert(normalizeServerKey('multiembed') === 'fourmovie', 'multiembed maps to fourmovie');
assert(normalizeServerKey('unknown_key_xyz') === 'twoembed', 'unknown key falls back to default twoembed');

console.log('\n=== TEST 3: Movie Embed URL Generation across all 10 servers ===');
for (const server of STREAMING_SERVERS) {
  const url = getEmbedStreamUrl({
    serverKey: server.key,
    mediaType: 'movie',
    id: '550',
    tmdbId: '550'
  });
  assert(Boolean(url && url.startsWith('http') && url.includes('550') && !url.toLowerCase().includes('vid')), `${server.name} generates valid non-vid movie URL: ${url}`);
}

console.log('\n=== TEST 4: TV Show Embed URL Generation across all 10 servers ===');
for (const server of STREAMING_SERVERS) {
  const url = getEmbedStreamUrl({
    serverKey: server.key,
    mediaType: 'tv',
    id: '1396',
    tmdbId: '1396',
    season: 2,
    episode: 4
  });
  assert(Boolean(url && url.startsWith('http') && url.includes('1396') && url.includes('2') && url.includes('4') && !url.toLowerCase().includes('vid')), `${server.name} generates valid non-vid TV URL: ${url}`);
}

console.log('\n=== TEST 5: IMDb ID Fallback when tmdbId is missing ===');
const imdbUrl = getEmbedStreamUrl({
  serverKey: 'twoembed',
  mediaType: 'movie',
  id: 'custom_789',
  tmdbId: null,
  imdbId: 'tt0111161'
});
assert(Boolean(imdbUrl && imdbUrl.includes('tt0111161')), `Movie falls back to IMDb ID when tmdbId is missing: ${imdbUrl}`);

const primeImdbUrl = getEmbedStreamUrl({
  serverKey: 'primesrc',
  mediaType: 'movie',
  id: 'custom_789',
  tmdbId: null,
  imdbId: 'tt0111161'
});
assert(Boolean(primeImdbUrl && primeImdbUrl.includes('imdb=tt0111161')), `PrimeSRC uses imdb= parameter when tmdbId is missing: ${primeImdbUrl}`);

console.log('\n=== TEST 6: AniList Guard ===');
// Unmapped AniList ID with no TMDB ID must NOT leak to TMDB-only servers
const unmappedTwoEmbed = getEmbedStreamUrl({
  serverKey: 'twoembed',
  mediaType: 'anime',
  id: 'al_7054',
  tmdbId: null,
  season: 1,
  episode: 1
});
assert(unmappedTwoEmbed === null, 'Unmapped AniList ID returns null until TMDB is resolved (prevents playing wrong show)');

console.log('\n=== TEST 7: Timestamp Seeking Parameter ===');
const seekUrl = getEmbedStreamUrl({
  serverKey: 'twoembed',
  mediaType: 'movie',
  id: '550',
  tmdbId: '550',
  startTime: 120
});
assert(Boolean(seekUrl && seekUrl.includes('start=120')), `Appends start time parameter: ${seekUrl}`);

console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
