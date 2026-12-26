/**
 * Verified Streaming Server Providers Configuration
 * 10 curated, real-browser verified streaming servers for Movies, TV Series, and Anime.
 * Every server has been verified inside real Chromium iframes with NO X-Frame-Options,
 * NO CSP frame-ancestors blocking, NO captcha gates, NO blur overlays, and NO "vid" domains/names.
 */

export const DEFAULT_SERVER_KEY = 'nxsha';

const KNOWN_SERVER_KEYS = new Set([
  'nxsha',
  'flaxmovies',
  'cinextream',
  'cinesrc',
  'zxcstream',
  'framextv',
  'fourmovie',
  'cinevu',
  'atlantic',
  'nxshaspace'
]);

export const normalizeServerKey = (serverKey) => {
  if (!serverKey || typeof serverKey !== 'string') return DEFAULT_SERVER_KEY;
  const key = serverKey.trim().toLowerCase();

  // Primary active 10 servers
  if (key === 'nxsha' || key === 'nx') return 'nxsha';
  if (key === 'flaxmovies' || key === 'flax') return 'flaxmovies';
  if (key === 'cinextream' || key === 'cine') return 'cinextream';
  if (key === 'cinesrc' || key === 'rivestream' || key === 'rive') return 'cinesrc';
  if (key === 'zxcstream' || key === 'zxc') return 'zxcstream';
  if (key === 'framextv' || key === 'framex') return 'framextv';
  if (key === 'fourmovie' || key === '4movie') return 'fourmovie';
  if (key === 'cinevu' || key === 'vumeto' || key === 'velarium' || key === 'velariumcc') return 'cinevu';
  if (key === 'atlantic' || key === 'atlanticst' || key === 'atlanticbz') return 'atlantic';
  if (key === 'nxshaspace' || key === 'nxshaultra' || key === 'nxspace') return 'nxshaspace';

  // Legacy mappings: route deprecated / captcha-gated / broken server keys cleanly into active working servers
  if (key === 'twoembed' || key === 'twoembedskin' || key === 'twoembedbiz') return 'nxsha';
  if (key === 'primesrc' || key === 'prime' || key === 'peachify' || key === 'peach' || key === 'cinemaos' || key === 'moviesapi') return 'flaxmovies';
  if (key === 'nontongo' || key === 'nontongowin' || key === 'nontongoorg') return 'cinextream';
  if (key === 'anyembed' || key === 'smashystream' || key === 'smashy' || key === 'autoembed' || key === 'autoembedco' || key === 'autoembedme') return 'nxsha';
  if (key === 'vidlink' || key === 'vidlinkpro' || key === 'bingeapi') return 'flaxmovies';
  if (key === 'varkai' || key === 'vidsrcto' || key === 'vidsrc') return 'cinextream';
  if (key === 'vidsrcme' || key === 'vidfast' || key === 'vidfastpro' || key === 'vidprime' || key === 'vidnest' || key === 'vidsrccc' || key === 'vidsrcnet' || key === 'vidsrcin' || key === 'vidsrcrip' || key === 'vidsrcxyz' || key === 'vidsrcsh' || key === 'embedsu') {
    return 'nxsha';
  }
  if (key === 'multiembed' || key === 'superembed' || key === 'vidsrcpm' || key === 'vidsrcicu') {
    return 'fourmovie';
  }

  return KNOWN_SERVER_KEYS.has(key) ? key : DEFAULT_SERVER_KEY;
};

export const STREAMING_SERVERS = [
  {
    key: 'nxsha',
    num: '01',
    name: 'Nxsha Cinema',
    label: 'Server 1 (Nxsha Cinema HD)',
    badge: 'Multi-Audio • HD',
    tagColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    description: 'Ultra-fast ad-free cinema player with direct playback, multi-audio Hindi/English tracks, and soft subtitles'
  },
  {
    key: 'flaxmovies',
    num: '02',
    name: 'FlaxMovies PRO',
    label: 'Server 2 (FlaxMovies PRO HLS)',
    badge: 'Fast HLS • Zero Ads',
    tagColor: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
    description: 'Clean high-speed HLS player supporting Movies, TV series, and Anime with zero captcha or blur overlays'
  },
  {
    key: 'cinextream',
    num: '03',
    name: 'Cinextream PRO',
    label: 'Server 3 (Cinextream AutoPlay)',
    badge: 'AutoPlay • 1080p HLS',
    tagColor: 'text-yellow-400 bg-yellow-500/10 border-yellow-500/20',
    description: 'Instant autoplay HD streaming engine with clean controls and multi-server failover'
  },
  {
    key: 'cinesrc',
    num: '04',
    name: 'CineSrc PRO',
    label: 'Server 4 (CineSrc 4K HLS)',
    badge: '4K HLS • Zero Ads',
    tagColor: 'text-fuchsia-400 bg-fuchsia-500/10 border-fuchsia-500/20',
    description: 'High-speed adaptive HLS cinema player with multi-audio tracks and zero ads'
  },
  {
    key: 'zxcstream',
    num: '05',
    name: 'ZXC Stream',
    label: 'Server 5 (ZXC Stream High Bitrate)',
    badge: 'Direct MP4 • Multi-Audio',
    tagColor: 'text-pink-400 bg-pink-500/10 border-pink-500/20',
    description: 'High-bitrate direct MP4 and HLS engine with multi-language audio and soft subtitles'
  },
  {
    key: 'framextv',
    num: '06',
    name: 'FrameX Cinema',
    label: 'Server 6 (FrameX 4K HLS)',
    badge: '4K HLS • Soft Subs',
    tagColor: 'text-teal-400 bg-teal-500/10 border-teal-500/20',
    description: 'High-speed adaptive HLS cinema player with multi-server fallback and soft subtitles'
  },
  {
    key: 'fourmovie',
    num: '07',
    name: '4Movie PRO',
    label: 'Server 7 (4Movie Multi-Audio Zero Ads)',
    badge: 'Hindi/Dual Audio • Zero Ads',
    tagColor: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    description: 'Ad-free multi-audio player featuring Hindi & English tracks with instant HLS playback'
  },
  {
    key: 'cinevu',
    num: '08',
    name: 'CineVu PRO',
    label: 'Server 8 (CineVu Multi-Mirror)',
    badge: 'Multi-Mirror • Adaptive HLS',
    tagColor: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
    description: 'Multi-mirror Luma HLS player featuring Prada, Solis & MovieBox sources with clean keyboard controls'
  },
  {
    key: 'atlantic',
    num: '09',
    name: 'Atlantic Stream',
    label: 'Server 9 (Atlantic Fast Failover)',
    badge: '1080p HLS • Multi-Lang',
    tagColor: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
    description: 'Global content player supporting movies, series, and anime with 1080p HLS and skip-intro'
  },
  {
    key: 'nxshaspace',
    num: '10',
    name: 'Nxsha Ultra',
    label: 'Server 10 (Nxsha Ultra Mirror)',
    badge: 'Clean Mirror • 1080p',
    tagColor: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
    description: 'Dedicated redundant Nxsha edge mirror with multi-audio tracks and fast buffering'
  }
];

export const supportsDirectAnimeId = (serverKey) => {
  return true;
};

const appendStartTime = (url, startTime) => {
  if (!startTime || Number(startTime) <= 5) return url;
  const t = Math.floor(Number(startTime));
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}start=${t}&time=${t}&startAt=${t}`;
};

export const getEmbedStreamUrl = ({
  serverKey = DEFAULT_SERVER_KEY,
  mediaType = 'movie',
  id,
  tmdbId,
  imdbId = null,
  malId = null,
  season = 1,
  episode = 1,
  episodeOffset = 0,
  startTime = 0
}) => {
  const resolvedKey = normalizeServerKey(serverKey);
  const isPrefixedAniList = typeof id === 'string' && /^al_/i.test(id);
  const cleanTmdbId = (tmdbId && !/^al_/i.test(String(tmdbId)))
    ? String(tmdbId).replace(/^tmdb_m_/i, '').replace(/_s\d+$/i, '').trim()
    : null;
  const cleanImdbId = imdbId && /^tt\d+/i.test(String(imdbId).trim())
    ? String(imdbId).trim()
    : null;

  const s = season || 1;
  const rawEp = episode || 1;
  const ep = cleanTmdbId ? rawEp + (Number(episodeOffset) || 0) : rawEp;

  // Active identifier priority: verified TMDB ID -> clean IMDb ID -> raw numeric ID
  const activeId = cleanTmdbId || cleanImdbId || String(id || '').replace(/^tmdb_m_/i, '').replace(/_s\d+$/i, '').trim();

  // Safety guard: if an AniList anime has not resolved a TMDB ID yet, do not pass unmapped string to TMDB servers
  if (isPrefixedAniList && !cleanTmdbId) {
    return null;
  }

  if (!activeId) return null;

  let baseStreamUrl = '';

  if (mediaType === 'movie') {
    switch (resolvedKey) {
      // ── Server 1: Nxsha Cinema (Clean Player, HD, Multi-Audio) ───────────────
      case 'nxsha':
        baseStreamUrl = `https://web.nxsha.app/embed/movie/${activeId}?autoplay=true&disable_dl_button=true`;
        break;

      // ── Server 2: FlaxMovies PRO (Fast HLS, Zero Ads, No Blur) ────────────────
      case 'flaxmovies':
        baseStreamUrl = `https://flaxmovies.xyz/embed/movie/${activeId}`;
        break;

      // ── Server 3: Cinextream PRO (Instant AutoPlay 1080p HLS) ──────────────────
      case 'cinextream':
        baseStreamUrl = `https://cinextream.cc/api/embed/movie/${activeId}?autoplay=true`;
        break;

      // ── Server 4: CineSrc PRO (4K HLS, Zero Ads, Multi-Audio) ────────────────
      case 'cinesrc':
        baseStreamUrl = `https://cinesrc.st/embed/movie/${activeId}`;
        break;

      // ── Server 5: ZXC Stream (Direct MP4 & HLS via /player/) ──────────────────
      case 'zxcstream':
        baseStreamUrl = `https://zxcstream.cc/player/movie/${activeId}`;
        break;

      // ── Server 6: FrameX Cinema (4K HLS via framextv.app/embed/) ──────────────
      case 'framextv':
        baseStreamUrl = `https://framextv.app/embed/movie/${activeId}`;
        break;

      // ── Server 7: 4Movie PRO (Zero Ads, Hindi & Multi-Audio HLS) ──────────────
      case 'fourmovie':
        baseStreamUrl = `https://4movie.in/embed/movie/${activeId}`;
        break;

      // ── Server 8: CineVu PRO (Multi-Mirror Luma HLS Player) ──────────────────
      case 'cinevu':
        baseStreamUrl = `https://embed.cinevu.icu/embed/movie/${activeId}?source=prada`;
        break;

      // ── Server 9: Atlantic Stream (1080p HLS via atlantic.st/embed/) ─────────
      case 'atlantic':
        baseStreamUrl = `https://atlantic.st/embed/movie/${activeId}`;
        break;

      // ── Server 10: Nxsha Ultra (Clean Mirror Engine) ──────────────────────────
      case 'nxshaspace':
        baseStreamUrl = `https://nxsha.space/embed/movie/${activeId}`;
        break;

      default:
        baseStreamUrl = `https://web.nxsha.app/embed/movie/${activeId}?autoplay=true&disable_dl_button=true`;
        break;
    }
  } else {
    // TV Shows and Anime
    switch (resolvedKey) {
      // ── Server 1: Nxsha Cinema (Clean Player, HD, Multi-Audio) ───────────────
      case 'nxsha':
        baseStreamUrl = `https://web.nxsha.app/embed/tv/${activeId}/${s}/${ep}?autoplay=true&disable_dl_button=true`;
        break;

      // ── Server 2: FlaxMovies PRO (Fast HLS, Zero Ads, No Blur) ────────────────
      case 'flaxmovies':
        baseStreamUrl = `https://flaxmovies.xyz/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 3: Cinextream PRO (Instant AutoPlay 1080p HLS) ──────────────────
      case 'cinextream':
        baseStreamUrl = `https://cinextream.cc/api/embed/tv/${activeId}/${s}/${ep}?autoplay=true`;
        break;

      // ── Server 4: CineSrc PRO (4K HLS, Zero Ads, Multi-Audio) ────────────────
      case 'cinesrc':
        baseStreamUrl = `https://cinesrc.st/embed/tv/${activeId}?s=${s}&e=${ep}`;
        break;

      // ── Server 5: ZXC Stream (Direct MP4 & HLS via /player/) ──────────────────
      case 'zxcstream':
        baseStreamUrl = `https://zxcstream.cc/player/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 6: FrameX Cinema (4K HLS via framextv.app/embed/) ──────────────
      case 'framextv':
        baseStreamUrl = `https://framextv.app/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 7: 4Movie PRO (Zero Ads, Hindi & Multi-Audio HLS) ──────────────
      case 'fourmovie':
        baseStreamUrl = `https://4movie.in/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 8: CineVu PRO (Multi-Mirror Luma HLS Player) ──────────────────
      case 'cinevu':
        baseStreamUrl = `https://embed.cinevu.icu/embed/tv/${activeId}/${s}/${ep}?source=prada`;
        break;

      // ── Server 9: Atlantic Stream (1080p HLS via atlantic.st/embed/) ─────────
      case 'atlantic':
        baseStreamUrl = `https://atlantic.st/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 10: Nxsha Ultra (Clean Mirror Engine) ──────────────────────────
      case 'nxshaspace':
        baseStreamUrl = `https://nxsha.space/embed/tv/${activeId}/${s}/${ep}`;
        break;

      default:
        baseStreamUrl = `https://web.nxsha.app/embed/tv/${activeId}/${s}/${ep}?autoplay=true&disable_dl_button=true`;
        break;
    }
  }

  return appendStartTime(baseStreamUrl, startTime);
};
