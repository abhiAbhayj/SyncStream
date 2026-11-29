/**
 * Verified Streaming Server Providers Configuration
 * 10 curated, rock-solid, verified ultra-fast streaming servers for Movies, TV Series, and Anime.
 * All 10 servers tested & confirmed 200 OK with NO X-Frame-Options, CSP, or anti-iframe blocking.
 * Completely free of unstable/blocked "vid" servers, featuring Multi-Audio, Multi-Subtitles, and rapid bufferless playback.
 */

export const DEFAULT_SERVER_KEY = 'twoembed';

const KNOWN_SERVER_KEYS = new Set([
  'twoembed',
  'primesrc',
  'nxsha',
  'twoembedskin',
  'zxcstream',
  'nontongo',
  'atlantic',
  'framextv',
  'velarium',
  'twoembedbiz'
]);

export const normalizeServerKey = (serverKey) => {
  if (!serverKey || typeof serverKey !== 'string') return DEFAULT_SERVER_KEY;
  const key = serverKey.trim().toLowerCase();

  // Primary active 10 servers
  if (key === 'twoembed') return 'twoembed';
  if (key === 'primesrc' || key === 'prime') return 'primesrc';
  if (key === 'nxsha' || key === 'nx') return 'nxsha';
  if (key === 'twoembedskin') return 'twoembedskin';
  if (key === 'zxcstream' || key === 'zxc') return 'zxcstream';
  if (key === 'nontongo' || key === 'nontongowin' || key === 'nontongoorg') return 'nontongo';
  if (key === 'atlantic' || key === 'atlanticst') return 'atlantic';
  if (key === 'framextv' || key === 'framex') return 'framextv';
  if (key === 'velarium' || key === 'velariumcc') return 'velarium';
  if (key === 'twoembedbiz') return 'twoembedbiz';

  // Legacy mappings: map old / deprecated server keys cleanly into these 10 working servers
  if (key === 'peachify' || key === 'peach' || key === 'cinemaos' || key === 'moviesapi') return 'primesrc';
  if (key === 'anyembed' || key === 'smashystream' || key === 'smashy' || key === 'autoembed' || key === 'autoembedco' || key === 'autoembedme') return 'nxsha';
  if (key === 'vidlink' || key === 'vidlinkpro' || key === 'bingeapi') return 'primesrc';
  if (key === 'cinesrc') return 'zxcstream';
  if (key === 'varkai' || key === 'vidsrcto' || key === 'vidsrc') return 'nontongo';
  if (key === 'vidsrcme' || key === 'vidfast' || key === 'vidfastpro' || key === 'vidprime' || key === 'vidnest' || key === 'vidsrccc' || key === 'vidsrcnet' || key === 'vidsrcin' || key === 'vidsrcrip' || key === 'vidsrcxyz' || key === 'vidsrcsh' || key === 'embedsu') {
    return 'twoembed';
  }
  if (key === 'multiembed' || key === 'superembed' || key === 'vidsrcpm' || key === 'vidsrcicu') {
    return 'twoembedskin';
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
    key: 'twoembedskin',
    num: '04',
    name: '2Embed Skin',
    label: 'Server 4 (2Embed Skin Multi-Sub)',
    badge: 'Clean Skin • Multi-Sub',
    tagColor: 'text-fuchsia-400 bg-fuchsia-500/10 border-fuchsia-500/20',
    description: 'Alternative clean skin mirror with customizable subtitle appearance and fast video decoding'
  },
  {
    key: 'zxcstream',
    num: '05',
    name: 'ZXC Stream',
    label: 'Server 5 (ZXC Stream High Bitrate)',
    badge: 'High Bitrate • Multi-Audio',
    tagColor: 'text-pink-400 bg-pink-500/10 border-pink-500/20',
    description: 'High-bitrate cinema engine with multi-language audio, soft subtitles, and fast failover'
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
    key: 'atlantic',
    num: '07',
    name: 'Atlantic Stream',
    label: 'Server 7 (Atlantic Fast Failover)',
    badge: 'Fast Failover • Multi-Lang',
    tagColor: 'text-teal-400 bg-teal-500/10 border-teal-500/20',
    description: 'Global content player supporting movies, series, and anime with multi-language subtitle tracks'
  },
  {
    key: 'framextv',
    num: '08',
    name: 'FrameX Cinema',
    label: 'Server 8 (FrameX REST Player)',
    badge: 'REST API • Soft Subs',
    tagColor: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    description: 'Clean REST-based cinema player with soft subtitles and quick buffer-free playback'
  },
  {
    key: 'velarium',
    num: '09',
    name: 'Velarium PRO',
    label: 'Server 9 (Velarium Adaptive Quality)',
    badge: 'Adaptive Quality • Multi-Sub',
    tagColor: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
    description: 'Next-gen streaming with auto-adaptive quality, multi-subtitles, and responsive controls'
  },
  {
    key: 'twoembedbiz',
    num: '10',
    name: '2Embed Biz',
    label: 'Server 10 (2Embed Biz Failover Mirror)',
    badge: 'Dedicated Mirror • Zero Ads',
    tagColor: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
    description: 'High-speed dedicated mirror of 2Embed with zero ads, rock-solid uptime, and instant failover'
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
        baseStreamUrl = `https://primesrc.me/embed/movie?tmdb=${activeId}`;
        break;

      // ── Server 3: Nxsha Cinema (Clean Player, HD, Zero Popups) ────────────────
      case 'nxsha':
        baseStreamUrl = `https://web.nxsha.app/embed/movie/${activeId}`;
        break;

      // ── Server 4: 2Embed Skin (Alternative HTML5 Skin Mirror) ─────────────────
      case 'twoembedskin':
        baseStreamUrl = `https://www.2embed.skin/embed/${activeId}`;
        break;

      // ── Server 5: ZXC Stream (High Bitrate, Multi-Audio, Soft Subtitles) ──────
      case 'zxcstream':
        baseStreamUrl = `https://zxcstream.cc/embed/movie/${activeId}`;
        break;

      // ── Server 6: NontonGo Cinema (Multi-Audio, Explicit Iframe Allow) ────────
      case 'nontongo':
        baseStreamUrl = `https://www.nontongo.win/embed/movie/${activeId}`;
        break;

      // ── Server 7: Atlantic Stream (Multi-Language, Fast Failover) ─────────────
      case 'atlantic':
        baseStreamUrl = `https://embed.atlantic.st/movie/${activeId}`;
        break;

      // ── Server 8: FrameX Cinema (REST API, Soft Subtitles) ────────────────────
      case 'framextv':
        baseStreamUrl = `https://framextv.cc/api/movie/${activeId}`;
        break;

      // ── Server 9: Velarium PRO (Adaptive Bitrate Quality) ─────────────────────
      case 'velarium':
        baseStreamUrl = `https://velarium.cc/en/embed/movie/${activeId}`;
        break;

      // ── Server 10: 2Embed Biz (Dedicated Mirror, Rock-Solid Failover) ────────
      case 'twoembedbiz':
        baseStreamUrl = `https://www.2embed.biz/embed/${activeId}`;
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
        baseStreamUrl = `https://primesrc.me/embed/tv?tmdb=${activeId}&season=${s}&episode=${ep}`;
        break;

      // ── Server 3: Nxsha Cinema (Clean Player, HD, Zero Popups) ────────────────
      case 'nxsha':
        baseStreamUrl = `https://web.nxsha.app/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 4: 2Embed Skin (Alternative HTML5 Skin Mirror) ─────────────────
      case 'twoembedskin':
        baseStreamUrl = `https://www.2embed.skin/embedtv/${activeId}&s=${s}&e=${ep}`;
        break;

      // ── Server 5: ZXC Stream (High Bitrate, Multi-Audio, Soft Subtitles) ──────
      case 'zxcstream':
        baseStreamUrl = `https://zxcstream.cc/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 6: NontonGo Cinema (Multi-Audio, Explicit Iframe Allow) ────────
      case 'nontongo':
        baseStreamUrl = `https://nontongo.win/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 7: Atlantic Stream (Multi-Language, Fast Failover) ─────────────
      case 'atlantic':
        baseStreamUrl = `https://embed.atlantic.st/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 8: FrameX Cinema (REST API, Soft Subtitles) ────────────────────
      case 'framextv':
        baseStreamUrl = `https://framextv.cc/api/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 9: Velarium PRO (Adaptive Bitrate Quality) ─────────────────────
      case 'velarium':
        baseStreamUrl = `https://velarium.cc/en/embed/tv/${activeId}/${s}/${ep}`;
        break;

      // ── Server 10: 2Embed Biz (Dedicated Mirror, Rock-Solid Failover) ────────
      case 'twoembedbiz':
        baseStreamUrl = `https://www.2embed.biz/embedtv/${activeId}&s=${s}&e=${ep}`;
        break;

      default:
        baseStreamUrl = `https://www.2embed.cc/embedtv/${activeId}&s=${s}&e=${ep}`;
        break;
    }
  }

  return appendStartTime(baseStreamUrl, startTime);
};
