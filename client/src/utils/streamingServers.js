/**
 * Verified Streaming Server Providers Configuration
 * 10 curated, real-browser verified streaming servers for Movies, TV Series, and Anime.
 * Every server has been verified inside real Chromium iframes with NO X-Frame-Options,
 * NO CSP frame-ancestors blocking, NO captcha gates, and NO "vid" domains/names.
 */

export const DEFAULT_SERVER_KEY = 'twoembed';

const KNOWN_SERVER_KEYS = new Set([
  'twoembed',
  'primesrc',
  'nxsha',
  'rivestream',
  'zxcstream',
  'nontongo',
  'framextv',
  'fourmovie',
  'vumeto',
  'atlantic'
]);

export const normalizeServerKey = (serverKey) => {
  if (!serverKey || typeof serverKey !== 'string') return DEFAULT_SERVER_KEY;
  const key = serverKey.trim().toLowerCase();

  // Primary active 10 servers
  if (key === 'twoembed') return 'twoembed';
  if (key === 'primesrc' || key === 'prime') return 'primesrc';
  if (key === 'nxsha' || key === 'nx') return 'nxsha';
  if (key === 'rivestream' || key === 'rive') return 'rivestream';
  if (key === 'zxcstream' || key === 'zxc') return 'zxcstream';
  if (key === 'nontongo' || key === 'nontongowin' || key === 'nontongoorg') return 'nontongo';
  if (key === 'framextv' || key === 'framex') return 'framextv';
  if (key === 'fourmovie' || key === '4movie') return 'fourmovie';
  if (key === 'vumeto') return 'vumeto';
  if (key === 'atlantic' || key === 'atlanticst' || key === 'atlanticbz') return 'atlantic';

  // Legacy mappings: map old / deprecated / broken server keys cleanly into active working servers
  if (key === 'twoembedskin' || key === 'twoembedbiz') return 'twoembed';
  if (key === 'velarium' || key === 'velariumcc') return 'vumeto';
  if (key === 'peachify' || key === 'peach' || key === 'cinemaos' || key === 'moviesapi') return 'primesrc';
  if (key === 'anyembed' || key === 'smashystream' || key === 'smashy' || key === 'autoembed' || key === 'autoembedco' || key === 'autoembedme') return 'nxsha';
  if (key === 'vidlink' || key === 'vidlinkpro' || key === 'bingeapi') return 'primesrc';
  if (key === 'cinesrc') return 'rivestream';
  if (key === 'varkai' || key === 'vidsrcto' || key === 'vidsrc') return 'nontongo';
  if (key === 'vidsrcme' || key === 'vidfast' || key === 'vidfastpro' || key === 'vidprime' || key === 'vidnest' || key === 'vidsrccc' || key === 'vidsrcnet' || key === 'vidsrcin' || key === 'vidsrcrip' || key === 'vidsrcxyz' || key === 'vidsrcsh' || key === 'embedsu') {
    return 'twoembed';
  }
  if (key === 'multiembed' || key === 'superembed' || key === 'vidsrcpm' || key === 'vidsrcicu') {
    return 'fourmovie';
  }

  return KNOWN_SERVER_KEYS.has(key) ? key : DEFAULT_SERVER_KEY;
};

export const STREAMING_SERVERS = [
  {
    key: 'twoembed',
    num: '01',
    name: '2Embed PRO',
    label: 'Server 1 (2Embed PRO Zero Ads)',
    badge: 'HTML5 • Zero Ads',
    tagColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    description: 'Ultra-fast HTML5 streaming player with multi-language subtitle tracks and zero intrusive ads'
  },
  {
    key: 'primesrc',
    num: '02',
    name: 'PrimeSRC PRO',
    label: 'Server 2 (PrimeSRC Fast HLS)',
    badge: 'Fast HLS • Zero Ads',
    tagColor: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
    description: 'High-speed dedicated HLS cinema engine with instant buffering and multi-subtitles'
  },
  {
    key: 'nxsha',
    num: '03',
    name: 'Nxsha Cinema',
    label: 'Server 3 (Nxsha Cinema HD)',
    badge: 'Clean Player • HD',
    tagColor: 'text-yellow-400 bg-yellow-500/10 border-yellow-500/20',
    description: 'Modern ad-free cinema stream player with clean UI, zero popups, and high-speed delivery'
  },
  {
    key: 'rivestream',
    num: '04',
    name: 'RiveStream PRO',
    label: 'Server 4 (RiveStream Multi-Mirror)',
    badge: 'Multi-Server • 4K HLS',
    tagColor: 'text-fuchsia-400 bg-fuchsia-500/10 border-fuchsia-500/20',
    description: 'Multi-source HLS cinema player with instant server failover, dual audio, and external subtitles'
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
    key: 'nontongo',
    num: '06',
    name: 'NontonGo Cinema',
    label: 'Server 6 (NontonGo Multi-Audio)',
    badge: 'Multi-Audio • XFO Free',
    tagColor: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
    description: 'Dedicated multi-audio stream player with explicit iframe permission and international tracks'
  },
  {
    key: 'framextv',
    num: '07',
    name: 'FrameX Cinema',
    label: 'Server 7 (FrameX 4K HLS)',
    badge: '4K HLS • Soft Subs',
    tagColor: 'text-teal-400 bg-teal-500/10 border-teal-500/20',
    description: 'High-speed adaptive HLS cinema player with multi-server fallback and soft subtitles'
  },
  {
    key: 'fourmovie',
    num: '08',
    name: '4Movie PRO',
    label: 'Server 8 (4Movie Multi-Audio Zero Ads)',
    badge: 'Hindi/Dual Audio • Zero Ads',
    tagColor: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    description: 'Ad-free multi-audio player featuring Hindi & English tracks with instant HLS playback'
  },
  {
    key: 'vumeto',
    num: '09',
    name: 'Vumeto PRO',
    label: 'Server 9 (Vumeto 4K Adaptive)',
    badge: '4K Adaptive • Multi-Sub',
    tagColor: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
    description: 'Next-gen 4K adaptive bitrate streaming player with multi-provider failover and clean controls'
  },
  {
    key: 'atlantic',
    num: '10',
    name: 'Atlantic Stream',
    label: 'Server 10 (Atlantic Fast Failover)',
    badge: '1080p HLS • Multi-Lang',
    tagColor: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
    description: 'Global content player supporting movies, series, and anime with 1080p HLS and skip-intro'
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
      // ── Server 1: 2Embed PRO (HTML5, Zero Ads, Multi-Subtitles) ───────────────
      case 'twoembed':
        baseStreamUrl = `https://www.2embed.cc/embed/${activeId}`;
        break;

      // ── Server 2: PrimeSRC PRO (Fast HLS, Zero Ads, Multi-Subtitles) ──────────
      case 'primesrc':
        baseStreamUrl = (cleanImdbId && !cleanTmdbId)
          ? `https://primesrc.me/embed/movie?imdb=${cleanImdbId}`
          : `https://primesrc.me/embed/movie?tmdb=${activeId}`;
        break;

      // ── Server 3: Nxsha Cinema (Clean Player, HD, Zero Popups) ────────────────
      case 'nxsha':
        baseStreamUrl = `https://web.nxsha.app/embed/movie/${activeId}`;
        break;

      // ── Server 4: RiveStream PRO (Multi-Server 4K HLS, External Subs) ─────────
      case 'rivestream':
        baseStreamUrl = `https://rivestream.pro/embed?type=movie&id=${activeId}`;
        break;

      // ── Server 5: ZXC Stream (Direct MP4 & HLS via /player/) ──────────────────
      case 'zxcstream':
        baseStreamUrl = `https://zxcstream.cc/player/movie/${activeId}`;
        break;

      // ── Server 6: NontonGo Cinema (Multi-Audio, Explicit Iframe Allow) ────────
      case 'nontongo':
        baseStreamUrl = `https://www.nontongo.win/embed/movie/${activeId}`;
        break;

      // ── Server 7: FrameX Cinema (4K HLS via framextv.fun/embed/) ──────────────
      case 'framextv':
        baseStreamUrl = `https://framextv.fun/embed/movie/${activeId}`;
        break;

      // ── Server 8: 4Movie PRO (Zero Ads, Hindi & Multi-Audio HLS) ──────────────
      case 'fourmovie':
        baseStreamUrl = `https://4movie.in/embed/movie/${activeId}`;
        break;

      // ── Server 9: Vumeto PRO (4K Adaptive HLS, Multi-Subtitles) ───────────────
      case 'vumeto':
        baseStreamUrl = `https://vumeto.xyz/embed/movie/${activeId}`;
        break;

      // ── Server 10: Atlantic Stream (1080p HLS via atlantic.bz/embed/) ─────────
      case 'atlantic':
        baseStreamUrl = `https://atlantic.bz/embed/movie/${activeId}`;
        break;

      default:
        baseStreamUrl = `https://www.2embed.cc/embed/${activeId}`;
        break;
    }
  } else {
    // TV Shows and Anime
    switch (resolvedKey) {
      // ── Server 1: 2Embed PRO (HTML5, Zero Ads, Multi-Subtitles) ───────────────
      case 'twoembed':
        baseStreamUrl = `https://www.2embed.cc/embedtv/${activeId}&s=${s}&e=${ep}`;
        break;

      // ── Server 2: PrimeSRC PRO (Fast HLS, Zero Ads, Multi-Subtitles) ──────────
      case 'primesrc':
        baseStreamUrl = (cleanImdbId && !cleanTmdbId)
          ? `https://primesrc.me/embed/tv?imdb=${cleanImdbId}&season=${s}&episode=${ep}`
          : `https://primesrc.me/embed/tv?tmdb=${activeId}&season=${s}&episode=${ep}`;
        break;

      // ── Server 3: Nxsha Cinema (Clean Player, HD, Zero Popups) ────────────────
      case 'nxsha':
        baseStreamUrl = `https://web.nxsha.app/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 4: RiveStream PRO (Multi-Server 4K HLS, External Subs) ─────────
      case 'rivestream':
        baseStreamUrl = `https://rivestream.pro/embed?type=tv&id=${activeId}&season=${s}&episode=${ep}`;
        break;

      // ── Server 5: ZXC Stream (Direct MP4 & HLS via /player/) ──────────────────
      case 'zxcstream':
        baseStreamUrl = `https://zxcstream.cc/player/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 6: NontonGo Cinema (Multi-Audio, Explicit Iframe Allow) ────────
      case 'nontongo':
        baseStreamUrl = `https://nontongo.win/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 7: FrameX Cinema (4K HLS via framextv.fun/embed/) ──────────────
      case 'framextv':
        baseStreamUrl = `https://framextv.fun/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 8: 4Movie PRO (Zero Ads, Hindi & Multi-Audio HLS) ──────────────
      case 'fourmovie':
        baseStreamUrl = `https://4movie.in/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 9: Vumeto PRO (4K Adaptive HLS, Multi-Subtitles) ───────────────
      case 'vumeto':
        baseStreamUrl = `https://vumeto.xyz/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 10: Atlantic Stream (1080p HLS via atlantic.bz/embed/) ─────────
      case 'atlantic':
        baseStreamUrl = `https://atlantic.bz/embed/tv/${activeId}/${s}/${ep}`;
        break;

      default:
        baseStreamUrl = `https://www.2embed.cc/embedtv/${activeId}&s=${s}&e=${ep}`;
        break;
    }
  }

  return appendStartTime(baseStreamUrl, startTime);
};
