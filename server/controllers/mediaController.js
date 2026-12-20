import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from '../config/db.js';
import dotenv from 'dotenv';
import { getSongDetails, getTrendingMusicDirect } from './musicController.js';
import {
  resolveMangaCovers,
  formatMangaDexItems,
  getAniListMangaDetail,
  healMangaWatchlistCovers,
  isValidCoverUrl,
  fetchMangaFeedWithCovers
} from '../utils/mangaCovers.js';
import {
  resolveMediaQualitySync,
  resolveMediaQualityAsync,
  enrichMediaQualityList
} from '../utils/mediaQualityResolver.js';
import { resolveAnimeTmdbMapping } from '../utils/animeTmdbMapper.js';
import {
  resolveMangaChaptersDirectory,
  resolveChapterPages,
  fetchProxiedMangaImage
} from '../utils/mangaChapters.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TMDB_API_KEY = process.env.TMDB_API_KEY;
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';

// Re-export unified synchronous quality resolver for backwards compatibility
export const resolveMediaQuality = resolveMediaQualitySync;

// Resolve exact TMDB ID, type ('tv'|'movie'), season & episodeOffset for any AniList anime entry
export const resolveAnimeTmdb = async (req, res) => {
  try {
    const {
      alId,
      malId,
      titleEnglish = '',
      titleRomaji = '',
      titleNative = '',
      format = '',
      startDate = '',
      seasonYear = '',
      countryOfOrigin = 'JP',
      prequels = ''
    } = req.query;

    const prequelTitles = String(prequels || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);

    const mapping = await resolveAnimeTmdbMapping({
      alId,
      malId,
      titleEnglish,
      titleRomaji,
      titleNative,
      format,
      startDate,
      seasonYear: seasonYear ? parseInt(seasonYear, 10) : null,
      countryOfOrigin,
      prequelTitles
    });

    if (!mapping) {
      return res.json({ found: false, tmdbId: null, tmdbType: null, tmdbSeason: 1, episodeOffset: 0, tmdbSeasons: [] });
    }

    return res.json({ found: true, ...mapping });
  } catch (err) {
    console.warn('[AnimeTMDB Route Error]:', err.message);
    return res.json({ found: false, tmdbId: null, tmdbType: null, tmdbSeason: 1, episodeOffset: 0, tmdbSeasons: [] });
  }
};

// Batch resolve authoritative 'HD' vs 'CAM' quality tags for client-side lists / guest Continue Watching
export const resolveMediaQualities = async (req, res) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
    const normalized = rawItems.map((it) => ({
      ...it,
      id: it?.id || it?.external_media_id,
      media_type: it?.media_type || it?.type || 'movie'
    }));
    await enrichMediaQualityList(normalized);
    const qualities = {};
    const releaseDates = {};
    for (const item of normalized) {
      const k = `${String(item.media_type).toLowerCase()}:${String(item.external_media_id || item.id || '')}`;
      if (item.quality === 'HD' || item.quality === 'CAM') {
        qualities[k] = item.quality;
      }
      if (item.release_date) {
        releaseDates[k] = item.release_date;
      }
    }
    res.json({ qualities, releaseDates });
  } catch (err) {
    console.warn('[Quality Batch Error]:', err.message);
    res.json({ qualities: {}, releaseDates: {} });
  }
};

// Highly detailed mock data for TMDB fallback
const MOCK_MOVIES = [
  {
    id: 'sintel',
    title: 'Sintel (Open Movie)',
    overview: 'A lone female warrior, Sintel, searches for her baby dragon companion, Scales. Along her journey, she faces challenges that force her to confront her own past and desires.',
    poster_path: 'https://upload.wikimedia.org/wikipedia/commons/8/8f/Sintel_poster.jpg',
    backdrop_path: 'https://durian.blender.org/wp-content/uploads/2010/10/sintel_concept_artwork.jpg',
    release_date: '2010-09-27',
    vote_average: 8.2,
    genres: [{ id: '16', name: 'Animation' }, { id: '14', name: 'Fantasy' }, { id: '28', name: 'Action' }],
    media_type: 'movie',
    video_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
    youtube_trailer: 'eRsGyueVLvQ'
  },
  {
    id: 'tears-of-steel',
    title: 'Tears of Steel (Open Movie)',
    overview: 'Set in a dystopian future Amsterdam, a group of scientists attempts to save the world from destructive giant robots by traveling back in time to change a critical decision in their past.',
    poster_path: 'https://mango.blender.org/wp-content/uploads/2012/09/poster_v2_small.jpg',
    backdrop_path: 'https://mango.blender.org/wp-content/uploads/2012/03/robot_concept_art.jpg',
    release_date: '2012-09-26',
    vote_average: 7.9,
    genres: [{ id: '878', name: 'Science Fiction' }, { id: '28', name: 'Action' }],
    media_type: 'movie',
    video_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
    youtube_trailer: 'R6MlUcmO1Mc'
  },
  {
    id: 'big-buck-bunny',
    title: 'Big Buck Bunny (Open Movie)',
    overview: 'A giant, friendly forest rabbit decides to take revenge on three bullying rodents who disrupted his peaceful morning routine and harmed his forest friends.',
    poster_path: 'https://upload.wikimedia.org/wikipedia/commons/c/c5/Big_Buck_Bunny_堅_2008_堅_Poster.jpg',
    backdrop_path: 'https://peach.blender.org/wp-content/uploads/peach_bunny_small.jpg',
    release_date: '2008-05-30',
    vote_average: 7.5,
    genres: [{ id: '16', name: 'Animation' }, { id: '35', name: 'Comedy' }, { id: '10751', name: 'Family' }],
    media_type: 'movie',
    video_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    youtube_trailer: 'YE7VzlLtp-4'
  },
  {
    id: 'elephants-dream',
    title: 'Elephants Dream (Open Movie)',
    overview: 'A surreal journey of two characters, Proog and Emo, inside a giant, chaotic machine that mirrors their psychological quirks and diverging visions of reality.',
    poster_path: 'https://orange.blender.org/wp-content/themes/orange/images/header_left.jpg',
    backdrop_path: 'https://orange.blender.org/wp-content/uploads/2006/03/production_design_02.jpg',
    release_date: '2006-03-24',
    vote_average: 7.0,
    genres: [{ id: '16', name: 'Animation' }, { id: '878', name: 'Science Fiction' }],
    media_type: 'movie',
    video_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    youtube_trailer: 'TLkA04hqLY0'
  }
];

const MOCK_TV = [
  {
    id: 'cosmos-laundromat',
    name: 'Cosmos Laundromat',
    overview: 'On a desolate island, a depressed sheep named Franck meets a mysterious salesman who offers him a spiritual, dimension-hopping laundry service to alter his destiny.',
    poster_path: 'https://upload.wikimedia.org/wikipedia/commons/e/ec/Cosmos_Laundromat_-_First_Cycle.webm.jpg',
    backdrop_path: 'https://gooseberry.blender.org/wp-content/uploads/2015/03/laundromat_inside.jpg',
    first_air_date: '2015-08-10',
    vote_average: 8.5,
    genres: [{ id: '16', name: 'Animation' }, { id: '10765', name: 'Sci-Fi & Fantasy' }, { id: '35', name: 'Comedy' }],
    media_type: 'tv',
    video_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4', // Example video
    youtube_trailer: 'YOF538VwV6A'
  }
];

// Helper to check if TMDB is configured
const isTmdbConfigured = () => {
  return TMDB_API_KEY && TMDB_API_KEY !== '' && TMDB_API_KEY !== 'your_tmdb_api_key_here';
};

// Strict classifier for Japanese Animation to prevent TV/Anime leakage
export const isAnimeItem = (item) => {
  if (!item) return false;
  const isJapanese = item.original_language === 'ja' || item.origin_country?.includes('JP');
  const isAnimation = item.genre_ids?.includes(16) || item.genres?.some(g => g.id === 16 || g.id === '16' || g.name === 'Animation');
  return Boolean(isJapanese && isAnimation);
};

// Exclude Talk (10767), News (10763), Reality (10764), Soap (10766), and Kids (10762) from scripted TV feeds
const TV_EXCLUDED_GENRES = '10767,10763,10764,10766,10762';
const TV_EXCLUDED_GENRE_SET = new Set([10767, 10763, 10764, 10766, 10762]);
const isCleanScriptedTv = (item) => {
  if (!item || isAnimeItem(item)) return false;
  const ids = item.genre_ids || [];
  return !ids.some((gId) => TV_EXCLUDED_GENRE_SET.has(Number(gId)));
};

// Split TMDB combined TV genres (10759 Action & Adventure, 10765 Sci-Fi & Fantasy, 10768 War & Politics) into clean single genres
const TV_SINGLE_GENRE_MAP = {
  'tv_action': { with_genres: '10759', matchGenreId: 10759 },
  'tv_adventure': { with_genres: '10759', with_keywords: '322942|6054|175428|320073|10084', matchGenreId: 10759 },
  'tv_scifi': { with_genres: '10765', with_keywords: '9882|4565|9951|161176|2964|388006', matchGenreId: 10765 },
  'tv_fantasy': { with_genres: '10765', with_keywords: '2343|12554|177912|14643|3205|293198', matchGenreId: 10765 },
  'tv_horror': { with_keywords: '315058|12377|3133|15001' },
  'tv_thriller': { with_keywords: '316362|10683|10714|10410' },
  'tv_war': { with_genres: '10768', with_keywords: '1956|6092|1465|10085|273967', matchGenreId: 10768 },
  'tv_politics': { with_genres: '10768', with_keywords: '6078|6086|5923|156091', matchGenreId: 10768 }
};

const splitCombinedTmdbGenres = (genres = [], mediaType = 'tv') => {
  const out = [];
  const seen = new Set();
  const pushUnique = (id, name) => {
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ id, name });
    }
  };
  for (const g of genres) {
    const gId = String(g.id);
    if (mediaType === 'tv' && gId === '10759') {
      pushUnique('tv_action', 'Action');
      pushUnique('tv_adventure', 'Adventure');
    } else if (mediaType === 'tv' && gId === '10765') {
      pushUnique('tv_scifi', 'Sci-Fi');
      pushUnique('tv_fantasy', 'Fantasy');
    } else if (mediaType === 'tv' && gId === '10768') {
      pushUnique('tv_war', 'War');
      pushUnique('tv_politics', 'Politics');
    } else if (mediaType === 'anime' && gId === '10759') {
      pushUnique('Action', 'Action');
      pushUnique('Adventure', 'Adventure');
    } else if (mediaType === 'anime' && gId === '10765') {
      pushUnique('Sci-Fi', 'Sci-Fi');
      pushUnique('Fantasy', 'Fantasy');
    } else {
      pushUnique(gId, g.name);
    }
  }
  return out;
};

const formatShortDate = (isoDate) => {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (isNaN(d.getTime())) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
};

// Helper to search and map Anime titles to TMDB IDs
const getTmdbIdForAnime = async (title, titleEnglish, releaseDate) => {
  if (!isTmdbConfigured()) return null;
  const queries = [];
  if (titleEnglish) queries.push(titleEnglish);
  if (title && title !== titleEnglish) queries.push(title);
  
  // Also add clean base title (without "Season 2", "2nd Season", "Part 2", etc.)
  [titleEnglish, title].forEach(t => {
    if (t) {
      const base = t.replace(/season\s*\d+|\d+(?:nd|rd|th)?\s*season|part\s*\d+|cour\s*\d+/gi, '').trim();
      if (base && base.length >= 3 && !queries.includes(base)) {
        queries.push(base);
      }
    }
  });

  // Extract year from releaseDate
  let year = null;
  if (releaseDate) {
    const match = releaseDate.match(/\b\d{4}\b/);
    if (match) year = match[0];
  }

  for (const q of queries) {
    try {
      // 1. Search TV Shows
      let tvUrl = `${TMDB_BASE_URL}/search/tv?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(q)}`;
      if (year) tvUrl += `&first_air_date_year=${year}`;
      let searchRes = await axios.get(tvUrl);
      if (searchRes.data.results && searchRes.data.results.length > 0) {
        return { id: searchRes.data.results[0].id.toString(), type: 'tv' };
      }
      
      // If we used a year and got no results, try without year
      if (year) {
        tvUrl = `${TMDB_BASE_URL}/search/tv?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(q)}`;
        searchRes = await axios.get(tvUrl);
        if (searchRes.data.results && searchRes.data.results.length > 0) {
          return { id: searchRes.data.results[0].id.toString(), type: 'tv' };
        }
      }

      // 2. Search Movies
      let movieUrl = `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(q)}`;
      if (year) movieUrl += `&primary_release_year=${year}`;
      let movieRes = await axios.get(movieUrl);
      if (movieRes.data.results && movieRes.data.results.length > 0) {
        return { id: movieRes.data.results[0].id.toString(), type: 'movie' };
      }
      
      if (year) {
        movieUrl = `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(q)}`;
        movieRes = await axios.get(movieUrl);
        if (movieRes.data.results && movieRes.data.results.length > 0) {
          return { id: movieRes.data.results[0].id.toString(), type: 'movie' };
        }
      }
    } catch (err) {
      console.warn(`TMDB Anime lookup query "${q}" failed:`, err.message);
    }
  }
  return null;
};

// AniList Cache Maps
const anilistSearchCache = new Map();
const anilistDetailCache = new Map();

// Search AniList for all anime entries, sequels, prequels, movies, OVAs, ONAs
export const searchAniListAnime = async (query, page = 1) => {
  const cacheKey = `${query.toLowerCase().trim()}_p${page}`;
  if (anilistSearchCache.has(cacheKey)) {
    const cached = anilistSearchCache.get(cacheKey);
    if (Date.now() - cached.timestamp < 10 * 60 * 1000) {
      return cached.data;
    }
  }

  const gqlQuery = `
    query ($search: String, $page: Int) {
      Page(page: $page, perPage: 25) {
        media(search: $search, type: ANIME, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
          id
          title { english romaji native }
          format
          episodes
          duration
          status
          season
          seasonYear
          startDate { year month day }
          averageScore
          description(asHtml: false)
          coverImage { large extraLarge }
          bannerImage
          genres
          relations {
            edges {
              relationType
              node {
                id
                title { english romaji native }
                format
                status
                episodes
                coverImage { large extraLarge }
                startDate { year month day }
                seasonYear
                averageScore
              }
            }
          }
        }
      }
    }
  `;

  try {
    const res = await axios.post('https://graphql.anilist.co', {
      query: gqlQuery,
      variables: { search: query.trim(), page }
    }, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 6000
    });

    const rawList = res.data?.data?.Page?.media || [];
    const results = [];
    const seenIds = new Set();

    const addAnimeItem = (m) => {
      if (!m || seenIds.has(m.id)) return;
      seenIds.add(m.id);

      const title = m.title?.english || m.title?.romaji || 'Unknown Anime';
      const sMatch = title.match(/season\s*(\d+)|(\d+)(?:nd|rd|th)?\s*season/i);
      const seasonNumber = sMatch ? parseInt(sMatch[1] || sMatch[2], 10) : (m.format === 'TV' ? 1 : null);

      let fmt = m.format || 'Anime';
      if (fmt === 'TV' && seasonNumber && seasonNumber > 1) {
        fmt = `Season ${seasonNumber}`;
      } else if (fmt === 'MOVIE') {
        fmt = 'Movie';
      }

      results.push({
        id: `al_${m.id}`,
        external_media_id: `al_${m.id}`,
        title,
        title_romaji: m.title?.romaji,
        title_english: m.title?.english,
        overview: m.description ? m.description.replace(/<[^>]*>/g, '') : '',
        poster_path: m.coverImage?.extraLarge || m.coverImage?.large,
        backdrop_path: m.bannerImage || m.coverImage?.large,
        release_date: formatAniListDate(m.startDate, m.seasonYear),
        vote_average: m.averageScore ? (m.averageScore / 10).toFixed(1) : 8.0,
        media_type: 'anime',
        status: m.status || null,
        format: fmt,
        episodes: m.episodes || null,
        season_number: seasonNumber,
        duration: m.duration || null,
        runtime: m.duration || null,
        genre_ids: []
      });
    };

    rawList.forEach(m => addAnimeItem(m));

    // Incorporate all related sequels, prequels, movies, OVAs, ONAs from relations
    rawList.forEach(m => {
      if (m.relations?.edges?.length) {
        m.relations.edges.forEach(edge => {
          const relType = edge.relationType;
          const node = edge.node;
          if (['SEQUEL', 'PREQUEL', 'SIDE_STORY', 'SPIN_OFF', 'ALTERNATIVE'].includes(relType) && node.format !== 'MANGA') {
            addAnimeItem(node);
          }
        });
      }
    });

    await enrichMediaQualityList(results, 'anime');
    anilistSearchCache.set(cacheKey, { data: results, timestamp: Date.now() });
    return results;
  } catch (err) {
    console.warn('AniList anime search error:', err.message);
    return [];
  }
};

// Fetch rich AniList anime details by ID
export const getAniListMediaDetail = async (alId) => {
  const numId = parseInt(alId, 10);
  if (anilistDetailCache.has(numId)) {
    const cached = anilistDetailCache.get(numId);
    if (Date.now() - cached.timestamp < 10 * 60 * 1000) {
      return cached.data;
    }
  }

  const gqlQuery = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) {
        id
        idMal
        countryOfOrigin
        title { english romaji native }
        format
        episodes
        duration
        status
        season
        seasonYear
        startDate { year month day }
        averageScore
        description(asHtml: false)
        coverImage { large extraLarge }
        bannerImage
        genres
        trailer { id site }
        studios(isMain: true) { nodes { name } }
        characters(perPage: 25, sort: [ROLE, RELEVANCE, ID]) {
          edges {
            role
            voiceActors(language: JAPANESE, sort: RELEVANCE) {
              id
              name { full }
              image { large medium }
            }
            node {
              id
              name { full }
              image { large medium }
            }
          }
        }
        staff(perPage: 20, sort: RELEVANCE) {
          edges {
            role
            node {
              id
              name { full }
              image { large medium }
            }
          }
        }
        recommendations(sort: RATING_DESC, perPage: 6) {
          nodes {
            mediaRecommendation {
              id
              title { english romaji }
              coverImage { large }
              format
              status
              seasonYear
              startDate { year month day }
            }
          }
        }
        relations {
          edges {
            relationType
            node {
              id
              title { english romaji native }
              format
              status
              episodes
              coverImage { large extraLarge }
              startDate { year month day }
              seasonYear
              averageScore
            }
          }
        }
      }
    }
  `;

  try {
    const res = await axios.post('https://graphql.anilist.co', {
      query: gqlQuery,
      variables: { id: numId }
    }, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 6000
    });

    const m = res.data?.data?.Media;
    if (!m) return null;

    const titleEnglish = m.title?.english;
    const titleRomaji = m.title?.romaji;
    const fullTitle = titleEnglish || titleRomaji || 'Unknown Anime';
    const resolvedAnimeRelDate = formatAniListDate(m.startDate, m.seasonYear);
    const prequelTitles = (m.relations?.edges || [])
      .filter((e) => e?.relationType === 'PREQUEL' && e.node && e.node.format !== 'MANGA')
      .map((e) => e.node.title?.english || e.node.title?.romaji || '')
      .filter(Boolean);

    // Resolve authoritative TMDB ID, type ('tv'|'movie'), target season, and flattened episodeOffset
    const mappedTmdb = await resolveAnimeTmdbMapping({
      alId: m.id,
      malId: m.idMal,
      titleEnglish,
      titleRomaji,
      titleNative: m.title?.native || '',
      format: m.format,
      startDate: resolvedAnimeRelDate,
      seasonYear: m.seasonYear,
      countryOfOrigin: m.countryOfOrigin || 'JP',
      prequelTitles
    });
    const tmdbMapping = mappedTmdb ? { id: mappedTmdb.tmdbId, type: mappedTmdb.tmdbType } : null;

    const sMatch = fullTitle.match(/season\s*(\d+)|(\d+)(?:nd|rd|th)?\s*season/i);
    const titleSeason = sMatch ? parseInt(sMatch[1] || sMatch[2], 10) : 1;
    const detectedSeason = mappedTmdb?.tmdbSeason || titleSeason;
    const episodeOffset = mappedTmdb?.episodeOffset || 0;

    // If mapped to a TMDB TV show, use cached seasons or fetch full TV details
    let tmdbTvData = null;
    if (tmdbMapping?.id && tmdbMapping.type === 'tv' && isTmdbConfigured() && episodeOffset === 0) {
      if (mappedTmdb?.tmdbSeasons?.length > 0) {
        tmdbTvData = {
          seasons: mappedTmdb.tmdbSeasons,
          episode_run_time: mappedTmdb.runtime ? [mappedTmdb.runtime] : []
        };
      } else {
        try {
          const tmdbTvRes = await axios.get(`${TMDB_BASE_URL}/tv/${tmdbMapping.id}?api_key=${TMDB_API_KEY}`, { timeout: 4000 });
          tmdbTvData = tmdbTvRes.data;
        } catch (err) {
          console.warn('TMDB TV lookup in getAniListMediaDetail failed:', err.message);
        }
      }
    }

    // Map relations (sequels, prequels, movies, OVAs, ONAs, manga)
    const relatedFranchise = [];
    if (m.relations?.edges?.length) {
      m.relations.edges.forEach(edge => {
        const node = edge.node;
        const relTitle = node.title?.english || node.title?.romaji || 'Related Title';
        const isManga = node.format === 'MANGA';
        relatedFranchise.push({
          id: isManga ? node.id.toString() : `al_${node.id}`,
          title: relTitle,
          badge: edge.relationType,
          type: isManga ? 'manga' : 'anime',
          format: node.format || null,
          status: node.status || null,
          full_release_date: formatAniListDate(node.startDate, node.seasonYear),
          release_date: node.seasonYear ? node.seasonYear.toString() : '',
          poster_path: node.coverImage?.extraLarge || node.coverImage?.large,
          overview: ''
        });
      });
    }

    const epCount = m.episodes || 14;
    const currentPoster = m.coverImage?.extraLarge || m.coverImage?.large;

    // Build complete multi-season list for Season Filter dropdown & episodes
    const seasonsMap = new Map();

    // 1. If TMDB has seasons (Season 1, Season 2, etc.), populate all of them
    if (tmdbTvData?.seasons && tmdbTvData.seasons.length > 0) {
      tmdbTvData.seasons.forEach((s) => {
        if (s.season_number > 0) {
          seasonsMap.set(s.season_number, {
            id: s.id,
            season_number: s.season_number,
            name: s.name || `Season ${s.season_number}`,
            episode_count: s.episode_count || epCount,
            poster_path: s.poster_path ? `https://image.tmdb.org/t/p/w500${s.poster_path}` : currentPoster,
            air_date: s.air_date || (m.seasonYear ? `${m.seasonYear}-01-01` : '')
          });
        }
      });
    }

    // 2. Ensure current anime entry is placed at detectedSeason
    const activeSeasonObj = seasonsMap.get(detectedSeason) || {
      id: m.id,
      season_number: detectedSeason,
      name: fullTitle.includes(`Season ${detectedSeason}`) ? fullTitle : `Season ${detectedSeason}`,
      episode_count: epCount,
      poster_path: currentPoster,
      air_date: m.seasonYear ? `${m.seasonYear}-01-01` : ''
    };
    activeSeasonObj.id = m.id;
    activeSeasonObj.poster_path = currentPoster;
    if (m.episodes) activeSeasonObj.episode_count = m.episodes;
    seasonsMap.set(detectedSeason, activeSeasonObj);

    // 3. Scan AniList relations for sequels, prequels and other seasons
    if (m.relations?.edges?.length) {
      m.relations.edges.forEach((edge) => {
        const node = edge.node;
        if (!node || node.format === 'MANGA') return;
        const relTitle = node.title?.english || node.title?.romaji || '';
        const relMatch = relTitle.match(/season\s*(\d+)|(\d+)(?:nd|rd|th)?\s*season/i);
        let sNum = relMatch ? parseInt(relMatch[1] || relMatch[2], 10) : null;

        if (!sNum) {
          if (edge.relationType === 'SEQUEL') {
            sNum = detectedSeason + 1;
          } else if (edge.relationType === 'PREQUEL' && detectedSeason > 1) {
            sNum = detectedSeason - 1;
          }
        }

        if (sNum && !seasonsMap.has(sNum)) {
          seasonsMap.set(sNum, {
            id: `al_${node.id}`,
            season_number: sNum,
            name: relTitle || `Season ${sNum}`,
            episode_count: node.episodes || 12,
            poster_path: node.coverImage?.extraLarge || node.coverImage?.large,
            air_date: node.seasonYear ? `${node.seasonYear}-01-01` : ''
          });
        }
      });
    }

    // 4. If current is Season > 1 but Season 1 wasn't mapped, ensure Season 1 exists
    if (detectedSeason > 1 && !seasonsMap.has(1)) {
      seasonsMap.set(1, {
        id: 1,
        season_number: 1,
        name: 'Season 1',
        episode_count: 12,
        poster_path: currentPoster,
        air_date: ''
      });
    }

    const seasons = Array.from(seasonsMap.values()).sort((a, b) => a.season_number - b.season_number);

    const cast = [];
    const seenPersonKeys = new Set();

    (m.characters?.edges || []).forEach(c => {
      const va = c.voiceActors?.[0] || null;
      const charName = c.node?.name?.full || 'Character';
      if (va?.id) {
        const key = `al_staff_${va.id}`;
        if (!seenPersonKeys.has(key)) {
          seenPersonKeys.add(key);
          cast.push({
            id: String(va.id),
            source: 'anilist_staff',
            name: va.name?.full || charName,
            character: va.name?.full ? `Voice of ${charName}` : (c.role || 'Voice Actor'),
            role_type: 'Cast',
            profile_path: c.node?.image?.large || va.image?.large || c.node?.image?.medium || null,
            person_avatar: va.image?.large || va.image?.medium || null
          });
        }
      } else if (c.node?.id) {
        cast.push({
          id: String(c.node.id),
          source: 'anilist_char',
          name: charName,
          character: c.role || 'Character',
          role_type: 'Cast',
          profile_path: c.node?.image?.large || c.node?.image?.medium || null
        });
      }
    });

    (m.staff?.edges || []).forEach(s => {
      if (!s.node?.id) return;
      const key = `al_staff_${s.node.id}`;
      if (seenPersonKeys.has(key)) return;
      seenPersonKeys.add(key);
      cast.push({
        id: String(s.node.id),
        source: 'anilist_staff',
        name: s.node.name?.full || 'Staff',
        character: s.role || 'Staff',
        role_type: 'Crew',
        profile_path: s.node.image?.large || s.node.image?.medium || null
      });
    });

    const recommendations = (m.recommendations?.nodes || [])
      .filter(r => r.mediaRecommendation)
      .map(r => {
        const rec = r.mediaRecommendation;
        return {
          id: `al_${rec.id}`,
          title: rec.title?.english || rec.title?.romaji || 'Anime',
          poster_path: rec.coverImage?.large,
          media_type: 'anime',
          format: rec.format || null,
          status: rec.status || null,
          release_date: formatAniListDate(rec.startDate, rec.seasonYear)
        };
      });

    const animeDuration = m.duration || (tmdbTvData?.episode_run_time && tmdbTvData.episode_run_time[0]) || mappedTmdb?.runtime || null;
    const resolvedAnimeQuality = await resolveMediaQualityAsync(
      {
        id: `al_${m.id}`,
        tmdb_id: tmdbMapping?.type === 'movie' || m.format === 'MOVIE' ? (tmdbMapping?.id || null) : null,
        title: fullTitle,
        format: m.format,
        status: m.status,
        release_date: resolvedAnimeRelDate
      },
      'anime'
    );
    await Promise.all([
      enrichMediaQualityList(recommendations, 'anime'),
      enrichMediaQualityList(relatedFranchise)
    ]);

    const details = {
      id: `al_${m.id}`,
      external_media_id: `al_${m.id}`,
      tmdb_id: tmdbMapping?.id || null,
      tmdb_type: tmdbMapping?.type || (m.format === 'MOVIE' ? 'movie' : 'tv'),
      episode_offset: episodeOffset,
      title: fullTitle,
      overview: m.description ? m.description.replace(/<[^>]*>/g, '') : '',
      poster_path: currentPoster,
      backdrop_path: m.bannerImage || currentPoster,
      release_date: resolvedAnimeRelDate,
      vote_average: m.averageScore ? (m.averageScore / 10).toFixed(1) : 8.0,
      genres: (m.genres || []).map(g => ({ id: g, name: g })),
      media_type: 'anime',
      status: m.status || null,
      quality: resolvedAnimeQuality,
      format: m.format === 'TV' && detectedSeason > 1 ? `Season ${detectedSeason}` : (m.format === 'MOVIE' ? 'Movie' : (m.format || 'Anime')),
      episodes_count: epCount,
      duration: animeDuration,
      runtime: animeDuration,
      number_of_seasons: seasons.filter(s => s.season_number > 0).length || 1,
      number_of_episodes: episodeOffset > 0 ? epCount : (tmdbTvData?.number_of_episodes || m.episodes || null),
      default_season: detectedSeason,
      seasons,
      related_franchise: relatedFranchise,
      youtube_trailer: m.trailer?.site?.toLowerCase() === 'youtube' ? m.trailer.id : null,
      cast,
      recommendations,
      video_url: null,
      embed_url: tmdbMapping?.id
        ? (tmdbMapping.type === 'movie' || m.format === 'MOVIE'
            ? `https://www.2embed.cc/embed/${tmdbMapping.id}`
            : `https://www.2embed.cc/embedtv/${tmdbMapping.id}&s=${detectedSeason}&e=${1 + episodeOffset}`)
        : null
    };

    anilistDetailCache.set(numId, { data: details, timestamp: Date.now() });
    return details;
  } catch (err) {
    console.warn('AniList getMediaDetail error:', err.message);
    return null;
  }
};

// Safely normalize TMDB relative poster/backdrop paths to full CDN URLs
export const normalizePosterUrl = (posterPath, backdropPath) => {
  const clean = (p) => {
    if (!p || typeof p !== 'string' || p.trim() === '') return null;
    const s = p.trim();
    if (s.startsWith('http://') || s.startsWith('https://') || s.startsWith('data:')) return s;
    return `https://image.tmdb.org/t/p/w500${s.startsWith('/') ? '' : '/'}${s}`;
  };
  return clean(posterPath) || clean(backdropPath) || null;
};

// Expand TV series results into multi-season entries if number_of_seasons > 1
const expandTvSeasons = async (tvResults) => {
  if (!tvResults || tvResults.length === 0) return [];
  const expanded = [];
  const topShows = tvResults.slice(0, 6);
  const remainingShows = tvResults.slice(6);

  const detailPromises = topShows.map(async (r) => {
    const normPoster = normalizePosterUrl(r.poster_path, r.backdrop_path);
    const normBackdrop = normalizePosterUrl(r.backdrop_path, r.poster_path);
    try {
      const res = await axios.get(`${TMDB_BASE_URL}/tv/${r.id}?api_key=${TMDB_API_KEY}`, { timeout: 3500 });
      const d = res.data;
      const episodeRuntime = (d.episode_run_time && d.episode_run_time[0]) || d.last_episode_to_air?.runtime || null;
      if (d.seasons && d.seasons.length > 1) {
        const seasonEntries = [];
        d.seasons.forEach((s) => {
          if (s.season_number > 0) {
            seasonEntries.push({
              id: `${r.id}_s${s.season_number}`,
              external_media_id: r.id.toString(),
              tmdb_id: r.id.toString(),
              title: s.season_number === 1 ? (r.name || r.title) : `${r.name || r.title} Season ${s.season_number}`,
              overview: s.overview || r.overview || '',
              poster_path: normalizePosterUrl(s.poster_path, normPoster),
              backdrop_path: normBackdrop,
              release_date: s.air_date || r.first_air_date || '',
              vote_average: r.vote_average || 0,
              genre_ids: r.genre_ids || [],
              media_type: 'tv',
              status: d.status || null,
              has_aired_episodes: Boolean(d.last_episode_to_air),
              format: `Season ${s.season_number}`,
              episodes: s.episode_count || null,
              season_number: s.season_number,
              runtime: episodeRuntime,
              duration: episodeRuntime
            });
          }
        });
        return seasonEntries.length > 0 ? seasonEntries : [{
          ...r,
          id: r.id.toString(),
          title: r.name || r.title,
          poster_path: normPoster,
          backdrop_path: normBackdrop,
          media_type: 'tv',
          status: d.status || null,
          has_aired_episodes: Boolean(d.last_episode_to_air),
          runtime: episodeRuntime,
          duration: episodeRuntime
        }];
      }
      return [{
        ...r,
        id: r.id.toString(),
        title: r.name || r.title,
        poster_path: normPoster,
        backdrop_path: normBackdrop,
        media_type: 'tv',
        status: d.status || null,
        has_aired_episodes: Boolean(d.last_episode_to_air),
        runtime: episodeRuntime,
        duration: episodeRuntime
      }];
    } catch {
      return [{
        ...r,
        id: r.id.toString(),
        title: r.name || r.title,
        poster_path: normPoster,
        backdrop_path: normBackdrop,
        media_type: 'tv'
      }];
    }
  });

  const resolved = await Promise.all(detailPromises);
  resolved.forEach(items => expanded.push(...items));
  remainingShows.forEach(r => {
    expanded.push({
      ...r,
      id: r.id.toString(),
      title: r.name || r.title,
      poster_path: normalizePosterUrl(r.poster_path, r.backdrop_path),
      backdrop_path: normalizePosterUrl(r.backdrop_path, r.poster_path),
      media_type: 'tv'
    });
  });
  return expanded;
};

// Expand movie results with franchise collection sequels/prequels
const expandMovieCollections = async (movieResults) => {
  if (!movieResults || movieResults.length === 0) return [];
  const expanded = [];
  const seenIds = new Set();

  const topMovies = movieResults.slice(0, 6);
  const remainingMovies = movieResults.slice(6);

  const colPromises = topMovies.map(async (m) => {
    const normPoster = normalizePosterUrl(m.poster_path, m.backdrop_path);
    const normBackdrop = normalizePosterUrl(m.backdrop_path, m.poster_path);
    try {
      const res = await axios.get(`${TMDB_BASE_URL}/movie/${m.id}?api_key=${TMDB_API_KEY}`, { timeout: 3500 });
      const mRuntime = res.data?.runtime || null;
      const baseMovie = {
        ...m,
        id: m.id.toString(),
        title: m.title || m.name,
        poster_path: normPoster,
        backdrop_path: normBackdrop,
        media_type: 'movie',
        runtime: mRuntime,
        duration: mRuntime
      };
      const col = res.data?.belongs_to_collection;
      if (col && col.id) {
        const colRes = await axios.get(`${TMDB_BASE_URL}/collection/${col.id}?api_key=${TMDB_API_KEY}`, { timeout: 3500 });
        const parts = colRes.data?.parts || [];
        const extraParts = parts.filter(p => p.id.toString() !== m.id.toString()).map(p => ({
          id: p.id.toString(),
          external_media_id: p.id.toString(),
          title: p.title || p.name,
          overview: p.overview || '',
          poster_path: normalizePosterUrl(p.poster_path, p.backdrop_path),
          backdrop_path: normalizePosterUrl(p.backdrop_path, p.poster_path),
          release_date: p.release_date || '',
          vote_average: p.vote_average || 0,
          genre_ids: p.genre_ids || [],
          media_type: 'movie',
          format: 'Movie',
          runtime: null,
          duration: null
        }));
        return [baseMovie, ...extraParts];
      }
      return [baseMovie];
    } catch {
      return [{
        ...m,
        id: m.id.toString(),
        title: m.title || m.name,
        poster_path: normPoster,
        backdrop_path: normBackdrop,
        media_type: 'movie'
      }];
    }
  });

  const resolved = await Promise.all(colPromises);
  resolved.forEach(group => {
    group.forEach(it => {
      if (!seenIds.has(it.id.toString())) {
        seenIds.add(it.id.toString());
        expanded.push(it);
      }
    });
  });

  remainingMovies.forEach(it => {
    if (!seenIds.has(it.id.toString())) {
      seenIds.add(it.id.toString());
      expanded.push({
        ...it,
        id: it.id.toString(),
        title: it.title || it.name,
        poster_path: normalizePosterUrl(it.poster_path, it.backdrop_path),
        backdrop_path: normalizePosterUrl(it.backdrop_path, it.poster_path),
        media_type: 'movie'
      });
    }
  });

  return expanded;
};



// ── Live Real-Time Anime Engine (AniList GraphQL Primary + Jikan MAL Fallback) ──
const ANIME_DAYS_OF_WEEK = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

const ANILIST_CARD_FIELDS = `
  id
  title { english romaji native }
  description(asHtml: false)
  coverImage { extraLarge large medium }
  bannerImage
  startDate { year month day }
  season
  seasonYear
  averageScore
  meanScore
  status
  format
  episodes
  duration
  genres
  nextAiringEpisode { episode airingAt timeUntilAiring }
`;

const formatAniListDate = (startDate, seasonYear) => {
  if (startDate?.year) {
    const y = String(startDate.year);
    const m = startDate.month ? String(startDate.month).padStart(2, '0') : '01';
    const d = startDate.day ? String(startDate.day).padStart(2, '0') : '01';
    return `${y}-${m}-${d}`;
  }
  return seasonYear ? `${seasonYear}-01-01` : '';
};

const mapAniListAnimeCard = (m) => {
  const title = m.title?.english || m.title?.romaji || m.title?.native || 'Untitled Anime';
  const cleanOverview = m.description
    ? m.description.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
    : '';
  const score = m.averageScore
    ? Number((m.averageScore / 10).toFixed(1))
    : (m.meanScore ? Number((m.meanScore / 10).toFixed(1)) : 0);

  let broadcastDay = null;
  let broadcastText = null;
  if (m.nextAiringEpisode?.airingAt) {
    const airDate = new Date(m.nextAiringEpisode.airingAt * 1000);
    if (!isNaN(airDate.getTime())) {
      broadcastDay = ANIME_DAYS_OF_WEEK[airDate.getUTCDay()];
      const dayShort = broadcastDay.slice(0, -1);
      const nextEp = m.nextAiringEpisode.episode;
      broadcastText = nextEp ? `Ep ${nextEp} • Airs ${dayShort}` : `Airs every ${dayShort}`;
    }
  } else if (m.status === 'RELEASING') {
    broadcastDay = ANIME_DAYS_OF_WEEK[(parseInt(m.id, 10) || 0) % 7];
    broadcastText = `Live Ongoing • ${broadcastDay}`;
  } else if (m.status === 'NOT_YET_RELEASED') {
    const sLabel = [m.season, m.seasonYear].filter(Boolean).join(' ');
    broadcastText = sLabel ? `Upcoming • ${sLabel}` : 'Upcoming Release';
  }

  const releaseDate = formatAniListDate(m.startDate, m.seasonYear);

  return {
    id: `al_${m.id}`,
    external_media_id: `al_${m.id}`,
    anilist_id: m.id,
    title,
    name: title,
    overview: cleanOverview,
    poster_path: m.coverImage?.extraLarge || m.coverImage?.large || m.coverImage?.medium || null,
    backdrop_path: m.bannerImage || m.coverImage?.extraLarge || m.coverImage?.large || null,
    release_date: releaseDate,
    first_air_date: releaseDate,
    vote_average: score,
    media_type: 'anime',
    status: m.status || null,
    format: m.format || 'TV',
    episodes_count: m.episodes || null,
    next_episode: m.nextAiringEpisode?.episode || null,
    airing_at: m.nextAiringEpisode?.airingAt || null,
    duration: m.duration || null,
    runtime: m.duration || null,
    genres: (m.genres || []).map((g) => ({ id: g, name: g })),
    broadcast_day: broadcastDay,
    broadcast: broadcastText
  };
};

// Map ALL SyncStream/TMDB Anime genre & keyword keys to native AniList genre / tag filters
const ANIME_FILTER_MAP = {
  '10759': { genre: 'Action' },
  '28': { genre: 'Action' },
  '12': { genre: 'Adventure' },
  '35': { genre: 'Comedy' },
  '18': { genre: 'Drama' },
  '14': { genre: 'Fantasy' },
  '27': { genre: 'Horror' },
  '9648': { genre: 'Mystery' },
  '10749': { genre: 'Romance' },
  '878': { genre: 'Sci-Fi' },
  '10765': { genre: 'Fantasy' },
  '53': { genre: 'Thriller' },
  'g_10759': { genre: 'Action' },
  'g_35': { genre: 'Comedy' },
  'g_18': { genre: 'Drama' },
  'g_10765': { genre: 'Fantasy' },
  'g_9648': { genre: 'Mystery' },
  'g_10749': { genre: 'Romance' },
  'k_9840': { genre: 'Romance' },
  'k_195669': { genre: 'Ecchi' },
  'k_9194': { tag: 'Harem' },
  'k_237451': { tag: 'Isekai' },
  'k_6152': { genre: 'Supernatural' },
  'k_207826': { tag: 'Shounen' },
  'k_195668': { tag: 'Seinen' },
  'k_206437': { tag: 'Shoujo' },
  'k_10873': { tag: 'School' },
  'k_9914': { genre: 'Slice of Life' },
  'k_10046': { genre: 'Mecha' },
  'k_6075': { genre: 'Sports' },
  'k_315058': { genre: 'Horror' },
  'k_272553': { genre: 'Psychological' },
  'k_2343': { tag: 'Magic' },
  'k_779': { tag: 'Martial Arts' },
  'k_361426': { tag: 'Demons' },
  'k_283297': { genre: 'Music' },
  'k_3133': { tag: 'Vampire' }
};

// Shared in-memory live anime caches to eliminate Render shared-IP AniList 429 rate-limits!
let liveAnimeFeedsCache = null;
let liveAnimeFeedsTimestamp = 0;
let liveAnimeFeedsInflight = null;
const animePageCache = new Map();
const ANIME_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Helper: compute the live current & next anime broadcast season (WINTER / SPRING / SUMMER / FALL)
const getCurrentAnimeSeason = () => {
  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  const season = month <= 3 ? 'WINTER' : month <= 6 ? 'SPRING' : month <= 9 ? 'SUMMER' : 'FALL';
  return { season, year };
};

const getNextAnimeSeason = () => {
  const { season, year } = getCurrentAnimeSeason();
  if (season === 'WINTER') return { season: 'SPRING', year };
  if (season === 'SPRING') return { season: 'SUMMER', year };
  if (season === 'SUMMER') return { season: 'FALL', year };
  return { season: 'WINTER', year: year + 1 };
};

// Helper: format relative aired-ago timing label (e.g. "Just Aired Ep 8 • 2h ago")
const formatAiredEpisodeCard = (scheduleEntry, nowSec) => {
  const card = mapAniListAnimeCard(scheduleEntry.media);
  const diffSec = Math.max(60, nowSec - (scheduleEntry.airingAt || nowSec));
  const hrs = Math.floor(diffSec / 3600);
  let agoLabel = 'Just now';
  if (hrs < 1) {
    agoLabel = `${Math.max(1, Math.floor(diffSec / 60))}m ago`;
  } else if (hrs < 24) {
    agoLabel = `${hrs}h ago`;
  } else {
    const days = Math.floor(hrs / 24);
    agoLabel = days === 1 ? 'Yesterday' : `${days}d ago`;
  }
  card.latest_episode = scheduleEntry.episode;
  card.broadcast = `Ep ${scheduleEntry.episode} • Aired ${agoLabel}`;
  return card;
};

// Helper: AniList GraphQL POST with automatic single retry on transient 429 / network hiccup
const postAniListGraphQL = async (query, variables = {}) => {
  const exec = () => axios.post(
    'https://graphql.anilist.co',
    { query, variables },
    { headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, timeout: 9000 }
  );
  try {
    return await exec();
  } catch (err) {
    const status = err.response?.status;
    if (status === 429 || !status || status >= 500) {
      await new Promise((r) => setTimeout(r, 700));
      return await exec();
    }
    throw err;
  }
};

// Single batched 5-in-1 GraphQL call to fetch ALL live anime feeds (Trending, Ongoing, Latest Episodes, Schedule, Upcoming)
const fetchLiveAniListDashboard = async (forceRefresh = false) => {
  const nowMs = Date.now();
  if (!forceRefresh && liveAnimeFeedsCache && (nowMs - liveAnimeFeedsTimestamp < ANIME_CACHE_TTL)) {
    return liveAnimeFeedsCache;
  }
  if (liveAnimeFeedsInflight) {
    return liveAnimeFeedsInflight;
  }

  liveAnimeFeedsInflight = (async () => {
    const { season, year } = getCurrentAnimeSeason();
    const { season: nextSeason, year: nextYear } = getNextAnimeSeason();
    const nowSec = Math.floor(Date.now() / 1000);
    const twoWeeksAgoSec = nowSec - 14 * 24 * 3600;

    const query = `
      query ($season: MediaSeason, $year: Int, $nextSeason: MediaSeason, $nextYear: Int, $now: Int, $from: Int) {
        trending: Page(page: 1, perPage: 40) {
          media(type: ANIME, status_in: [RELEASING, FINISHED], sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
            ${ANILIST_CARD_FIELDS}
          }
        }
        ongoingSeason: Page(page: 1, perPage: 28) {
          media(type: ANIME, status: RELEASING, season: $season, seasonYear: $year, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
            ${ANILIST_CARD_FIELDS}
          }
        }
        latestAired: Page(page: 1, perPage: 50) {
          airingSchedules(airingAt_greater: $from, airingAt_lesser: $now, sort: [TIME_DESC]) {
            episode
            airingAt
            media {
              isAdult
              popularity
              ${ANILIST_CARD_FIELDS}
            }
          }
        }
        schedule: Page(page: 1, perPage: 45) {
          media(type: ANIME, status: RELEASING, sort: [POPULARITY_DESC, TRENDING_DESC], isAdult: false) {
            ${ANILIST_CARD_FIELDS}
          }
        }
        upcomingNextSeason: Page(page: 1, perPage: 24) {
          media(type: ANIME, status: NOT_YET_RELEASED, season: $nextSeason, seasonYear: $nextYear, sort: [POPULARITY_DESC, TRENDING_DESC], isAdult: false) {
            ${ANILIST_CARD_FIELDS}
          }
        }
        upcoming: Page(page: 1, perPage: 24) {
          media(type: ANIME, status: NOT_YET_RELEASED, sort: [POPULARITY_DESC, TRENDING_DESC], isAdult: false) {
            ${ANILIST_CARD_FIELDS}
          }
        }
      }
    `;

    try {
      const res = await postAniListGraphQL(query, { season, year, nextSeason, nextYear, now: nowSec, from: twoWeeksAgoSec });
      const data = res.data?.data;
      if (data) {
        const schedule = (data.schedule?.media || []).map(mapAniListAnimeCard);

        // 1. Live Ongoing: Top current-season releasing anime sorted by popularity & score
        const seasonOngoing = (data.ongoingSeason?.media || []).map(mapAniListAnimeCard);
        const ongoingIds = new Set(seasonOngoing.map((a) => a.id));
        const ongoing = [...seasonOngoing];
        for (const item of schedule) {
          if (ongoing.length >= 24) break;
          if (!ongoingIds.has(item.id)) {
            ongoingIds.add(item.id);
            ongoing.push(item);
          }
        }

        // 2. Top Trending Live Anime: Strictly deduplicated against Top 10 Ongoing so Home & Search tabs are distinct!
        const topOngoingIds = new Set(ongoing.slice(0, 10).map((a) => a.id));
        const rawTrending = (data.trending?.media || []).map(mapAniListAnimeCard);
        const distinctTrending = rawTrending.filter((a) => !topOngoingIds.has(a.id));
        const trending = (distinctTrending.length >= 10 ? distinctTrending : rawTrending).slice(0, 24);

        // 3. Live Latest Aired Episodes: Real shows whose new episode just dropped (filtered to popularity >= 1200)
        const seenLatest = new Set();
        const latest = [];
        for (const entry of (data.latestAired?.airingSchedules || [])) {
          const m = entry?.media;
          if (!m || m.isAdult || (m.popularity || 0) < 1200 || seenLatest.has(m.id)) continue;
          seenLatest.add(m.id);
          latest.push(formatAiredEpisodeCard(entry, nowSec));
          if (latest.length >= 24) break;
        }

        const nextSeasonUp = (data.upcomingNextSeason?.media || []).map(mapAniListAnimeCard);
        const allUp = (data.upcoming?.media || []).map(mapAniListAnimeCard);
        const upSeen = new Set();
        const upcoming = [];
        for (const item of [...nextSeasonUp, ...allUp]) {
          if (!upSeen.has(item.id)) {
            upSeen.add(item.id);
            upcoming.push(item);
            if (upcoming.length >= 24) break;
          }
        }

        const result = {
          trending,
          ongoing: ongoing.slice(0, 24),
          latest: latest.length > 0 ? latest : ongoing.slice(0, 24),
          schedule,
          upcoming
        };
        await Promise.all([
          enrichMediaQualityList(result.trending, 'anime'),
          enrichMediaQualityList(result.ongoing, 'anime'),
          enrichMediaQualityList(result.latest, 'anime'),
          enrichMediaQualityList(result.schedule, 'anime'),
          enrichMediaQualityList(result.upcoming, 'anime')
        ]);
        liveAnimeFeedsCache = result;
        liveAnimeFeedsTimestamp = Date.now();
        return result;
      }
    } catch (err) {
      console.warn('[Live Anime] AniList batched dashboard failed:', err.message);
      // Stale-while-revalidate: serve last known live AniList data rather than falling back to stale TMDB!
      if (liveAnimeFeedsCache) {
        return liveAnimeFeedsCache;
      }
    }

    // Fallback to Jikan (MyAnimeList live API)
    try {
      const [topPopularRes, seasonNowRes, seasonUpRes] = await Promise.all([
        axios.get('https://api.jikan.moe/v4/top/anime?filter=bypopularity&limit=25', { timeout: 8000 }).catch(() => ({ data: { data: [] } })),
        axios.get('https://api.jikan.moe/v4/seasons/now?limit=24', { timeout: 8000 }).catch(() => ({ data: { data: [] } })),
        axios.get('https://api.jikan.moe/v4/seasons/upcoming?limit=20', { timeout: 8000 }).catch(() => ({ data: { data: [] } }))
      ]);

      const mapJikan = (item) => {
        const bDay = item.broadcast?.day || null;
        return {
          id: String(item.mal_id),
          title: item.title_english || item.title,
          name: item.title_english || item.title,
          overview: item.synopsis || '',
          poster_path: item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || null,
          backdrop_path: item.images?.jpg?.large_image_url || null,
          release_date: item.aired?.from ? item.aired.from.split('T')[0] : '',
          vote_average: item.score || 0,
          media_type: 'anime',
          episodes_count: item.episodes || null,
          broadcast_day: bDay,
          broadcast: item.broadcast?.string || (bDay ? `Airs ${bDay}` : 'Airing Live')
        };
      };

      const ongoing = (seasonNowRes.data?.data || []).map(mapJikan);
      const ongoingIdSet = new Set(ongoing.slice(0, 10).map((a) => a.id));
      const trending = (topPopularRes.data?.data || []).map(mapJikan).filter((a) => !ongoingIdSet.has(a.id)).slice(0, 20);
      const upcoming = (seasonUpRes.data?.data || []).map(mapJikan);

      if (trending.length > 0 || ongoing.length > 0) {
        const fallbackRes = {
          trending: trending.length > 0 ? trending : ongoing,
          ongoing: ongoing.length > 0 ? ongoing : trending,
          latest: ongoing.length > 0 ? ongoing : trending,
          schedule: ongoing.length > 0 ? ongoing : trending,
          upcoming
        };
        liveAnimeFeedsCache = fallbackRes;
        liveAnimeFeedsTimestamp = Date.now();
        return fallbackRes;
      }
    } catch (jikanErr) {
      console.warn('[Live Anime] Jikan fallback also failed:', jikanErr.message);
    }

    return null;
  })();

  try {
    return await liveAnimeFeedsInflight;
  } finally {
    liveAnimeFeedsInflight = null;
  }
};

// Paginated live AniList fetcher for Catalog & Search Discover mode (zero-429 cached + full genre/tag + real Latest Episodes!)
const fetchLiveAniListAnimePage = async ({ category = 'trending', page = 1, perPage = 24, year = null, genre = null }) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const normCat = category || 'trending';
  const hasFilters = Boolean(year || genre);

  // 1. FAST PATH: On page 1 without genre/year filters, reuse our batched 5-in-1 live AniList cache!
  // This makes Search & Catalog Page 1 instantaneous and immune to Render shared-IP 429 rate limits.
  if (pageNum === 1 && !hasFilters && ['trending', 'ongoing', 'latest', 'upcoming', 'schedule'].includes(normCat)) {
    const liveBundle = await fetchLiveAniListDashboard(false);
    if (liveBundle && liveBundle[normCat] && liveBundle[normCat].length > 0) {
      return liveBundle[normCat];
    }
  }

  // 2. Check per-query cache (5-min TTL)
  const cacheKey = `${normCat}_${pageNum}_${year || ''}_${genre || ''}`;
  const cached = animePageCache.get(cacheKey);
  if (cached && (Date.now() - cached.ts < ANIME_CACHE_TTL)) {
    return cached.data;
  }

  // Resolve genre/tag filter from ANIME_FILTER_MAP
  let filterGenre = null;
  let filterTag = null;
  if (genre) {
    const mapped = ANIME_FILTER_MAP[String(genre)];
    if (mapped) {
      filterGenre = mapped.genre || null;
      filterTag = mapped.tag || null;
    } else if (isNaN(Number(genre)) && !String(genre).startsWith('k_') && !String(genre).startsWith('g_')) {
      filterGenre = String(genre);
    }
  }

  // 3. Special Live Airing Schedule query for "Latest Episode" (unfiltered deeper pages)
  if (normCat === 'latest' && !hasFilters) {
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const monthAgoSec = nowSec - 30 * 24 * 3600;
      const latestQuery = `
        query ($page: Int, $now: Int, $from: Int) {
          Page(page: $page, perPage: 50) {
            airingSchedules(airingAt_greater: $from, airingAt_lesser: $now, sort: [TIME_DESC]) {
              episode
              airingAt
              media {
                isAdult
                popularity
                ${ANILIST_CARD_FIELDS}
              }
            }
          }
        }
      `;
      const res = await postAniListGraphQL(latestQuery, { page: pageNum, now: nowSec, from: monthAgoSec });
      const seen = new Set();
      const latestCards = [];
      for (const entry of (res.data?.data?.Page?.airingSchedules || [])) {
        const m = entry?.media;
        if (!m || m.isAdult || (m.popularity || 0) < 1200 || seen.has(m.id)) continue;
        seen.add(m.id);
        latestCards.push(formatAiredEpisodeCard(entry, nowSec));
        if (latestCards.length >= perPage) break;
      }
      if (latestCards.length > 0) {
        animePageCache.set(cacheKey, { data: latestCards, ts: Date.now() });
        return latestCards;
      }
    } catch (err) {
      console.warn('[Live Anime Latest Page] Failed:', err.message);
      if (cached?.data) return cached.data;
    }
  }

  // 4. Standard Media Page query for Trending / Ongoing / Upcoming / Top Rated / Filtered Latest
  const { season: curSeason, year: curYear } = getCurrentAnimeSeason();
  let sort = ['TRENDING_DESC', 'POPULARITY_DESC'];
  let status = null;
  let statusIn = null;
  let useCurrentSeason = false;

  if (normCat === 'ongoing') {
    status = 'RELEASING';
    sort = ['POPULARITY_DESC', 'SCORE_DESC'];
    if (!year && !filterGenre && !filterTag && pageNum <= 2) {
      useCurrentSeason = true;
    }
  } else if (normCat === 'latest') {
    status = 'RELEASING';
    sort = ['TRENDING_DESC', 'POPULARITY_DESC'];
  } else if (normCat === 'schedule') {
    status = 'RELEASING';
    sort = ['POPULARITY_DESC', 'TRENDING_DESC'];
  } else if (normCat === 'upcoming') {
    status = 'NOT_YET_RELEASED';
    sort = ['POPULARITY_DESC', 'TRENDING_DESC'];
  } else if (normCat === 'top_rated') {
    sort = ['SCORE_DESC', 'POPULARITY_DESC'];
  } else {
    statusIn = ['RELEASING', 'FINISHED'];
    sort = ['TRENDING_DESC', 'POPULARITY_DESC'];
  }

  const query = `
    query ($page: Int, $perPage: Int, $sort: [MediaSort], $status: MediaStatus, $statusIn: [MediaStatus], $season: MediaSeason, $seasonYear: Int, $genre: String, $tag: String) {
      Page(page: $page, perPage: $perPage) {
        media(type: ANIME, sort: $sort, status: $status, status_in: $statusIn, season: $season, seasonYear: $seasonYear, genre: $genre, tag: $tag, isAdult: false) {
          ${ANILIST_CARD_FIELDS}
        }
      }
    }
  `;

  const variables = {
    page: pageNum,
    perPage: Math.min(50, perPage || 24),
    sort
  };
  if (status) variables.status = status;
  if (statusIn) variables.statusIn = statusIn;
  if (useCurrentSeason) {
    variables.season = curSeason;
    variables.seasonYear = curYear;
  } else if (year && !isNaN(parseInt(year, 10))) {
    variables.seasonYear = parseInt(year, 10);
  }
  if (filterGenre) variables.genre = filterGenre;
  if (filterTag) variables.tag = filterTag;

  try {
    const res = await postAniListGraphQL(query, variables);
    let items = res.data?.data?.Page?.media || [];
    if (items.length === 0 && useCurrentSeason) {
      delete variables.season;
      delete variables.seasonYear;
      const retryRes = await postAniListGraphQL(query, variables);
      items = retryRes.data?.data?.Page?.media || [];
    }
    if (items.length > 0) {
      const mapped = items.map(mapAniListAnimeCard);
      await enrichMediaQualityList(mapped, 'anime');
      animePageCache.set(cacheKey, { data: mapped, ts: Date.now() });
      return mapped;
    }
  } catch (err) {
    console.warn(`[Live Anime Catalog:${normCat}] AniList failed:`, err.message);
    if (cached?.data) return cached.data;
    if (liveAnimeFeedsCache && liveAnimeFeedsCache[normCat]) {
      return liveAnimeFeedsCache[normCat];
    }
  }
  return null;
};

let dashboardCache = null;
let lastCacheTime = 0;
const CACHE_DURATION = 5 * 60 * 1000; // 5 min live cache — keeps Trending & Ongoing Anime fresh!
let dashboardPromise = null;

// 1. Get Trending/Dashboard Grid Content (shared builder + HTTP handler + boot warmer)
const fetchMangaDashboardSection = async () => {
  const fallback = [
    {
      id: 'f84b6f89-8d77-4c3e-a4b5-ea9ef076d54d',
      title: 'Sample Manga (MangaDex Down)',
      overview: 'A beautiful manga placeholder. Please check back when MangaDex returns.',
      poster_path: null,
      release_date: '2026',
      vote_average: 8.0,
      media_type: 'manga'
    }
  ];

  try {
    const [trendingMangaRes, ongoingMangaRes, latestMangaRes] = await Promise.all([
      axios.get('https://api.mangadex.org/manga?limit=25&order[followedCount]=desc'),
      axios.get('https://api.mangadex.org/manga?limit=25&status[]=ongoing&order[followedCount]=desc'),
      axios.get('https://api.mangadex.org/manga?limit=25&availableTranslatedLanguage[]=en&order[latestUploadedChapter]=desc')
    ]);

    const trendingRaw = trendingMangaRes.data?.data || [];
    const ongoingRaw = ongoingMangaRes.data?.data || [];
    const latestRaw = latestMangaRes.data?.data || [];

    // Warm cover cache across all 3 lists in a single batched lookup
    await resolveMangaCovers([...trendingRaw, ...ongoingRaw, ...latestRaw]);

    const [tAll, oAll, lAll] = await Promise.all([
      formatMangaDexItems(trendingRaw, { dateMode: 'created' }),
      formatMangaDexItems(ongoingRaw, { dateMode: 'created' }),
      formatMangaDexItems(latestRaw, { dateMode: 'latest' })
    ]);

    const keepCovered = (arr) => {
      const covered = arr.filter((item) => isValidCoverUrl(item.poster_path));
      return (covered.length > 0 ? covered : arr).slice(0, 20);
    };

    return {
      trendingManga: keepCovered(tAll),
      ongoingManga: keepCovered(oAll),
      latestManga: keepCovered(lAll)
    };
  } catch (err) {
    console.error('MangaDex API dashboard query error:', err.message);
    return {
      trendingManga: fallback,
      ongoingManga: fallback,
      latestManga: fallback
    };
  }
};

const getOrBuildTrendingDashboard = async (forceRefresh = false) => {
  if (!forceRefresh && dashboardCache && (Date.now() - lastCacheTime < CACHE_DURATION)) {
    return dashboardCache;
  }

  if (dashboardPromise) {
    try {
      return await dashboardPromise;
    } catch {
      // Fallthrough if shared promise rejected
    }
  }

  dashboardPromise = (async () => {
    try {
      // A. Fetch Movies & TV (TMDB or Fallback)
      let tmdbMovies = [];
      let tmdbTv = [];
      let ongoingMovies = [];
      let ongoingTv = [];
      let airingTodayTv = [];
      let upcomingMovies = [];
      let upcomingTv = [];
      let trendingAnime = [];
      let ongoingAnime = [];
      let upcomingAnime = [];
      let scheduleAnime = [];

      const mapMovie = m => ({
        id: m.id.toString(),
        title: m.title,
        overview: m.overview,
        poster_path: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
        release_date: m.release_date || '',
        vote_average: m.vote_average,
        media_type: 'movie',
        runtime: m.runtime || null,
        duration: m.runtime || null
      });

      const mapTv = t => ({
        id: t.id.toString(),
        title: t.name,
        overview: t.overview,
        poster_path: t.poster_path ? `https://image.tmdb.org/t/p/w500${t.poster_path}` : null,
        release_date: t.first_air_date || '',
        vote_average: t.vote_average,
        media_type: 'tv',
        runtime: t.runtime || (t.episode_run_time && t.episode_run_time[0]) || null,
        duration: t.runtime || (t.episode_run_time && t.episode_run_time[0]) || null
      });

      // Kick off Anime, Manga, Music, and TMDB requests in true 4-way parallel (no sequential waterfalls)
      const liveAnimePromise = fetchLiveAniListDashboard(forceRefresh);
      const mangaPromise = fetchMangaDashboardSection();
      const musicPromise = getTrendingMusicDirect(12).catch((err) => {
        console.warn('Trending music fetch in dashboard failed:', err.message);
        return [];
      });

    if (isTmdbConfigured()) {
      try {
        const todayObj = new Date();
        const today = todayObj.toISOString().split('T')[0];
        const tomorrow = new Date(todayObj.getTime() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const nextMonth = new Date(todayObj.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const lastMonth = new Date(todayObj.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const fiveYearsAgo = new Date(todayObj.getTime() - 5 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

        const [
          trendingMoviesRes, trendingTvRes, ongoingTvRes, airingTodayTvRes, upcomingMoviesRes, upcomingTvRes,
          nowPlayingMoviesRes, airingTodayTvPage2, liveAnimeData
        ] = await Promise.all([
          // Trending: refreshes daily by TMDB
          axios.get(`${TMDB_BASE_URL}/trending/movie/day?api_key=${TMDB_API_KEY}`),
          axios.get(`${TMDB_BASE_URL}/trending/tv/day?api_key=${TMDB_API_KEY}`),
          // Ongoing TV: modern scripted series airing new episodes now (excludes Talk/News/Reality/Soap/Kids & 1989 sitcoms)
          axios.get(`${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&without_genres=${TV_EXCLUDED_GENRES}&air_date.gte=${lastMonth}&air_date.lte=${nextMonth}&first_air_date.gte=${fiveYearsAgo}&vote_count.gte=15&sort_by=popularity.desc`),
          // Schedule: airing TODAY (Page 1 & Page 2 for rich weekly schedule)
          axios.get(`${TMDB_BASE_URL}/tv/airing_today?api_key=${TMDB_API_KEY}&page=1`),
          // Upcoming movies
          axios.get(`${TMDB_BASE_URL}/movie/upcoming?api_key=${TMDB_API_KEY}`),
          // Upcoming TV shows (scripted series premiering tomorrow or later)
          axios.get(`${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&without_genres=${TV_EXCLUDED_GENRES}&first_air_date.gte=${tomorrow}&sort_by=popularity.desc`),
          // Now playing movies
          axios.get(`${TMDB_BASE_URL}/movie/now_playing?api_key=${TMDB_API_KEY}`),
          axios.get(`${TMDB_BASE_URL}/tv/airing_today?api_key=${TMDB_API_KEY}&page=2`).catch(() => ({ data: { results: [] } })),
          liveAnimePromise
        ]);

        tmdbMovies = trendingMoviesRes.data.results.slice(0, 20).map(mapMovie);
        // Exclude Anime, Talk, News, Reality, Soap & Kids from scripted TV feeds
        tmdbTv = trendingTvRes.data.results.filter(isCleanScriptedTv).slice(0, 20).map(mapTv);
        ongoingMovies = nowPlayingMoviesRes.data.results.slice(0, 20).map(mapMovie);
        upcomingMovies = upcomingMoviesRes.data.results.slice(0, 20).map(mapMovie);
        upcomingTv = upcomingTvRes.data.results.filter(isCleanScriptedTv).slice(0, 20).map((t) => ({
          ...mapTv(t),
          broadcast: t.first_air_date ? `Premieres ${formatShortDate(t.first_air_date)}` : 'Upcoming Series'
        }));

        // Combine Page 1 and Page 2 for TV schedules, strictly excluding anime & talk/news clutter
        const rawAiringTv = [
          ...(airingTodayTvRes.data.results || []),
          ...(airingTodayTvPage2.data?.results || [])
        ];
        const cleanAiringTv = rawAiringTv.filter(isCleanScriptedTv);
        const allAiringTv = cleanAiringTv.length >= 10 ? cleanAiringTv : rawAiringTv.filter(item => !isAnimeItem(item));

        const topTrendingTvIds = new Set(tmdbTv.slice(0, 10).map(t => String(t.id)));
        const cleanOngoingRaw = (ongoingTvRes.data.results || []).filter(isCleanScriptedTv);
        const distinctOngoingRaw = cleanOngoingRaw.filter(item => !topTrendingTvIds.has(String(item.id)));
        const finalOngoingRaw = (distinctOngoingRaw.length >= 10 ? distinctOngoingRaw : cleanOngoingRaw).slice(0, 20);

        // Enhance ongoing and scheduled TV shows with EXACT broadcast days from TMDB details
        const tvListToEnrich = [
          ...finalOngoingRaw.slice(0, 15),
          ...allAiringTv.slice(0, 25)
        ];
        const uniqueTvIds = [...new Set(tvListToEnrich.map(t => t.id))];
        
        const tvDetailsPromises = uniqueTvIds.map(id => 
          axios.get(`${TMDB_BASE_URL}/tv/${id}?api_key=${TMDB_API_KEY}`).catch(() => null)
        );
        const tvDetailsResponses = await Promise.all(tvDetailsPromises);
        
        const daysOfWeek = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
        const tvAirMeta = {};
        tvDetailsResponses.forEach(res => {
          if (res && res.data) {
            const nextEp = res.data.next_episode_to_air;
            const lastEp = res.data.last_episode_to_air;
            const ep = nextEp || lastEp;
            const networkName = res.data.networks?.[0]?.name || null;
            let day = null;
            if (ep && ep.air_date) {
              const date = new Date(`${ep.air_date}T00:00:00Z`);
              if (!isNaN(date.getTime())) {
                day = daysOfWeek[date.getUTCDay()];
              }
            }
            const epLabel = ep?.season_number && ep?.episode_number
              ? `S${ep.season_number} E${ep.episode_number}`
              : null;
            tvAirMeta[res.data.id] = {
              day,
              air_date: ep?.air_date || null,
              episode_label: epLabel,
              episode_name: ep?.name || null,
              network: networkName,
              status: res.data.status || null,
              has_aired_episodes: Boolean(res.data.last_episode_to_air),
              has_exact_schedule: Boolean(day),
              is_next_episode: Boolean(nextEp)
            };
          }
        });

        const mapTvWithDay = item => {
          const mapped = mapTv(item);
          const meta = tvAirMeta[item.id] || {};
          const day = meta.day || daysOfWeek[(parseInt(item.id, 10) || 0) % 7];
          const dayShort = day.slice(0, -1);
          mapped.broadcast_day = day;
          mapped.network = meta.network || null;
          mapped.status = meta.status || null;
          mapped.has_aired_episodes = Boolean(meta.has_aired_episodes);
          mapped.episode_label = meta.episode_label || null;
          mapped.episode_name = meta.episode_name || null;
          mapped.air_date = meta.air_date || null;
          mapped.has_exact_schedule = Boolean(meta.has_exact_schedule);
          mapped.broadcast = meta.episode_label
            ? `${meta.episode_label} • Airs ${dayShort}`
            : `Airs every ${dayShort}`;
          return mapped;
        };

        ongoingTv = finalOngoingRaw.map(mapTvWithDay);
        airingTodayTv = allAiringTv.slice(0, 35).map(mapTvWithDay);

        // Use live AniList / Jikan anime feeds (Primary — 100% live seasonal trending & ongoing!)
        if (liveAnimeData && (liveAnimeData.trending.length > 0 || liveAnimeData.ongoing.length > 0)) {
          trendingAnime = liveAnimeData.trending;
          ongoingAnime = liveAnimeData.ongoing;
          scheduleAnime = liveAnimeData.schedule;
          upcomingAnime = liveAnimeData.upcoming;
        } else {
          // Last-resort TMDB fallback if both AniList & Jikan are unreachable:
          // STRICTLY exclude Kids genre (10762) and old evergreen shows (Doraemon, Chibi Maruko-chan, Conan, etc.)
          const twoYearsAgo = new Date(todayObj.getTime() - 2 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
          const EVERGREEN_KIDS_IDS = new Set(['65733', '57775', '30983', '46260', '65930', '60572']);
          const isModernAnime = (a) => isAnimeItem(a) && !EVERGREEN_KIDS_IDS.has(String(a.id)) && !(a.genre_ids || []).includes(10762);
          const [fallbackTrending, fallbackOngoing, fallbackUpcoming] = await Promise.all([
            axios.get(`${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${twoYearsAgo}&vote_count.gte=15&sort_by=popularity.desc`).catch(() => ({ data: { results: [] } })),
            axios.get(`${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${twoYearsAgo}&air_date.gte=${lastMonth}&air_date.lte=${nextMonth}&sort_by=popularity.desc`).catch(() => ({ data: { results: [] } })),
            axios.get(`${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${today}&sort_by=first_air_date.asc`).catch(() => ({ data: { results: [] } }))
          ]);
          const mapFallbackAnime = (a) => ({ ...mapTv(a), media_type: 'anime' });
          ongoingAnime = (fallbackOngoing.data.results || []).filter(isModernAnime).slice(0, 20).map(mapFallbackAnime);
          const ongoingSet = new Set(ongoingAnime.slice(0, 10).map(a => a.id));
          trendingAnime = (fallbackTrending.data.results || []).filter(isModernAnime).map(mapFallbackAnime).filter(a => !ongoingSet.has(a.id)).slice(0, 20);
          scheduleAnime = ongoingAnime;
          upcomingAnime = (fallbackUpcoming.data.results || []).filter(isModernAnime).slice(0, 20).map(mapFallbackAnime);
        }
      } catch (err) {
        console.warn('TMDB dashboard fetch failed:', err.message);
        // Even if TMDB fails, still populate live anime from AniList!
        const liveAnimeData = await liveAnimePromise.catch(() => null);
        if (liveAnimeData) {
          trendingAnime = liveAnimeData.trending;
          ongoingAnime = liveAnimeData.ongoing;
          scheduleAnime = liveAnimeData.schedule;
          upcomingAnime = liveAnimeData.upcoming;
        }
      }
    } else {
      console.warn('TMDB API key not configured. Loading live AniList anime only.');
      const liveAnimeData = await liveAnimePromise.catch(() => null);
      if (liveAnimeData) {
        trendingAnime = liveAnimeData.trending;
        ongoingAnime = liveAnimeData.ongoing;
        scheduleAnime = liveAnimeData.schedule;
        upcomingAnime = liveAnimeData.upcoming;
      }
    }

    // Await Manga & Music feeds that were kicked off in parallel at the start of dashboard generation
    const [{ trendingManga, ongoingManga, latestManga }, trendingMusic] = await Promise.all([
      mangaPromise,
      musicPromise
    ]);

    // Enrich all Movie, TV & Anime sections with authoritative HD / CAM quality tags
    await Promise.all([
      enrichMediaQualityList(tmdbMovies, 'movie'),
      enrichMediaQualityList(ongoingMovies, 'movie'),
      enrichMediaQualityList(upcomingMovies, 'movie'),
      enrichMediaQualityList(tmdbTv, 'tv'),
      enrichMediaQualityList(ongoingTv, 'tv'),
      enrichMediaQualityList(airingTodayTv, 'tv'),
      enrichMediaQualityList(upcomingTv, 'tv'),
      enrichMediaQualityList(trendingAnime, 'anime'),
      enrichMediaQualityList(ongoingAnime, 'anime'),
      enrichMediaQualityList(scheduleAnime, 'anime'),
      enrichMediaQualityList(upcomingAnime, 'anime')
    ]);

    // Merge Dashboard response
    const dashboardData = {
      trending: {
        movies: tmdbMovies,
        tv: tmdbTv,
        music: trendingMusic,
        anime: trendingAnime,
        manga: trendingManga
      },
      ongoing: {
        movies: ongoingMovies,
        tv: ongoingTv,
        anime: ongoingAnime,
        manga: ongoingManga
      },
      upcoming: {
        movies: upcomingMovies,
        tv: upcomingTv,
        anime: upcomingAnime
      },
      schedule: {
        tv: airingTodayTv,
        anime: scheduleAnime
      },
      latest: {
        manga: latestManga
      },
      _fetchedAt: new Date().toISOString()
    };

    // Save in-memory cache
    dashboardCache = dashboardData;
    
    // If TMDB failed and gave us the Sintel fallback, only cache for 30 seconds to allow retry later
    // without completely spamming the dead API right now.
    if (!isTmdbConfigured() || (tmdbMovies.length > 0 && tmdbMovies[0].id === 'sintel')) {
      lastCacheTime = Date.now() - CACHE_DURATION + 30000;
    } else {
      lastCacheTime = Date.now();
    }

      return dashboardData;
    } finally {
      dashboardPromise = null;
    }
  })();

  return await dashboardPromise;
};

export const warmDashboardCache = () => {
  return getOrBuildTrendingDashboard(false).catch((err) => {
    console.warn('[WarmCache] Background dashboard warmup skipped:', err.message);
  });
};

export const getTrending = async (req, res) => {
  const forceRefresh = req.query.refresh === '1';
  try {
    const data = await getOrBuildTrendingDashboard(forceRefresh);
    if (!forceRefresh) {
      res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
    }
    res.json(data);
  } catch (error) {
    console.error('[Media Controller Trending Error]:', error);
    res.status(500).json({ error: 'Failed to fetch catalog content.' });
  }
};

export const searchMedia = async (req, res) => {
  const { query, type = 'movie', genre, country, language, sort, year, format } = req.query;
  const page = parseInt(req.query.page || '1', 10);
  const today = new Date().toISOString().split('T')[0];

  // Map language codes
  const langToIso = {
    'hindi': 'hi',
    'kpop': 'ko',
    'korean': 'ko',
    'anime': 'ja',
    'japanese': 'ja',
    'english': 'en',
    'kannada': 'kn',
    'malayalam': 'ml',
    'telugu': 'te',
    'tamil': 'ta',
    'marathi': 'mr',
    'rock': 'en'
  };

  const selectedIso = language ? (langToIso[language.toLowerCase()] || language.toLowerCase()) : null;

  // Determine TMDB sort_by value:
  const getSortBy = (mediaType) => {
    if (sort === 'trending') return 'popularity.desc';
    if (sort === 'top_rated') return 'vote_average.desc';
    if (sort === 'latest') {
      return mediaType === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc';
    }
    // Default to popularity for best discovery experience
    return 'popularity.desc';
  };

  try {
    let results = [];

    if (type === 'movie' || type === 'tv' || type === 'anime') {
      const hasQuery = query && query.trim() !== '';

      // Live AniList GraphQL Discover Mode for Anime (Trending, Ongoing, Upcoming, Top Rated, Latest Episodes)
      if (type === 'anime' && !hasQuery && !country) {
        if (req.query.refresh === '1' || req.query.refresh === 'true') {
          await fetchLiveAniListDashboard(true);
        }
        const liveAnimeDiscover = await fetchLiveAniListAnimePage({
          category: sort || 'trending',
          page,
          perPage: 24,
          year,
          genre
        });
        if (liveAnimeDiscover && liveAnimeDiscover.length > 0) {
          return res.json(liveAnimeDiscover);
        }
      }

      if (isTmdbConfigured()) {
        try {
          const tmdbType = type === 'anime' ? 'tv' : type;
          
          if (!hasQuery) {
            // Discover Mode with dedicated live endpoints for ongoing, upcoming, latest, trending, top_rated
            let url = '';
            const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];
            const lastMonth = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
            const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
            const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
            const twoYearsAgo = new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
            const fiveYearsAgo = new Date(Date.now() - 5 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
            const userRequestedUnscriptedTv = type === 'tv' && (genre === '10762' || genre === '10764');

            if (sort === 'ongoing') {
              if (type === 'anime') {
                url = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${twoYearsAgo}&air_date.gte=${lastMonth}&air_date.lte=${nextMonth}&sort_by=popularity.desc&page=${page}`;
              } else if (tmdbType === 'tv') {
                url = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&without_genres=${TV_EXCLUDED_GENRES}&air_date.gte=${lastMonth}&air_date.lte=${nextMonth}&first_air_date.gte=${fiveYearsAgo}&vote_count.gte=15&sort_by=popularity.desc&page=${page}`;
              } else {
                url = `${TMDB_BASE_URL}/movie/now_playing?api_key=${TMDB_API_KEY}&page=${page}`;
              }
            } else if (sort === 'upcoming') {
              if (type === 'anime') {
                url = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${tomorrow}&sort_by=first_air_date.asc&page=${page}`;
              } else if (tmdbType === 'tv') {
                url = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&without_genres=${TV_EXCLUDED_GENRES}&first_air_date.gte=${tomorrow}&sort_by=popularity.desc&page=${page}`;
              } else {
                url = `${TMDB_BASE_URL}/movie/upcoming?api_key=${TMDB_API_KEY}&page=${page}`;
              }
            } else if (sort === 'trending') {
              if (type === 'anime') {
                url = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${twoYearsAgo}&vote_count.gte=15&sort_by=popularity.desc&page=${page}`;
              } else {
                url = `${TMDB_BASE_URL}/trending/${tmdbType}/day?api_key=${TMDB_API_KEY}&page=${page}`;
              }
            } else if (sort === 'top_rated') {
              const tvExtra = type === 'tv' ? `&without_genres=${TV_EXCLUDED_GENRES}` : '';
              url = `${TMDB_BASE_URL}/discover/${tmdbType}?api_key=${TMDB_API_KEY}${tvExtra}&sort_by=vote_average.desc&vote_count.gte=200&page=${page}`;
            } else {
              // 'latest' or default: genuinely brand-new recently premiered shows (100% distinct from Ongoing!)
              if (type === 'anime') {
                url = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${twoYearsAgo}&air_date.gte=${lastMonth}&air_date.lte=${today}&sort_by=first_air_date.desc&page=${page}`;
              } else if (tmdbType === 'tv') {
                url = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&without_genres=${TV_EXCLUDED_GENRES}&first_air_date.gte=${sixMonthsAgo}&first_air_date.lte=${today}&vote_count.gte=10&sort_by=first_air_date.desc&page=${page}`;
              } else {
                url = `${TMDB_BASE_URL}/movie/now_playing?api_key=${TMDB_API_KEY}&page=${page}`;
              }
            }

            // If user applied custom filters (year, genre, language, country), convert to discover URL
            if (year || genre || selectedIso || country) {
              const sortBy = getSortBy(tmdbType);
              url = `${TMDB_BASE_URL}/discover/${tmdbType}?api_key=${TMDB_API_KEY}&sort_by=${sortBy}&page=${page}`;
              if (type === 'tv' && !userRequestedUnscriptedTv) {
                url += `&without_genres=${TV_EXCLUDED_GENRES}`;
              }

              if (year && !isNaN(parseInt(year, 10))) {
                const y = parseInt(year, 10);
                if (tmdbType === 'movie') url += `&primary_release_year=${y}`;
                else url += `&first_air_date_year=${y}`;
              } else {
                if (sort === 'ongoing') {
                  url += `&air_date.gte=${lastMonth}&air_date.lte=${nextMonth}&vote_count.gte=5`;
                } else if (sort === 'upcoming') {
                  if (tmdbType === 'movie') url += `&primary_release_date.gte=${tomorrow}`;
                  else url += `&first_air_date.gte=${tomorrow}`;
                } else if (sort === 'latest') {
                  if (tmdbType === 'movie') url += `&primary_release_date.lte=${today}&vote_count.gte=10`;
                  else url += `&first_air_date.gte=${sixMonthsAgo}&first_air_date.lte=${today}&vote_count.gte=5`;
                } else {
                  if (tmdbType === 'movie') url += `&primary_release_date.lte=${today}`;
                  else url += `&first_air_date.lte=${today}`;
                }
              }
              
              if (type === 'anime') {
                url += `&with_original_language=ja&with_genres=16`;
                if (genre) {
                  if (genre.startsWith('k_')) url += `&with_keywords=${genre.replace('k_', '')}`;
                  else if (genre.startsWith('g_')) url += `,${genre.replace('g_', '')}`;
                  else url += `,${genre}`;
                }
              } else {
                if (selectedIso) url += `&with_original_language=${selectedIso}`;
                if (genre) {
                  const tvMapped = type === 'tv' ? TV_SINGLE_GENRE_MAP[String(genre)] : null;
                  if (tvMapped) {
                    if (tvMapped.with_genres) url += `&with_genres=${tvMapped.with_genres}`;
                    if (tvMapped.with_keywords) url += `&with_keywords=${tvMapped.with_keywords}`;
                  } else if (genre.startsWith('k_')) url += `&with_keywords=${genre.replace('k_', '')}`;
                  else if (genre.startsWith('g_')) url += `&with_genres=${genre.replace('g_', '')}`;
                  else url += `&with_genres=${genre}`;
                }
                if (country === 'IN') {
                  url += `&with_origin_country=IN&with_original_language=ta|te|kn|ml|hi|mr`;
                } else if (country) {
                  url += `&with_origin_country=${country}`;
                }
              }
            }
            
            const searchRes = await axios.get(url);
            let discoverResults = searchRes.data.results || [];
            // If a split single TV genre with keywords returned very few results on deep filters, relax to its parent genre
            if (discoverResults.length === 0 && type === 'tv' && genre && TV_SINGLE_GENRE_MAP[String(genre)]?.with_genres && url.includes('&with_keywords=')) {
              const relaxedUrl = url.replace(/&with_keywords=[^&]+/, '');
              const retryRes = await axios.get(relaxedUrl);
              discoverResults = retryRes.data.results || [];
            }
            
            // Strictly enforce separation: TV never contains anime or talk/news/reality clutter (unless explicitly filtered)
            if (type === 'anime') {
              discoverResults = discoverResults.filter(isAnimeItem);
            } else if (type === 'tv') {
              discoverResults = discoverResults.filter(userRequestedUnscriptedTv ? (r => !isAnimeItem(r)) : isCleanScriptedTv);
            }
            
            results = discoverResults.map(r => {
              const relDate = r.release_date || r.first_air_date || '';
              let broadcastHint = null;
              if (type === 'tv') {
                if (sort === 'upcoming') broadcastHint = relDate ? `Premieres ${formatShortDate(relDate)}` : 'Upcoming Series';
                else if (sort === 'latest') broadcastHint = relDate ? `New • ${formatShortDate(relDate)}` : 'New Premiere';
                else if (sort === 'ongoing') broadcastHint = 'Airing Now';
              }
              return {
                id: r.id.toString(),
                title: r.title || r.name,
                overview: r.overview || '',
                poster_path: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : (r.backdrop_path ? `https://image.tmdb.org/t/p/w500${r.backdrop_path}` : null),
                release_date: relDate,
                vote_average: r.vote_average || 0,
                genre_ids: r.genre_ids || [],
                media_type: type,
                broadcast: broadcastHint
              };
            });
          } else {
            // Search Mode (Text query)
            if (type === 'anime') {
              // 1. ANIME: Search AniList for all seasons, sequels, prequels, movies, OVAs, ONAs, specials
              const aniListMatches = await searchAniListAnime(query, page);

              // 2. Concurrently search TMDB for Anime TV series and Anime Movies
              const [tmdbTvRes, tmdbMovieRes] = await Promise.all([
                axios.get(`${TMDB_BASE_URL}/search/tv?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query.trim())}&page=${page}`).catch(() => ({ data: {} })),
                axios.get(`${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query.trim())}&page=${page}`).catch(() => ({ data: {} }))
              ]);

              const tmdbTv = (tmdbTvRes.data?.results || []).filter(isAnimeItem);
              const tmdbMovies = (tmdbMovieRes.data?.results || []).filter(isAnimeItem);

              const merged = [...aniListMatches];
              const seenTitles = new Set(aniListMatches.map(m => (m.title || '').toLowerCase().trim()));

              [...tmdbTv, ...tmdbMovies].forEach(r => {
                const title = r.title || r.name || '';
                const clean = title.toLowerCase().trim();
                if (clean && !seenTitles.has(clean)) {
                  seenTitles.add(clean);
                  const isAnimeMovie = Boolean(r.title && !r.name);
                  const entryId = isAnimeMovie ? `tmdb_m_${r.id}` : r.id.toString();
                  merged.push({
                    id: entryId,
                    external_media_id: entryId,
                    tmdb_id: r.id.toString(),
                    tmdb_type: isAnimeMovie ? 'movie' : 'tv',
                    title,
                    overview: r.overview || '',
                    poster_path: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : (r.backdrop_path ? `https://image.tmdb.org/t/p/w500${r.backdrop_path}` : null),
                    release_date: r.release_date || r.first_air_date || '',
                    vote_average: r.vote_average || 0,
                    genre_ids: r.genre_ids || [],
                    media_type: 'anime',
                    format: isAnimeMovie ? 'Movie' : 'TV'
                  });
                }
              });

              if (format) {
                const wantFmt = String(format).toUpperCase();
                results = merged.filter((item) => {
                  const f = String(item.format || '').toUpperCase();
                  if (wantFmt === 'MOVIE') return f === 'MOVIE';
                  if (wantFmt === 'TV') return f === 'TV' || f.startsWith('SEASON ');
                  return f === wantFmt;
                });
              } else {
                results = merged;
              }
            } else if (type === 'tv') {
              // TV Shows
              let url = `${TMDB_BASE_URL}/search/tv?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query.trim())}&page=${page}`;
              if (year && !isNaN(parseInt(year, 10))) {
                url += `&first_air_date_year=${parseInt(year, 10)}`;
              }
              const searchRes = await axios.get(url);
              let combinedResults = (searchRes.data.results || []).filter(r => !isAnimeItem(r));

              if (selectedIso) {
                combinedResults = combinedResults.filter(r => r.original_language === selectedIso);
              }
              if (genre) {
                const tvMapped = TV_SINGLE_GENRE_MAP[String(genre)];
                const gId = tvMapped?.matchGenreId || parseInt(String(genre).replace('k_', '').replace('g_', ''), 10);
                if (!isNaN(gId)) combinedResults = combinedResults.filter(r => r.genre_ids?.includes(gId));
              }
              if (country) {
                if (country === 'IN') {
                  const allowedLangs = ['ta', 'te', 'kn', 'ml', 'hi', 'mr'];
                  combinedResults = combinedResults.filter(r => r.origin_country?.includes('IN') || allowedLangs.includes(r.original_language));
                } else {
                  const countryToLang = {
                    'KR': 'ko', 'JP': 'ja', 'ES': 'es', 'FR': 'fr', 'CN': 'zh', 'IT': 'it', 'DE': 'de',
                    'ID': 'id', 'TH': 'th', 'TR': 'tr', 'RU': 'ru', 'BR': 'pt', 'PT': 'pt', 'MX': 'es',
                    'AR': 'es', 'CO': 'es', 'TW': 'zh', 'HK': 'cn', 'PH': 'tl', 'VN': 'vi', 'MY': 'ms',
                    'SE': 'sv', 'NO': 'no', 'DK': 'da', 'NL': 'nl', 'PL': 'pl', 'IR': 'fa', 'EG': 'ar', 'PK': 'ur'
                  };
                  const expectedLang = countryToLang[country];
                  combinedResults = combinedResults.filter(r => r.origin_country?.includes(country) || (expectedLang && r.original_language === expectedLang));
                }
              }

              // Expand TV series seasons so Season 1, Season 2, Season 3 appear as distinct cards
              results = await expandTvSeasons(combinedResults);
            } else {
              // Movies
              let url = `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query.trim())}&page=${page}`;
              if (year && !isNaN(parseInt(year, 10))) {
                url += `&primary_release_year=${parseInt(year, 10)}`;
              }
              const searchRes = await axios.get(url);
              let combinedResults = searchRes.data.results || [];

              if (selectedIso) {
                combinedResults = combinedResults.filter(r => r.original_language === selectedIso);
              }
              if (genre) {
                const gId = parseInt(genre.replace('k_', '').replace('g_', ''), 10);
                if (!isNaN(gId)) combinedResults = combinedResults.filter(r => r.genre_ids?.includes(gId));
              }
              if (country) {
                if (country === 'IN') {
                  const allowedLangs = ['ta', 'te', 'kn', 'ml', 'hi', 'mr'];
                  combinedResults = combinedResults.filter(r => r.origin_country?.includes('IN') || allowedLangs.includes(r.original_language));
                } else {
                  const countryToLang = {
                    'KR': 'ko', 'JP': 'ja', 'ES': 'es', 'FR': 'fr', 'CN': 'zh', 'IT': 'it', 'DE': 'de',
                    'ID': 'id', 'TH': 'th', 'TR': 'tr', 'RU': 'ru', 'BR': 'pt', 'PT': 'pt', 'MX': 'es',
                    'AR': 'es', 'CO': 'es', 'TW': 'zh', 'HK': 'cn', 'PH': 'tl', 'VN': 'vi', 'MY': 'ms',
                    'SE': 'sv', 'NO': 'no', 'DK': 'da', 'NL': 'nl', 'PL': 'pl', 'IR': 'fa', 'EG': 'ar', 'PK': 'ur'
                  };
                  const expectedLang = countryToLang[country];
                  combinedResults = combinedResults.filter(r => r.origin_country?.includes(country) || (expectedLang && r.original_language === expectedLang));
                }
              }

              // Expand movie collections so franchise sequels & prequels are included
              results = await expandMovieCollections(combinedResults);
            }

            // Sort search results if requested
            if (sort === 'latest') {
              results.sort((a, b) => {
                const dateA = new Date(a.release_date || '1900-01-01').getTime();
                const dateB = new Date(b.release_date || '1900-01-01').getTime();
                return dateB - dateA;
              });
            }
          }
        } catch (err) {
          console.warn('TMDB search/discover error:', err.message);
          results = [];
        }
      } else {
        console.warn('TMDB API key not configured. No search results available.');
        results = [];
      }
    } else if (type === 'manga') {
      try {
        results = await fetchMangaFeedWithCovers({
          query,
          mode: sort || 'latest',
          genre,
          year,
          page,
          dateMode: 'latest'
        });
      } catch (err) {
        console.error('Manga search error:', err.message);
        results = [];
      }
    }

    // Ensure every single search result has normalized poster and backdrop paths
    const normalizedResults = (results || []).map(item => {
      if (!item) return item;
      return {
        ...item,
        poster_path: normalizePosterUrl(item.poster_path, item.backdrop_path || item.cover || item.image || item.thumbnail),
        backdrop_path: normalizePosterUrl(item.backdrop_path, item.poster_path)
      };
    });

    if (type === 'movie' || type === 'tv' || type === 'anime') {
      await enrichMediaQualityList(normalizedResults, type);
    }

    res.json(normalizedResults);
  } catch (error) {
    console.error('Unified Search Error:', error);
    res.status(500).json({ error: 'Failed to search media catalog' });
  }
};

// In-memory caching to bypass external API rate limits (e.g. Jikan v4 limit of 3 req/sec)
const jikanCache = new Map();
const mangadexCache = new Map();

// 3. Get Media Detail
export const getMediaDetail = async (req, res) => {
  const { type, id } = req.params;

  if (type === 'music') {
    return getSongDetails(req, res);
  }

  // Intercept AniList Manga details (al_m_*) before anime check
  if (type === 'manga' && String(id).startsWith('al_m_')) {
    const cleanMangaId = String(id).replace(/^al_m_/i, '');
    const alMangaDetail = await getAniListMangaDetail(cleanMangaId);
    if (alMangaDetail) {
      return res.json(alMangaDetail);
    }
  }

  // Detect explicit TMDB Anime Movie prefix (tmdb_m_<id>) before AniList fallback
  const rawIdStr = String(id || '').trim();
  const isTmdbMoviePrefixed = rawIdStr.startsWith('tmdb_m_');

  // Intercept AniList Anime details
  if (!isTmdbMoviePrefixed && ((type === 'anime' && (rawIdStr.startsWith('al_') || isNaN(parseInt(rawIdStr, 10)))) || (rawIdStr.startsWith('al_') && !rawIdStr.startsWith('al_m_')))) {
    const alId = rawIdStr.replace('al_', '');
    const alDetail = await getAniListMediaDetail(alId);
    if (alDetail) {
      return res.json(alDetail);
    }
  }

  try {
    let details = null;

    if (type === 'movie' || type === 'tv' || type === 'anime') {
      if (isTmdbConfigured()) {
        try {
          const cleanTmdbId = rawIdStr.replace(/^tmdb_m_/i, '').replace(/_s\d+$/i, '');
          const tmdbType = isTmdbMoviePrefixed ? 'movie' : (type === 'anime' ? 'tv' : type);
          const appendFields = tmdbType === 'tv'
            ? 'videos,recommendations,credits,aggregate_credits,keywords'
            : 'videos,recommendations,credits,keywords,release_dates,external_ids';
          const detailRes = await axios.get(`${TMDB_BASE_URL}/${tmdbType}/${cleanTmdbId}?api_key=${TMDB_API_KEY}&append_to_response=${appendFields}`);
          const d = detailRes.data;
          
          const trailer = d.videos?.results?.find(v => v.type === 'Trailer' && v.site === 'YouTube')?.key;
          const seenTmdbCastIds = new Set();
          const rawCastSource = tmdbType === 'tv' && d.aggregate_credits?.cast?.length
            ? [...d.aggregate_credits.cast, ...(d.credits?.cast || [])]
            : (d.credits?.cast || []);

          const tmdbCast = [];
          for (const c of rawCastSource) {
            if (!c?.id) continue;
            const pid = String(c.id);
            if (seenTmdbCastIds.has(pid)) continue;
            seenTmdbCastIds.add(pid);
            const charLabel = c.character || c.roles?.[0]?.character || 'Actor';
            tmdbCast.push({
              id: pid,
              source: 'tmdb',
              name: c.name,
              character: charLabel,
              role_type: 'Cast',
              profile_path: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : null
            });
            if (tmdbCast.length >= 60) break;
          }

          const rawCrewSource = [
            ...(d.created_by || []).map(cr => ({ ...cr, job: 'Creator', priority: 100 })),
            ...((d.credits?.crew || []).map(cr => ({ ...cr, priority: 80 }))),
            ...((d.aggregate_credits?.crew || []).map(cr => ({
              ...cr,
              job: cr.jobs?.[0]?.job || cr.department || 'Crew',
              priority: 60
            })))
          ];

          const crewJobPriority = {
            Creator: 1,
            Director: 2,
            Screenplay: 3,
            Writer: 4,
            Story: 5,
            'Original Music Composer': 6,
            Music: 6,
            Producer: 7,
            'Executive Producer': 8,
            'Director of Photography': 9,
            Cinematography: 9,
            Editor: 10,
            'Production Design': 11,
            'Visual Effects Supervisor': 12
          };

          const crewMap = new Map();
          for (const cr of rawCrewSource) {
            if (!cr?.id) continue;
            const pid = String(cr.id);
            const jobName = cr.job || cr.department || 'Crew';
            const existing = crewMap.get(pid);
            if (existing) {
              if (jobName && !existing.jobs.includes(jobName)) {
                existing.jobs.push(jobName);
              }
            } else {
              crewMap.set(pid, {
                id: pid,
                source: 'tmdb',
                name: cr.name,
                jobs: [jobName],
                profile_path: cr.profile_path ? `https://image.tmdb.org/t/p/w185${cr.profile_path}` : null,
                rank: crewJobPriority[jobName] || 50
              });
            }
          }

          const tmdbCrew = Array.from(crewMap.values())
            .filter(cr => !seenTmdbCastIds.has(cr.id) || cr.rank <= 5)
            .sort((a, b) => a.rank - b.rank)
            .slice(0, 24)
            .map(cr => ({
              id: cr.id,
              source: 'tmdb',
              name: cr.name,
              character: cr.jobs.slice(0, 2).join(' • '),
              role_type: 'Crew',
              profile_path: cr.profile_path
            }));

          const cast = [...tmdbCast, ...tmdbCrew];
          const recommendations = d.recommendations?.results?.slice(0, 5).map(r => ({
            id: r.id.toString(),
            title: r.title || r.name,
            poster_path: r.poster_path ? `https://image.tmdb.org/t/p/w200${r.poster_path}` : null,
            release_date: r.release_date || r.first_air_date || '',
            media_type: r.media_type || (tmdbType === 'movie' ? 'movie' : type)
          })) || [];

          const tmdbGenres = splitCombinedTmdbGenres(d.genres || [], type);

          const keywordsList = d.keywords?.keywords || d.keywords?.results || [];
          const subGenreKeywords = {
            'ecchi': 'Ecchi',
            'harem': 'Harem',
            'isekai': 'Isekai',
            'mecha': 'Mecha',
            'supernatural': 'Supernatural',
            'slice of life': 'Slice of Life',
            'school': 'School Life',
            'school life': 'School Life',
            'high school': 'School Life',
            'magic': 'Magic',
            'martial arts': 'Martial Arts',
            'sports': 'Sports',
            'shounen': 'Shounen',
            'seinen': 'Seinen',
            'shoujo': 'Shoujo',
            'demons': 'Demons',
            'vampire': 'Vampire',
            'superhero': 'Superhero',
            'dark fantasy': 'Dark Fantasy',
            'cyberpunk': 'Cyberpunk',
            'psychological': 'Psychological'
          };

          const extraGenres = [];
          for (const kw of keywordsList) {
            const kwName = (kw.name || '').toLowerCase().trim();
            if (subGenreKeywords[kwName]) {
              const label = subGenreKeywords[kwName];
              if (!tmdbGenres.some(g => g.name.toLowerCase() === label.toLowerCase()) && !extraGenres.some(g => g.name === label)) {
                extraGenres.push({ id: `k_${kw.id}`, name: label });
              }
            }
          }

          const genres = [...tmdbGenres, ...extraGenres];

          const formattedSeasons = (d.seasons || []).map(s => ({
            id: s.id,
            season_number: s.season_number,
            name: s.name,
            overview: s.overview || '',
            poster_path: s.poster_path ? `https://image.tmdb.org/t/p/w500${s.poster_path}` : (d.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : null),
            air_date: s.air_date || '',
            episode_count: s.episode_count || 0
          }));

          // Ensure all seasons 1..d.number_of_seasons are represented in formattedSeasons
          if (type === 'tv' && d.number_of_seasons && d.number_of_seasons > 1) {
            const existingNums = new Set(formattedSeasons.map(s => s.season_number));
            for (let sNum = 1; sNum <= d.number_of_seasons; sNum++) {
              if (!existingNums.has(sNum)) {
                formattedSeasons.push({
                  id: `s_${d.id}_${sNum}`,
                  season_number: sNum,
                  name: `Season ${sNum}`,
                  overview: d.overview || '',
                  poster_path: d.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : null,
                  air_date: '',
                  episode_count: Math.round((d.number_of_episodes || 12) / d.number_of_seasons) || 10
                });
              }
            }
            formattedSeasons.sort((a, b) => a.season_number - b.season_number);
          }

          let relatedFranchise = [];
          try {
            const rawTitle = d.title || d.name || '';
            const baseTitle = rawTitle.split(':')[0].split('-')[0].trim();

            // A. If movie belongs to an official TMDB collection (e.g. Spider-Man, Avengers, Batman, etc.)
            if (d.belongs_to_collection && d.belongs_to_collection.id) {
              try {
                const colRes = await axios.get(`${TMDB_BASE_URL}/collection/${d.belongs_to_collection.id}?api_key=${TMDB_API_KEY}`);
                const parts = (colRes.data?.parts || []).map(p => ({
                  id: p.id.toString(),
                  title: p.title || p.name,
                  badge: 'MOVIE',
                  type: 'movie',
                  full_release_date: p.release_date || '',
                  release_date: p.release_date ? p.release_date.split('-')[0] : '',
                  poster_path: p.poster_path ? `https://image.tmdb.org/t/p/w500${p.poster_path}` : null,
                  overview: p.overview || ''
                }));
                parts.sort((a, b) => (a.release_date || '').localeCompare(b.release_date || ''));
                relatedFranchise.push(...parts);
              } catch (colErr) {
                console.warn('Collection fetch error:', colErr.message);
              }
            }

            // B. Search by base title for franchise movies and series
            if (baseTitle && baseTitle.length >= 3) {
              const [tvSearch, movieSearch] = await Promise.all([
                axios.get(`${TMDB_BASE_URL}/search/tv?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(baseTitle)}`).catch(() => ({ data: {} })),
                axios.get(`${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(baseTitle)}`).catch(() => ({ data: {} }))
              ]);

              const existingIds = new Set(relatedFranchise.map(rf => rf.id.toString()));

              const matchedMovies = (movieSearch.data?.results || [])
                .filter(r => !existingIds.has(r.id.toString()) && r.id.toString() !== d.id.toString())
                .slice(0, 8)
                .map(r => ({
                  id: r.id.toString(),
                  title: r.title,
                  badge: 'MOVIE',
                  type: 'movie',
                  full_release_date: r.release_date || '',
                  release_date: r.release_date ? r.release_date.split('-')[0] : '',
                  poster_path: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
                  overview: r.overview || ''
                }));

              const matchedTv = (tvSearch.data?.results || [])
                .filter(r => !existingIds.has(r.id.toString()) && r.id.toString() !== d.id.toString())
                .slice(0, 4)
                .map(r => ({
                  id: r.id.toString(),
                  title: r.name,
                  badge: 'TV',
                  type: 'tv',
                  full_release_date: r.first_air_date || '',
                  release_date: r.first_air_date ? r.first_air_date.split('-')[0] : '',
                  poster_path: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
                  overview: r.overview || ''
                }));

              if (type === 'movie') {
                relatedFranchise.push(...matchedMovies, ...matchedTv);
              } else {
                relatedFranchise.push(...matchedTv, ...matchedMovies);
              }
            }

            // C. Fallback to recommendations if franchise list is still empty
            if (relatedFranchise.length === 0 && d.recommendations?.results && d.recommendations.results.length > 0) {
              const recs = d.recommendations.results.slice(0, 6).map(r => ({
                id: r.id.toString(),
                title: r.title || r.name,
                badge: r.media_type === 'tv' ? 'TV' : 'MOVIE',
                type: r.media_type || (type === 'tv' ? 'tv' : 'movie'),
                full_release_date: r.release_date || r.first_air_date || '',
                release_date: (r.release_date || r.first_air_date || '').split('-')[0],
                poster_path: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
                overview: r.overview || ''
              }));
              relatedFranchise.push(...recs);
            }
          } catch (relErr) {
            console.warn('Franchise search error:', relErr.message);
          }

          const mediaDuration = tmdbType === 'movie'
            ? (d.runtime || null)
            : ((d.episode_run_time && d.episode_run_time[0]) || d.last_episode_to_air?.runtime || d.runtime || null);

          const [detailQuality] = await Promise.all([
            resolveMediaQualityAsync(
              { ...d, format: tmdbType === 'movie' ? 'Movie' : d.format, release_date: d.release_date || d.first_air_date },
              type,
              {
                existingDetail: d,
                releaseDatesResults: d.release_dates?.results,
                imdbId: d.external_ids?.imdb_id
              }
            ),
            enrichMediaQualityList(recommendations, type),
            enrichMediaQualityList(relatedFranchise)
          ]);

          details = {
            id: isTmdbMoviePrefixed ? rawIdStr : d.id.toString(),
            external_media_id: isTmdbMoviePrefixed ? rawIdStr : d.id.toString(),
            tmdb_id: d.id.toString(),
            tmdb_type: tmdbType,
            imdb_id: d.external_ids?.imdb_id || null,
            title: d.title || d.name,
            overview: d.overview,
            poster_path: d.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : (d.backdrop_path ? `https://image.tmdb.org/t/p/w500${d.backdrop_path}` : null),
            backdrop_path: d.backdrop_path ? `https://image.tmdb.org/t/p/original${d.backdrop_path}` : null,
            release_date: d.release_date || d.first_air_date,
            status: d.status || null,
            format: tmdbType === 'movie' && type === 'anime' ? 'Movie' : undefined,
            vote_average: d.vote_average,
            genres,
            duration: mediaDuration,
            runtime: mediaDuration,
            number_of_seasons: tmdbType === 'tv' ? (d.number_of_seasons || (formattedSeasons.filter(s => s.season_number > 0).length || 1)) : null,
            number_of_episodes: d.number_of_episodes || null,
            seasons: (tmdbType === 'movie')
              ? []
              : (formattedSeasons.length > 0 ? formattedSeasons : [{
                  id: 1,
                  season_number: 1,
                  name: 'Season 1',
                  overview: d.overview || '',
                  poster_path: d.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : null,
                  air_date: d.first_air_date || d.release_date || '',
                  episode_count: d.number_of_episodes || 12
                }]),
            related_franchise: relatedFranchise,
            youtube_trailer: trailer || null,
            cast,
            recommendations,
            media_type: type,
            quality: detailQuality,
            // Dynamic streaming embeds
            video_url: null, // Host will supply custom or fall back to open movie in player
            embed_url: tmdbType === 'movie'
              ? `https://www.2embed.cc/embed/${d.id}`
              : `https://www.2embed.cc/embedtv/${d.id}&s=1&e=1` // Default Season 1 Episode 1
          };
        } catch (err) {
          console.warn('TMDB detail fetch failed, falling back to mock:', err.message);
        }
      }

      // If TMDB detail lookup failed or is not configured
      if (!details) {
        return res.status(404).json({ error: 'Media not found. TMDB may be temporarily unavailable.' });
      }
    } else if (type === 'manga') {
      try {
        // Check cache first (ignore stale entries without valid browser-accessible covers)
        if (mangadexCache.has(id)) {
          const cached = mangadexCache.get(id);
          if (!cached?.poster_path || isValidCoverUrl(cached.poster_path)) {
            return res.json(cached);
          }
        }

        // If numeric AniList ID (e.g. linked from Anime related_franchise), resolve via AniList Manga API
        if (/^\d+$/.test(String(id))) {
          const alMangaDetail = await getAniListMangaDetail(id);
          if (alMangaDetail) {
            mangadexCache.set(id, alMangaDetail);
            return res.json(alMangaDetail);
          }
        }

        const mangaRes = await axios.get(`https://api.mangadex.org/manga/${id}?includes[]=cover_art&includes[]=author&includes[]=artist`);
        const m = mangaRes.data.data;

        const coverMap = await resolveMangaCovers([m]);
        const resolved = coverMap.get(m.id) || { poster_path: null, backdrop_path: null };

        const title =
          m.attributes?.title?.en ||
          (m.attributes?.altTitles || []).find((t) => t?.en)?.en ||
          Object.values(m.attributes?.title || {})[0] ||
          'Unknown Manga';
        const altTitleObjects = m.attributes?.altTitles || [];
        const findAltLang = (langs) => {
          for (const l of langs) {
            if (m.attributes?.title?.[l]) return m.attributes.title[l];
            for (const obj of altTitleObjects) {
              if (obj?.[l]) return obj[l];
            }
          }
          return '';
        };
        const romajiTitle = findAltLang(['ja-ro', 'ko-ro', 'zh-ro']);
        const nativeTitle = findAltLang(['ja', 'ko', 'zh']);
        const allAltTitles = [
          ...Object.values(m.attributes?.title || {}),
          ...altTitleObjects.flatMap((obj) => [obj?.en, obj?.['ja-ro'], obj?.['ko-ro'], obj?.ja, obj?.ko].filter(Boolean))
        ].filter((v, idx, arr) => v && v !== title && arr.indexOf(v) === idx);
        const overview = m.attributes?.description?.en || 'No description available.';

        const mangaGenres = (m.attributes.tags || []).map(t => ({
          id: t.id,
          name: t.attributes?.name?.en || t.attributes?.name?.['ja-ro'] || 'Genre'
        }));
        if (m.attributes?.publicationDemographic) {
          const demo = m.attributes.publicationDemographic;
          const demoName = demo.charAt(0).toUpperCase() + demo.slice(1);
          mangaGenres.unshift({ id: `d_${demo}`, name: demoName });
        }

        details = {
          id: m.id,
          title,
          romaji_title: romajiTitle || allAltTitles[0] || '',
          native_title: nativeTitle || '',
          alt_titles: allAltTitles.slice(0, 6),
          anilist_id: m.attributes?.links?.al ? String(m.attributes.links.al) : null,
          overview,
          poster_path: resolved.poster_path,
          backdrop_path: resolved.backdrop_path,
          release_date: m.attributes.createdAt?.split('T')[0],
          vote_average: 8.0,
          genres: mangaGenres,
          youtube_trailer: null,
          cast: (() => {
            const seenMdPeople = new Set();
            return (m.relationships || [])
              .filter(r => r.type === 'author' || r.type === 'artist')
              .reduce((acc, a) => {
                if (!a?.id || seenMdPeople.has(a.id)) return acc;
                seenMdPeople.add(a.id);
                acc.push({
                  id: a.id,
                  source: 'mangadex',
                  name: a.attributes?.name || (a.type === 'artist' ? 'Artist' : 'Author'),
                  character: a.type === 'artist' ? 'Artist' : 'Author',
                  role_type: 'Creator',
                  profile_path: null
                });
                return acc;
              }, []);
          })(),
          recommendations: [],
          media_type: 'manga'
        };

        mangadexCache.set(id, details);
      } catch (err) {
        console.error('MangaDex detail error:', err.message);
        return res.status(500).json({ error: 'Failed to fetch manga details.' });
      }
    }

    if (!details) {
      return res.status(404).json({ error: 'Content not found.' });
    }

    res.json(details);
  } catch (error) {
    console.error('[Media Controller Details Error]:', error);
    res.status(500).json({ error: 'Failed to fetch details.' });
  }
};

// 3.5 Fetch TV Season Details for Episode Names
export const getTvSeason = async (req, res) => {
  const { id, season_number } = req.params;

  try {
    const sNum = parseInt(season_number, 10) || 1;

    // Handle AniList Anime episode requests
    if (id.startsWith('al_') || isNaN(parseInt(id, 10))) {
      const alId = id.replace('al_', '');
      const alDetail = await getAniListMediaDetail(alId);

      // If mapped to a TMDB TV show, try fetching official TMDB season first
      if (alDetail?.tmdb_id && isTmdbConfigured()) {
        try {
          const tmdbRes = await axios.get(`${TMDB_BASE_URL}/tv/${alDetail.tmdb_id}/season/${sNum}?api_key=${TMDB_API_KEY}`);
          if (tmdbRes.data?.episodes?.length > 0) {
            return res.json(tmdbRes.data);
          }
        } catch {
          // If TMDB does not have this specific season number, fall through to synthetic episodes
        }
      }

      // Generate episodes for this anime season based on season-specific episode count
      const targetSeason = alDetail?.seasons?.find(s => s.season_number === sNum);
      const epCount = targetSeason?.episode_count || alDetail?.episodes_count || 12;
      const seasonPoster = targetSeason?.poster_path || alDetail?.backdrop_path || alDetail?.poster_path || null;
      const seasonTitle = targetSeason?.name || (alDetail?.title ? `${alDetail.title} Season ${sNum}` : `Season ${sNum}`);

      const syntheticEpisodes = [];
      for (let ep = 1; ep <= epCount; ep++) {
        syntheticEpisodes.push({
          id: `al_${alId}_s${sNum}_e${ep}`,
          episode_number: ep,
          season_number: sNum,
          name: `Episode ${ep}`,
          overview: `${seasonTitle} Episode ${ep}`,
          still_path: seasonPoster,
          air_date: targetSeason?.air_date || alDetail?.release_date || ''
        });
      }

      return res.json({
        _id: id,
        name: seasonTitle,
        overview: targetSeason?.overview || alDetail?.overview || '',
        season_number: sNum,
        poster_path: seasonPoster,
        episodes: syntheticEpisodes
      });
    }

    if (!isTmdbConfigured()) {
      return res.json({ episodes: [] });
    }

    const response = await axios.get(`${TMDB_BASE_URL}/tv/${id}/season/${season_number}?api_key=${TMDB_API_KEY}`);
    res.json(response.data);
  } catch (error) {
    console.error(`[Media Controller TV Season Error]:`, error.message);
    res.status(500).json({ error: 'Failed to fetch season details.' });
  }
};

// 4. Multi-Language Manga Chapters Directory (MangaDex + WeebCentral + MangaKatana + MangaPill)
export const getMangaChapters = async (req, res) => {
  const { id } = req.params;
  const { lang = 'en', title = '', altTitle = '', alId = '', extraTitles = '' } = req.query;

  try {
    const data = await resolveMangaChaptersDirectory({
      id,
      lang,
      title,
      altTitle,
      alId,
      extraTitles
    });
    res.json(data);
  } catch (error) {
    console.error('[Media Controller Manga Chapters Error]:', error.message);
    res.status(500).json({ error: 'Failed to load chapter list.' });
  }
};

// 5. Fast & HQ Chapter Pages Resolver (MangaDex DataSaver/HQ + WeebCentral + MangaKatana + MangaPill)
export const getMangaPages = async (req, res) => {
  const { chapterId } = req.params;

  try {
    const data = await resolveChapterPages(chapterId);
    res.json(data);
  } catch (error) {
    console.error('[Media Controller Manga Pages Error]:', error.message);
    res.status(500).json({ error: 'Failed to load chapter pages.' });
  }
};

// 5b. Allowlisted / HMAC-signed image proxy for manga CDNs blocking cross-site ORB or missing Referer
export const getMangaImageProxy = async (req, res) => {
  const { u = '', p = 'mp', t = '' } = req.query;

  try {
    const { buffer, contentType } = await fetchProxiedMangaImage(String(u), String(p), String(t));
    res.setHeader('Content-Type', contentType || 'image/jpeg');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (error) {
    const code = error.statusCode || 502;
    res.status(code).json({ error: error.message || 'Failed to load manga page image.' });
  }
};

// 6. Get User Watchlist
export const getWatchlist = async (req, res) => {
  try {
    const [list] = await db.query(
      'SELECT id, external_media_id, media_type, title, poster_path, saved_at FROM user_watchlists WHERE user_id = ? ORDER BY saved_at DESC',
      [req.user.id]
    );
    const healedList = await healMangaWatchlistCovers(list);
    await enrichMediaQualityList(healedList);
    res.json(healedList);
  } catch (error) {
    console.error('[Watchlist GET Error]:', error);
    res.status(500).json({ error: 'Failed to retrieve watchlist.' });
  }
};

// 7. Add to User Watchlist
export const addToWatchlist = async (req, res) => {
  const { external_media_id, media_type, title, poster_path } = req.body;

  if (!external_media_id || !media_type || !title) {
    return res.status(400).json({ error: 'Missing watchlist details (id, type, title).' });
  }

  try {
    const safePoster = (media_type !== 'manga' || isValidCoverUrl(poster_path)) ? (poster_path || null) : null;
    await db.query(
      'INSERT INTO user_watchlists (user_id, external_media_id, media_type, title, poster_path) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title = title',
      [req.user.id, external_media_id, media_type, title, safePoster]
    );

    res.status(201).json({ message: 'Added to watchlist.' });
  } catch (error) {
    console.error('[Watchlist POST Error]:', error);
    res.status(500).json({ error: 'Failed to update watchlist.' });
  }
};

// 8. Remove from Watchlist
export const removeFromWatchlist = async (req, res) => {
  const { id } = req.params; // watchlist item ID or media ID

  try {
    // Support removing by watchlist ID or external_media_id + user_id mapping
    await db.query(
      'DELETE FROM user_watchlists WHERE user_id = ? AND (id = ? OR external_media_id = ?)',
      [req.user.id, id, id]
    );
    res.json({ message: 'Removed from watchlist.' });
  } catch (error) {
    console.error('[Watchlist DELETE Error]:', error);
    res.status(500).json({ error: 'Failed to remove from watchlist.' });
  }
};

// ── Continue Watching Handlers ─────────────────────────────────────────────

// 8a. Get User Continue Watching
export const getContinueWatching = async (req, res) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0'
  });
  try {
    const [rows] = await db.query(
      `SELECT id, external_media_id, media_type, title, poster_path, backdrop_path,
              season_number, episode_number, episode_title,
              chapter_id, chapter_number, chapter_title,
              server_key, release_date, quality, progress_seconds, duration_seconds, last_watched_at, created_at
       FROM continue_watching
       WHERE user_id = ?
       ORDER BY last_watched_at DESC
       LIMIT 30`,
      [req.user.id]
    );

    const healedList = await healMangaWatchlistCovers(rows);
    await enrichMediaQualityList(healedList);
    res.json(healedList);
  } catch (error) {
    console.error('[Continue Watching GET Error]:', error);
    res.status(500).json({ error: 'Failed to retrieve continue watching items.' });
  }
};

// 8b. Save / Upsert Continue Watching
export const saveContinueWatching = async (req, res) => {
  const {
    external_media_id,
    media_type,
    title,
    poster_path,
    backdrop_path,
    season_number,
    episode_number,
    episode_title,
    chapter_id,
    chapter_number,
    chapter_title,
    server_key = 'vidfastpro',
    release_date = null,
    quality = null,
    progress_seconds = 0,
    duration_seconds = 0
  } = req.body;

  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0'
  });

  if (!external_media_id || !media_type || !title) {
    return res.status(400).json({ error: 'Missing required media details (external_media_id, media_type, title).' });
  }

  try {
    const safePoster = (media_type !== 'manga' || isValidCoverUrl(poster_path)) ? (poster_path || null) : null;
    const safeBackdrop = backdrop_path || null;

    const parsedSeason = season_number !== undefined && season_number !== null ? parseInt(season_number, 10) : null;
    const parsedEpisode = episode_number !== undefined && episode_number !== null ? parseInt(episode_number, 10) : null;
    const parsedProgress = parseInt(progress_seconds || '0', 10) || 0;
    const parsedDuration = parseInt(duration_seconds || '0', 10) || 0;
    const safeServerKey = server_key && typeof server_key === 'string' ? server_key.trim() : 'vidfastpro';
    const safeReleaseDate = release_date && typeof release_date === 'string' ? release_date.trim().slice(0, 32) : null;
    const safeQuality = (quality === 'HD' || quality === 'CAM') ? quality : null;

    await db.query(
      `INSERT INTO continue_watching (
        user_id, external_media_id, media_type, title, poster_path, backdrop_path,
        season_number, episode_number, episode_title,
        chapter_id, chapter_number, chapter_title,
        server_key, release_date, quality, progress_seconds, duration_seconds, last_watched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        title = VALUES(title),
        poster_path = COALESCE(VALUES(poster_path), poster_path),
        backdrop_path = COALESCE(VALUES(backdrop_path), backdrop_path),
        season_number = COALESCE(VALUES(season_number), season_number),
        episode_number = COALESCE(VALUES(episode_number), episode_number),
        episode_title = COALESCE(VALUES(episode_title), episode_title),
        chapter_id = COALESCE(VALUES(chapter_id), chapter_id),
        chapter_number = COALESCE(VALUES(chapter_number), chapter_number),
        chapter_title = COALESCE(VALUES(chapter_title), chapter_title),
        server_key = COALESCE(VALUES(server_key), server_key),
        release_date = COALESCE(VALUES(release_date), release_date),
        quality = COALESCE(VALUES(quality), quality),
        progress_seconds = CASE WHEN VALUES(progress_seconds) > 0 THEN VALUES(progress_seconds) ELSE progress_seconds END,
        duration_seconds = CASE WHEN VALUES(duration_seconds) > 0 THEN VALUES(duration_seconds) ELSE duration_seconds END,
        last_watched_at = NOW()`,
      [
        req.user.id,
        String(external_media_id),
        media_type,
        title,
        safePoster,
        safeBackdrop,
        parsedSeason,
        parsedEpisode,
        episode_title || null,
        chapter_id ? String(chapter_id) : null,
        chapter_number ? String(chapter_number) : null,
        chapter_title || null,
        safeServerKey,
        safeReleaseDate,
        safeQuality,
        parsedProgress,
        parsedDuration
      ]
    );

    res.status(200).json({ message: 'Continue watching state saved successfully.' });
  } catch (error) {
    console.error('[Continue Watching POST Error]:', error);
    res.status(500).json({ error: 'Failed to record continue watching progress.' });
  }
};

// 8c. Remove / Delete from Continue Watching (Individual or Category / All)
export const removeContinueWatching = async (req, res) => {
  const { id } = req.params;
  const { media_type, external_id, row_id } = req.query;

  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0'
  });

  try {
    if (id === 'all') {
      let result;
      if (media_type && media_type !== 'all') {
        [result] = await db.query(
          'DELETE FROM continue_watching WHERE user_id = ? AND media_type = ?',
          [req.user.id, media_type]
        );
      } else {
        [result] = await db.query(
          'DELETE FROM continue_watching WHERE user_id = ?',
          [req.user.id]
        );
      }
      return res.json({ message: 'Cleared continue watching items successfully.', deleted: result?.affectedRows ?? 0 });
    }

    const candidates = [external_id, id].filter((v) => typeof v === 'string' && v.trim() !== '').map((v) => v.trim());
    const uniqueExtIds = Array.from(new Set(candidates));
    const numericRowId = /^\d+$/.test(String(row_id || '').trim())
      ? parseInt(String(row_id).trim(), 10)
      : (/^\d+$/.test(String(id || '').trim()) ? parseInt(String(id).trim(), 10) : null);

    const clauses = [];
    const params = [req.user.id];

    if (numericRowId !== null) {
      clauses.push('id = ?');
      params.push(numericRowId);
    }

    if (uniqueExtIds.length > 0) {
      const placeholders = uniqueExtIds.map(() => 'external_media_id = ?').join(' OR ');
      if (media_type) {
        clauses.push(`((${placeholders}) AND media_type = ?)`);
        params.push(...uniqueExtIds, media_type);
      } else {
        clauses.push(`(${placeholders})`);
        params.push(...uniqueExtIds);
      }
    }

    if (clauses.length === 0) {
      return res.json({ message: 'No matching item specified.', deleted: 0 });
    }

    const [result] = await db.query(
      `DELETE FROM continue_watching WHERE user_id = ? AND (${clauses.join(' OR ')})`,
      params
    );

    res.json({ message: 'Removed from continue watching.', deleted: result?.affectedRows ?? 0 });
  } catch (error) {
    console.error('[Continue Watching DELETE Error]:', error);
    res.status(500).json({ error: 'Failed to remove from continue watching.' });
  }
};

// 8d. Bulk Sync Continue Watching (e.g. on user login/register)
export const syncContinueWatching = async (req, res) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0'
  });
  const { items } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.json({ message: 'No items to sync.' });
  }

  try {
    for (const item of items) {
      if (!item.external_media_id || !item.media_type || !item.title) continue;
      const safePoster = (item.media_type !== 'manga' || isValidCoverUrl(item.poster_path)) ? (item.poster_path || null) : null;
      const safeServerKey = item.server_key && typeof item.server_key === 'string' ? item.server_key.trim() : 'vidfastpro';
      const safeReleaseDate = item.release_date && typeof item.release_date === 'string' ? item.release_date.trim().slice(0, 32) : null;
      const safeQuality = (item.quality === 'HD' || item.quality === 'CAM') ? item.quality : null;
      await db.query(
        `INSERT INTO continue_watching (
          user_id, external_media_id, media_type, title, poster_path, backdrop_path,
          season_number, episode_number, episode_title,
          chapter_id, chapter_number, chapter_title,
          server_key, release_date, quality, progress_seconds, duration_seconds, last_watched_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
          title = VALUES(title),
          poster_path = COALESCE(VALUES(poster_path), poster_path),
          backdrop_path = COALESCE(VALUES(backdrop_path), backdrop_path),
          season_number = COALESCE(VALUES(season_number), season_number),
          episode_number = COALESCE(VALUES(episode_number), episode_number),
          episode_title = COALESCE(VALUES(episode_title), episode_title),
          chapter_id = COALESCE(VALUES(chapter_id), chapter_id),
          chapter_number = COALESCE(VALUES(chapter_number), chapter_number),
          chapter_title = COALESCE(VALUES(chapter_title), chapter_title),
          server_key = COALESCE(VALUES(server_key), server_key),
          release_date = COALESCE(VALUES(release_date), release_date),
          quality = COALESCE(VALUES(quality), quality),
          progress_seconds = CASE WHEN VALUES(progress_seconds) > 0 THEN VALUES(progress_seconds) ELSE progress_seconds END,
          duration_seconds = CASE WHEN VALUES(duration_seconds) > 0 THEN VALUES(duration_seconds) ELSE duration_seconds END,
          last_watched_at = NOW()`,
        [
          req.user.id,
          String(item.external_media_id),
          item.media_type,
          item.title,
          safePoster,
          item.backdrop_path || null,
          item.season_number ? parseInt(item.season_number, 10) : null,
          item.episode_number ? parseInt(item.episode_number, 10) : null,
          item.episode_title || null,
          item.chapter_id ? String(item.chapter_id) : null,
          item.chapter_number ? String(item.chapter_number) : null,
          item.chapter_title || null,
          safeServerKey,
          safeReleaseDate,
          safeQuality,
          item.progress_seconds ? parseInt(item.progress_seconds, 10) : 0,
          item.duration_seconds ? parseInt(item.duration_seconds, 10) : 0
        ]
      );
    }
    res.json({ message: 'Continue watching items synchronized.' });
  } catch (error) {
    console.error('[Continue Watching Sync Error]:', error);
    res.status(500).json({ error: 'Failed to synchronize continue watching.' });
  }
};

// 7. Get Deep Catalog Pagination
export const getCatalog = async (req, res) => {
  const { category, type } = req.params;
  const page = parseInt(req.query.page || '1', 10);
  
  try {
    let results = [];
    const mapMovie = m => ({
      id: m.id.toString(),
      title: m.title,
      overview: m.overview,
      poster_path: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : (m.backdrop_path ? `https://image.tmdb.org/t/p/w500${m.backdrop_path}` : null),
      release_date: m.release_date || '',
      vote_average: m.vote_average,
      media_type: 'movie'
    });

    const mapTv = t => ({
      id: t.id.toString(),
      title: t.name,
      overview: t.overview,
      poster_path: t.poster_path ? `https://image.tmdb.org/t/p/w500${t.poster_path}` : (t.backdrop_path ? `https://image.tmdb.org/t/p/w500${t.backdrop_path}` : null),
      release_date: t.first_air_date || '',
      vote_average: t.vote_average,
      media_type: 'tv'
    });

    const mapAnime = item => ({
      id: item.mal_id.toString(),
      title: item.title_english || item.title,
      overview: item.synopsis,
      poster_path: item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || null,
      release_date: item.aired?.string || '',
      vote_average: item.score,
      media_type: 'anime',
      broadcast: item.broadcast?.string || null
    });

    if (type === 'anime') {
      const year = req.query.year && !isNaN(parseInt(req.query.year, 10)) ? parseInt(req.query.year, 10) : null;
      const liveAnime = await fetchLiveAniListAnimePage({
        category: category || 'trending',
        page,
        perPage: 24,
        year
      });

      if (liveAnime && liveAnime.length > 0) {
        results = liveAnime;
      } else if (isTmdbConfigured()) {
        // Fallback to modern TMDB discover (NEVER Doraemon / Chibi Maruko-chan / Kids 10762!)
        const todayObj = new Date();
        const today = todayObj.toISOString().split('T')[0];
        const nextMonth = new Date(todayObj.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const lastMonth = new Date(todayObj.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const twoYearsAgo = new Date(todayObj.getTime() - 2 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        let endpoint = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${twoYearsAgo}&vote_count.gte=15&sort_by=popularity.desc&page=${page}`;
        if (category === 'ongoing') {
          endpoint = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${twoYearsAgo}&air_date.gte=${lastMonth}&air_date.lte=${nextMonth}&sort_by=popularity.desc&page=${page}`;
        } else if (category === 'upcoming') {
          endpoint = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${today}&sort_by=first_air_date.asc&page=${page}`;
        } else if (category === 'schedule') {
          endpoint = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_original_language=ja&with_genres=16&without_genres=10762&first_air_date.gte=${twoYearsAgo}&air_date.gte=${today}&air_date.lte=${nextMonth}&sort_by=popularity.desc&page=${page}`;
        }
        if (year) endpoint += `&first_air_date_year=${year}`;
        const tmdbRes = await axios.get(endpoint);
        const EVERGREEN_KIDS_IDS = new Set(['65733', '57775', '30983', '46260', '65930', '60572']);
        results = (tmdbRes.data.results || [])
          .filter(item => isAnimeItem(item) && !EVERGREEN_KIDS_IDS.has(String(item.id)) && !(item.genre_ids || []).includes(10762))
          .map(item => ({ ...mapTv(item), media_type: 'anime' }));
      }
    }
    else if ((type === 'movie' || type === 'tv') && isTmdbConfigured()) {
      let endpoint = '';
      const todayObj = new Date();
      const today = todayObj.toISOString().split('T')[0];
      const tomorrow = new Date(todayObj.getTime() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const lastMonth = new Date(todayObj.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const nextMonth = new Date(todayObj.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const sixMonthsAgo = new Date(todayObj.getTime() - 180 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const fiveYearsAgo = new Date(todayObj.getTime() - 5 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const year = req.query.year && !isNaN(parseInt(req.query.year, 10)) ? parseInt(req.query.year, 10) : null;

      {
        // Trending: uses daily trending API for freshest data
        if (category === 'trending') endpoint = `${TMDB_BASE_URL}/trending/${type}/day?api_key=${TMDB_API_KEY}&page=${page}`;
        // Ongoing TV: modern scripted series airing new episodes now
        else if (category === 'ongoing' && type === 'tv') endpoint = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&without_genres=${TV_EXCLUDED_GENRES}&air_date.gte=${lastMonth}&air_date.lte=${nextMonth}&first_air_date.gte=${fiveYearsAgo}&vote_count.gte=15&sort_by=popularity.desc&page=${page}`;
        // Ongoing movies = now_playing (in theaters)
        else if (category === 'ongoing' && type === 'movie') endpoint = `${TMDB_BASE_URL}/movie/now_playing?api_key=${TMDB_API_KEY}&page=${page}`;
        // Upcoming movies
        else if (category === 'upcoming' && type === 'movie') endpoint = `${TMDB_BASE_URL}/movie/upcoming?api_key=${TMDB_API_KEY}&page=${page}`;
        // Upcoming TV: scripted series premiering tomorrow or later
        else if (category === 'upcoming' && type === 'tv') endpoint = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&without_genres=${TV_EXCLUDED_GENRES}&first_air_date.gte=${tomorrow}&sort_by=popularity.desc&page=${page}`;
        // Schedule = airing today
        else if (category === 'schedule' && type === 'tv') endpoint = `${TMDB_BASE_URL}/tv/airing_today?api_key=${TMDB_API_KEY}&page=${page}`;
        // Latest TV = recently premiered scripted series (distinct from Ongoing!)
        else if (category === 'latest' && type === 'tv') endpoint = `${TMDB_BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&without_genres=${TV_EXCLUDED_GENRES}&first_air_date.gte=${sixMonthsAgo}&first_air_date.lte=${today}&vote_count.gte=10&sort_by=first_air_date.desc&page=${page}`;
        // Latest movies = now playing
        else if (category === 'latest') endpoint = `${TMDB_BASE_URL}/movie/now_playing?api_key=${TMDB_API_KEY}&page=${page}`;
        else endpoint = `${TMDB_BASE_URL}/discover/${type}?api_key=${TMDB_API_KEY}${type === 'tv' ? `&without_genres=${TV_EXCLUDED_GENRES}` : ''}&sort_by=popularity.desc&page=${page}`;

        // Apply year filter if provided
        if (year && endpoint.includes('/discover/')) {
          if (type === 'movie') {
            endpoint += `&primary_release_year=${year}`;
          } else {
            endpoint += `&first_air_date_year=${year}`;
          }
        }
        
        const tmdbRes = await axios.get(endpoint);
        let rawResults = tmdbRes.data.results;
        
        // Post-filter by year if needed (for non-discover endpoints)
        if (year && !endpoint.includes('/discover/')) {
          rawResults = rawResults.filter(item => {
            const d = item.release_date || item.first_air_date || '';
            return d.startsWith(String(year));
          });
        }

        // Strictly exclude Japanese animation and talk/news/reality/soap/kids clutter from scripted TV catalog
        if (type === 'tv') {
          rawResults = rawResults.filter(isCleanScriptedTv);
        }

        results = type === 'movie'
          ? rawResults.map(mapMovie)
          : rawResults.map(t => {
              const mapped = mapTv(t);
              if (category === 'upcoming') mapped.broadcast = t.first_air_date ? `Premieres ${formatShortDate(t.first_air_date)}` : 'Upcoming Series';
              else if (category === 'latest') mapped.broadcast = t.first_air_date ? `New • ${formatShortDate(t.first_air_date)}` : 'New Premiere';
              else if (category === 'ongoing') mapped.broadcast = 'Airing Now';
              return mapped;
            });
      }
    } 
    else if (type === 'manga') {
      const yearParam = req.query.year && !isNaN(parseInt(req.query.year, 10)) ? parseInt(req.query.year, 10) : '';
      results = await fetchMangaFeedWithCovers({
        mode: category || 'trending',
        year: yearParam,
        page,
        dateMode: 'year'
      });
    } else if (type === 'music') {
      const musicItems = await getTrendingMusicDirect(24);
      results = musicItems.map(s => ({
        ...s,
        poster_path: s.image,
        vote_average: '9.0',
        media_type: 'music'
      }));
    }

    if (type !== 'manga' && type !== 'music') {
      await enrichMediaQualityList(results, type);
    }

    res.json({ results, page, category, type });
  } catch (err) {
    console.error(`Catalog fetch error for ${category}/${type}:`, err.message);
    res.status(500).json({ error: 'Failed to fetch catalog', results: [] });
  }
};

const personCreditsCache = new Map();

// 8. Get Cast / Crew / Creator Filmography & All Related Credits
export const getPersonCredits = async (req, res) => {
  const { source, personId } = req.params;
  const fallbackName = (req.query.name || '').trim();
  const cacheKey = `${source}:${personId}:${fallbackName.toLowerCase()}`;

  try {
    if (personCreditsCache.has(cacheKey)) {
      const cached = personCreditsCache.get(cacheKey);
      if (Date.now() - cached.timestamp < 10 * 60 * 1000) {
        return res.json(cached.data);
      }
    }

    let person = {
      id: personId,
      source,
      name: fallbackName || 'Cast & Crew',
      known_for_department: 'Artist',
      biography: '',
      birthday: '',
      place_of_birth: '',
      profile_path: null
    };
    let credits = [];

    if (source === 'tmdb' && isTmdbConfigured()) {
      let resolvedId = /^\d+$/.test(String(personId)) ? String(personId) : null;

      if (!resolvedId && fallbackName) {
        const searchRes = await axios.get(
          `${TMDB_BASE_URL}/search/person?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(fallbackName)}`,
          { timeout: 5000 }
        );
        const firstHit = searchRes.data?.results?.[0];
        if (firstHit?.id) resolvedId = String(firstHit.id);
      }

      if (resolvedId) {
        const pRes = await axios.get(
          `${TMDB_BASE_URL}/person/${resolvedId}?api_key=${TMDB_API_KEY}&append_to_response=combined_credits`,
          { timeout: 6500 }
        );
        const d = pRes.data;
        person = {
          id: String(d.id),
          source: 'tmdb',
          name: d.name || fallbackName || 'Cast & Crew',
          known_for_department: d.known_for_department || 'Acting',
          biography: d.biography || '',
          birthday: d.birthday || '',
          place_of_birth: d.place_of_birth || '',
          profile_path: d.profile_path ? `https://image.tmdb.org/t/p/w500${d.profile_path}` : null
        };

        const creditMap = new Map();
        const addCredit = (item, roleLabel) => {
          if (!item || (item.media_type !== 'movie' && item.media_type !== 'tv')) return;
          const mType = item.media_type === 'tv' && isAnimeItem(item) ? 'anime' : item.media_type;
          const key = `${mType}_${item.id}`;
          const existing = creditMap.get(key);
          if (existing) {
            if (roleLabel && !existing.roles.includes(roleLabel)) {
              existing.roles.push(roleLabel);
            }
            return;
          }
          creditMap.set(key, {
            id: String(item.id),
            title: item.title || item.name || 'Untitled',
            overview: item.overview || '',
            poster_path: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : (item.backdrop_path ? `https://image.tmdb.org/t/p/w500${item.backdrop_path}` : null),
            backdrop_path: item.backdrop_path ? `https://image.tmdb.org/t/p/w500${item.backdrop_path}` : null,
            release_date: item.release_date || item.first_air_date || '',
            vote_average: item.vote_average || 0,
            media_type: mType,
            popularity: item.popularity || 0,
            roles: roleLabel ? [roleLabel] : []
          });
        };

        (d.combined_credits?.cast || []).forEach(c => addCredit(c, c.character || 'Cast'));
        (d.combined_credits?.crew || []).forEach(cr => addCredit(cr, cr.job || cr.department || 'Crew'));

        credits = Array.from(creditMap.values())
          .map(entry => ({
            ...entry,
            credit_role: entry.roles.slice(0, 2).join(' • ')
          }))
          .sort((a, b) => {
            const posterScore = (b.poster_path ? 1 : 0) - (a.poster_path ? 1 : 0);
            if (posterScore !== 0) return posterScore;
            return (b.popularity || 0) - (a.popularity || 0);
          });
      }
    } else if (source === 'anilist_staff') {
      const alId = parseInt(personId, 10);
      if (!isNaN(alId)) {
        const query = `
          query ($id: Int) {
            Staff(id: $id) {
              id
              name { full native }
              image { large }
              description(asHtml: false)
              primaryOccupations
              staffMedia(page: 1, perPage: 30, sort: POPULARITY_DESC) {
                edges {
                  staffRole
                  node {
                    id
                    type
                    title { english romaji }
                    coverImage { extraLarge large }
                    bannerImage
                    seasonYear
                    averageScore
                    episodes
                    format
                    description(asHtml: false)
                  }
                }
              }
              characterMedia(page: 1, perPage: 30, sort: POPULARITY_DESC) {
                edges {
                  characterRole
                  characters { name { full } }
                  node {
                    id
                    type
                    title { english romaji }
                    coverImage { extraLarge large }
                    bannerImage
                    seasonYear
                    averageScore
                    episodes
                    format
                    description(asHtml: false)
                  }
                }
              }
            }
          }
        `;
        const alRes = await axios.post(
          'https://graphql.anilist.co',
          { query, variables: { id: alId } },
          { headers: { 'Content-Type': 'application/json' }, timeout: 6500 }
        );
        const s = alRes.data?.data?.Staff;
        if (s) {
          person = {
            id: String(s.id),
            source: 'anilist_staff',
            name: s.name?.full || fallbackName || 'Staff & Voice Actor',
            known_for_department: (s.primaryOccupations || []).join(', ') || 'Anime Staff',
            biography: s.description || '',
            birthday: '',
            place_of_birth: '',
            profile_path: s.image?.large || null
          };

          const mediaMap = new Map();
          const pushAlNode = (node, roleLabel) => {
            if (!node?.id) return;
            const isManga = node.type === 'MANGA';
            const mappedId = isManga ? String(node.id) : `al_${node.id}`;
            const mappedType = isManga ? 'manga' : 'anime';
            const key = `${mappedType}_${mappedId}`;
            const existing = mediaMap.get(key);
            if (existing) {
              if (roleLabel && !existing.roles.includes(roleLabel)) existing.roles.push(roleLabel);
              return;
            }
            mediaMap.set(key, {
              id: mappedId,
              title: node.title?.english || node.title?.romaji || 'Untitled',
              overview: node.description ? node.description.replace(/<[^>]*>/g, '') : '',
              poster_path: node.coverImage?.extraLarge || node.coverImage?.large || null,
              backdrop_path: node.bannerImage || node.coverImage?.large || null,
              release_date: node.seasonYear ? `${node.seasonYear}-01-01` : '',
              vote_average: node.averageScore ? (node.averageScore / 10).toFixed(1) : 8.0,
              media_type: mappedType,
              episodes: node.episodes || null,
              format: node.format || (isManga ? 'Manga' : 'Anime'),
              roles: roleLabel ? [roleLabel] : []
            });
          };

          (s.characterMedia?.edges || []).forEach(e => {
            const charNames = (e.characters || []).map(c => c?.name?.full).filter(Boolean).join(', ');
            pushAlNode(e.node, charNames ? `Voice: ${charNames}` : e.characterRole || 'Voice Actor');
          });
          (s.staffMedia?.edges || []).forEach(e => {
            pushAlNode(e.node, e.staffRole || 'Staff');
          });

          credits = Array.from(mediaMap.values()).map(entry => ({
            ...entry,
            credit_role: entry.roles.slice(0, 2).join(' • ')
          }));
        }
      }
    } else if (source === 'anilist_char') {
      const charId = parseInt(personId, 10);
      if (!isNaN(charId)) {
        const query = `
          query ($id: Int) {
            Character(id: $id) {
              id
              name { full native }
              image { large }
              description(asHtml: false)
              media(page: 1, perPage: 28, sort: POPULARITY_DESC) {
                edges {
                  characterRole
                  node {
                    id
                    type
                    title { english romaji }
                    coverImage { extraLarge large }
                    bannerImage
                    seasonYear
                    averageScore
                    episodes
                    format
                    description(asHtml: false)
                  }
                }
              }
            }
          }
        `;
        const alRes = await axios.post(
          'https://graphql.anilist.co',
          { query, variables: { id: charId } },
          { headers: { 'Content-Type': 'application/json' }, timeout: 6500 }
        );
        const c = alRes.data?.data?.Character;
        if (c) {
          person = {
            id: String(c.id),
            source: 'anilist_char',
            name: c.name?.full || fallbackName || 'Character',
            known_for_department: 'Featured Character',
            biography: c.description || '',
            birthday: '',
            place_of_birth: '',
            profile_path: c.image?.large || null
          };
          const seen = new Set();
          credits = (c.media?.edges || []).reduce((acc, e) => {
            const node = e.node;
            if (!node?.id) return acc;
            const isManga = node.type === 'MANGA';
            const mappedId = isManga ? String(node.id) : `al_${node.id}`;
            const mappedType = isManga ? 'manga' : 'anime';
            const key = `${mappedType}_${mappedId}`;
            if (seen.has(key)) return acc;
            seen.add(key);
            acc.push({
              id: mappedId,
              title: node.title?.english || node.title?.romaji || 'Untitled',
              overview: node.description ? node.description.replace(/<[^>]*>/g, '') : '',
              poster_path: node.coverImage?.extraLarge || node.coverImage?.large || null,
              backdrop_path: node.bannerImage || node.coverImage?.large || null,
              release_date: node.seasonYear ? `${node.seasonYear}-01-01` : '',
              vote_average: node.averageScore ? (node.averageScore / 10).toFixed(1) : 8.0,
              media_type: mappedType,
              episodes: node.episodes || null,
              format: node.format || (isManga ? 'Manga' : 'Anime'),
              credit_role: e.characterRole || 'Character'
            });
            return acc;
          }, []);
        }
      }
    } else if (source === 'mangadex') {
      const [authorInfoRes, authoredRes, artistRes] = await Promise.all([
        axios.get(`https://api.mangadex.org/author/${personId}`, { timeout: 5000 }).catch(() => null),
        axios.get(`https://api.mangadex.org/manga?authors[]=${personId}&limit=24&includes[]=cover_art&order[followedCount]=desc`, { timeout: 6000 }).catch(() => ({ data: { data: [] } })),
        axios.get(`https://api.mangadex.org/manga?artists[]=${personId}&limit=24&includes[]=cover_art&order[followedCount]=desc`, { timeout: 6000 }).catch(() => ({ data: { data: [] } }))
      ]);

      const aData = authorInfoRes?.data?.data;
      if (aData) {
        person = {
          id: aData.id,
          source: 'mangadex',
          name: aData.attributes?.name || fallbackName || 'Manga Creator',
          known_for_department: 'Author & Mangaka',
          biography: aData.attributes?.biography?.en || '',
          birthday: '',
          place_of_birth: '',
          profile_path: null
        };
      }

      const rawMap = new Map();
      [...(authoredRes.data?.data || []), ...(artistRes.data?.data || [])].forEach(item => {
        if (item?.id && !rawMap.has(item.id)) {
          rawMap.set(item.id, item);
        }
      });
      const rawManga = Array.from(rawMap.values());
      if (rawManga.length > 0) {
        await resolveMangaCovers(rawManga);
        credits = await formatMangaDexItems(rawManga, { dateMode: 'created' });
      }
    }

    if (source === 'tmdb' || source === 'anilist_staff' || source === 'anilist_char') {
      await enrichMediaQualityList(credits);
    }

    const payload = { person, credits };
    personCreditsCache.set(cacheKey, { data: payload, timestamp: Date.now() });
    res.json(payload);
  } catch (err) {
    console.error('[Media Controller Person Credits Error]:', err.message);
    res.status(500).json({
      error: 'Failed to load person filmography.',
      person: { id: personId, source, name: fallbackName || 'Cast & Crew', profile_path: null },
      credits: []
    });
  }
};

const animeCharactersCache = new Map();

// 9. Get Iconic & Live-Searchable Anime & Manga Character Avatars (AniList GraphQL Universal Engine)
export const getAnimeCharacters = async (req, res) => {
  const rawQ = (req.query.q || '').trim();
  const cacheKey = rawQ ? `search:${rawQ.toLowerCase()}` : 'popular_iconic';

  try {
    if (animeCharactersCache.has(cacheKey)) {
      const cached = animeCharactersCache.get(cacheKey);
      if (Date.now() - cached.timestamp < 30 * 60 * 1000) {
        return res.json(cached.data);
      }
    }

    if (!rawQ) {
      // Default: Top iconic favorite anime & manga characters across popular series
      const defaultQuery = `
        query {
          Page(page: 1, perPage: 40) {
            characters(sort: FAVOURITES_DESC) {
              id
              name { full native alternative userPreferred first last }
              favourites
              image { large medium }
              media(page: 1, perPage: 3, sort: POPULARITY_DESC) {
                nodes {
                  type
                  format
                  title { english romaji native }
                }
              }
            }
          }
        }
      `;
      const alRes = await axios.post(
        'https://graphql.anilist.co',
        { query: defaultQuery },
        { headers: { 'Content-Type': 'application/json' }, timeout: 8000 }
      );
      const rawChars = alRes.data?.data?.Page?.characters || [];
      const formatted = rawChars
        .filter((c) => {
          const imgUrl = c?.image?.large || c?.image?.medium || '';
          return Boolean(imgUrl && !imgUrl.includes('default.jpg'));
        })
        .map((c) => {
          const primaryMedia = c.media?.nodes?.[0];
          const series =
            primaryMedia?.title?.english ||
            primaryMedia?.title?.romaji ||
            'Anime';
          const fullName = c.name?.full || c.name?.userPreferred || 'Anime Character';
          const isManga = primaryMedia?.type === 'MANGA' || primaryMedia?.format === 'MANGA' || primaryMedia?.format === 'NOVEL';
          const formatTag = isManga ? 'Manga' : (primaryMedia?.format || 'Anime');
          return {
            id: `al-char-${c.id}`,
            name: fullName,
            series,
            format: formatTag,
            type: isManga ? 'manga' : 'anime',
            prompt: `${formatTag} character ${fullName} from ${series}, high quality studio portrait`,
            url: c.image.large || c.image.medium
          };
        });
      animeCharactersCache.set(cacheKey, { data: formatted, timestamp: Date.now() });
      return res.json(formatted);
    }

    // ── Universal Natural Language, Manga & Anime Character Resolution Engine ──
    // 1. Strip natural language query filler phrases (e.g. "anime characters from anime", "characters from", etc.)
    let cleaned = rawQ
      .replace(/[-_]/g, ' ')
      .replace(/\b(?:anime|manga|webtoon|manhwa|light\s*novel|series|show)\s+(?:characters?|avatars?|pics?|pictures?)\b/gi, ' ')
      .replace(/\b(?:characters?|avatars?|pics?|pictures?)\s+from\s+(?:anime|manga|webtoon|series)\b/gi, ' from ')
      .replace(/\b(?:characters?|avatars?|pics?|pictures?)\b/gi, ' ')
      .replace(/\bfrom\s+(?:anime|manga|webtoon|series)\b/gi, ' from ')
      .replace(/\s+/g, ' ')
      .trim();

    // 2. Separate character name query and series title query
    let charPart = null;
    let seriesPart = null;

    const splitMatch = cleaned.match(/^(.*?)\s+\b(?:from|in)\b\s+(.*?)$/i);
    if (splitMatch) {
      charPart = splitMatch[1].trim();
      seriesPart = splitMatch[2].trim();
    } else {
      charPart = cleaned;
      seriesPart = cleaned;
    }

    // 3. Prepare candidate media titles to search (covers both anime & manga titles)
    const mediaQueries = new Set();
    if (seriesPart) mediaQueries.add(seriesPart);
    if (cleaned) mediaQueries.add(cleaned);

    const cleanWords = cleaned.split(' ').filter(Boolean);
    if (cleanWords.length >= 3) {
      mediaQueries.add(cleanWords.slice(-3).join(' ')); // e.g. "ramparts of ice"
      mediaQueries.add(cleanWords.slice(-2).join(' '));
      mediaQueries.add(cleanWords.slice(0, 3).join(' '));
    } else if (cleanWords.length === 2) {
      mediaQueries.add(cleanWords[0]);
      mediaQueries.add(cleanWords[1]);
    }

    const validMediaQueries = Array.from(mediaQueries)
      .filter((q) => q && q.length >= 3 && !/^(?:anime|manga|characters?)$/i.test(q));

    // 4. Prepare candidate character names to search
    const charQueries = new Set();
    if (charPart) charQueries.add(charPart);
    charQueries.add(cleaned);

    if (charPart) {
      const tokens = charPart.split(' ').filter((w) => w.length >= 2);
      tokens.forEach((t) => charQueries.add(t));
    }

    // Transliteration & alias helper (e.g. yota <-> youta, koyun <-> koyuki, sato <-> satou, gojo <-> gojou)
    const addVariants = (str) => {
      if (!str) return;
      const s = str.toLowerCase();
      if (/\byota\b/.test(s)) charQueries.add(s.replace(/\byota\b/g, 'youta'));
      if (/\byouta\b/.test(s)) charQueries.add(s.replace(/\byouta\b/g, 'yota'));
      if (/\bkoyun\b/.test(s)) {
        charQueries.add('koyuki');
        charQueries.add('koyuki hikawa');
      }
      if (/\bsato\b/.test(s)) charQueries.add(s.replace(/\bsato\b/g, 'satou'));
      if (/\bsatou\b/.test(s)) charQueries.add(s.replace(/\bsatou\b/g, 'sato'));
      if (/\bgojo\b/.test(s)) charQueries.add(s.replace(/\bgojo\b/g, 'gojou'));
      if (/\bgojou\b/.test(s)) charQueries.add(s.replace(/\bgojou\b/g, 'gojo'));
      if (/\byuji\b/.test(s)) charQueries.add(s.replace(/\byuji\b/g, 'yuuji'));
      if (/\byuuji\b/.test(s)) charQueries.add(s.replace(/\byuuji\b/g, 'yuji'));
      if (/\bryota\b/.test(s)) charQueries.add(s.replace(/\bryota\b/g, 'ryouta'));
      if (/\bryouta\b/.test(s)) charQueries.add(s.replace(/\bryouta\b/g, 'ryota'));
      if (/\bshota\b/.test(s)) charQueries.add(s.replace(/\bshota\b/g, 'shouta'));
      if (/\bshouta\b/.test(s)) charQueries.add(s.replace(/\bshouta\b/g, 'shota'));
      if (/\bkota\b/.test(s)) charQueries.add(s.replace(/\bkota\b/g, 'kouta'));
      if (/\bkouta\b/.test(s)) charQueries.add(s.replace(/\bkouta\b/g, 'kota'));
      if (/\bsota\b/.test(s)) charQueries.add(s.replace(/\bsota\b/g, 'souta'));
      if (/\bsouta\b/.test(s)) charQueries.add(s.replace(/\bsouta\b/g, 'sota'));
    };
    Array.from(charQueries).forEach(addVariants);

    const validCharQueries = Array.from(charQueries)
      .filter((q) => q && q.length >= 2 && !/^(?:anime|manga|characters?)$/i.test(q));

    const mQ1 = validMediaQueries[0] || cleaned;
    const mQ2 = validMediaQueries[1] || '';
    const cQ1 = validCharQueries[0] || cleaned;
    const cQ2 = validCharQueries[1] || '';
    const cQ3 = validCharQueries[2] || '';

    const gqlQuery = `
      query (
        $mQ1: String, $hasMQ1: Boolean!,
        $mQ2: String, $hasMQ2: Boolean!,
        $cQ1: String, $hasCQ1: Boolean!,
        $cQ2: String, $hasCQ2: Boolean!,
        $cQ3: String, $hasCQ3: Boolean!
      ) {
        mediaList1: Page(page: 1, perPage: 8) @include(if: $hasMQ1) {
          media(search: $mQ1, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
            id
            type
            format
            title { english romaji native userPreferred }
            synonyms
            characters(page: 1, perPage: 25, sort: [ROLE, FAVOURITES_DESC]) {
              nodes {
                id
                name { full native alternative userPreferred first last }
                image { large medium }
                favourites
              }
            }
          }
        }
        mediaList2: Page(page: 1, perPage: 6) @include(if: $hasMQ2) {
          media(search: $mQ2, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
            id
            type
            format
            title { english romaji native userPreferred }
            synonyms
            characters(page: 1, perPage: 20, sort: [ROLE, FAVOURITES_DESC]) {
              nodes {
                id
                name { full native alternative userPreferred first last }
                image { large medium }
                favourites
              }
            }
          }
        }
        charList1: Page(page: 1, perPage: 50) @include(if: $hasCQ1) {
          characters(search: $cQ1, sort: [SEARCH_MATCH, FAVOURITES_DESC]) {
            id
            name { full native alternative userPreferred first last }
            favourites
            image { large medium }
            media(page: 1, perPage: 4, sort: POPULARITY_DESC) {
              nodes {
                type
                format
                title { english romaji native }
              }
            }
          }
        }
        charList2: Page(page: 1, perPage: 40) @include(if: $hasCQ2) {
          characters(search: $cQ2, sort: [SEARCH_MATCH, FAVOURITES_DESC]) {
            id
            name { full native alternative userPreferred first last }
            favourites
            image { large medium }
            media(page: 1, perPage: 3, sort: POPULARITY_DESC) {
              nodes {
                type
                format
                title { english romaji native }
              }
            }
          }
        }
        charList3: Page(page: 1, perPage: 30) @include(if: $hasCQ3) {
          characters(search: $cQ3, sort: [SEARCH_MATCH, FAVOURITES_DESC]) {
            id
            name { full native alternative userPreferred first last }
            favourites
            image { large medium }
            media(page: 1, perPage: 3, sort: POPULARITY_DESC) {
              nodes {
                type
                format
                title { english romaji native }
              }
            }
          }
        }
      }
    `;

    const variables = {
      mQ1,
      hasMQ1: Boolean(mQ1),
      mQ2,
      hasMQ2: Boolean(mQ2 && mQ2 !== mQ1),
      cQ1,
      hasCQ1: Boolean(cQ1),
      cQ2,
      hasCQ2: Boolean(cQ2 && cQ2 !== cQ1),
      cQ3,
      hasCQ3: Boolean(cQ3 && cQ3 !== cQ1 && cQ3 !== cQ2)
    };

    const alRes = await axios.post(
      'https://graphql.anilist.co',
      { query: gqlQuery, variables },
      { headers: { 'Content-Type': 'application/json' }, timeout: 9000 }
    );

    const seen = new Set();
    const formatted = [];

    const allTokens = Array.from(
      new Set([
        ...cleaned.toLowerCase().split(' ').filter((w) => w.length >= 2),
        ...validCharQueries.map((s) => s.toLowerCase()),
        ...validMediaQueries.map((s) => s.toLowerCase())
      ])
    );

    const registerChar = (c, seriesName = null, mediaType = 'Anime', mediaFormat = 'TV', baseWeight = 0) => {
      if (!c || seen.has(c.id)) return;
      const imgUrl = c.image?.large || c.image?.medium || '';
      if (!imgUrl || imgUrl.includes('default.jpg')) return;
      seen.add(c.id);

      const fullName = c.name?.full || c.name?.userPreferred || 'Anime Character';
      const first = (c.name?.first || '').trim();
      const last = (c.name?.last || '').trim();
      const altNames = Array.isArray(c.name?.alternative) ? c.name.alternative : [];
      const allNamesStr = `${fullName} ${first} ${last} ${altNames.join(' ')}`.toLowerCase();

      const mediaNodes = c.media?.nodes || [];
      const mediaTitles = [
        seriesName,
        ...mediaNodes.map((m) => m.title?.english),
        ...mediaNodes.map((m) => m.title?.romaji)
      ].filter(Boolean);
      const mediaStr = mediaTitles.join(' ').toLowerCase();

      // Determine series title, whether it's Manga or Anime, and human format
      const displaySeries = seriesName || mediaTitles[0] || 'Anime';
      const isManga =
        mediaType === 'MANGA' ||
        mediaFormat === 'MANGA' ||
        mediaFormat === 'NOVEL' ||
        mediaFormat === 'ONE_SHOT' ||
        mediaNodes.some((n) => n.type === 'MANGA' || n.format === 'MANGA' || n.format === 'NOVEL');

      const displayFormat = isManga ? 'Manga' : (mediaFormat || mediaNodes[0]?.format || 'Anime');
      const categoryTag = isManga ? 'manga' : 'anime';

      // Scoring
      let score = baseWeight;

      const lowerFull = fullName.toLowerCase();
      const lowerFirst = first.toLowerCase();
      const lowerLast = last.toLowerCase();

      // Exact query match boost (character name, alias or alternative e.g. "Grid", "Greed", "Sung Jin-Woo")
      const lowerRawQ = rawQ.toLowerCase();
      if (lowerFull === lowerRawQ || altNames.some((a) => String(a).toLowerCase() === lowerRawQ)) {
        score += 500;
      } else if (lowerFull.includes(lowerRawQ) || altNames.some((a) => String(a).toLowerCase().includes(lowerRawQ))) {
        score += 250;
      }

      // Exact token matches
      for (const tok of allTokens) {
        if (tok.length < 2) continue;
        if (lowerFull === tok || lowerFirst === tok || lowerLast === tok) {
          score += 260;
        } else if (altNames.some((a) => a.toLowerCase() === tok)) {
          score += 240;
        } else if (allNamesStr.includes(tok)) {
          score += 70;
        }
        if (mediaStr.includes(tok)) {
          score += 50;
        }
      }

      // Direct series matching boost
      if (seriesPart && mediaStr.includes(seriesPart.toLowerCase())) {
        score += 180;
      }

      // Popularity bonus
      score += Math.min(Math.floor((c.favourites || 0) / 25), 45);

      formatted.push({
        id: `al-char-${c.id}`,
        name: fullName,
        series: displaySeries,
        format: displayFormat,
        type: categoryTag,
        prompt: `${displayFormat} character ${fullName} from ${displaySeries}, high quality artwork portrait`,
        url: imgUrl,
        score
      });
    };

    // 1. Ingest media list 1 (both anime & manga)
    (alRes.data?.data?.mediaList1?.media || []).forEach((m) => {
      const seriesTitle = m.title?.english || m.title?.romaji || 'Anime';
      (m.characters?.nodes || []).forEach((c, idx) => {
        registerChar(c, seriesTitle, m.type, m.format, 130 - Math.min(idx * 2, 40));
      });
    });

    // 2. Ingest media list 2
    (alRes.data?.data?.mediaList2?.media || []).forEach((m) => {
      const seriesTitle = m.title?.english || m.title?.romaji || 'Anime';
      (m.characters?.nodes || []).forEach((c, idx) => {
        registerChar(c, seriesTitle, m.type, m.format, 100 - Math.min(idx * 2, 40));
      });
    });

    // 3. Ingest character lists
    (alRes.data?.data?.charList1?.characters || []).forEach((c) => registerChar(c, null, 'Anime', 'TV', 70));
    (alRes.data?.data?.charList2?.characters || []).forEach((c) => registerChar(c, null, 'Anime', 'TV', 50));
    (alRes.data?.data?.charList3?.characters || []).forEach((c) => registerChar(c, null, 'Anime', 'TV', 40));

    // Sort by calculated relevance score descending
    formatted.sort((a, b) => b.score - a.score);

    // Provide up to top 80 rich character results
    const topResults = formatted.slice(0, 80);

    animeCharactersCache.set(cacheKey, { data: topResults, timestamp: Date.now() });
    res.json(topResults);
  } catch (err) {
    console.warn('[Media Controller Anime Characters Error]:', err.message);
    res.json([]);
  }
};

let whatsappEmojisDataset = null;
const loadWhatsAppEmojis = () => {
  if (whatsappEmojisDataset) return whatsappEmojisDataset;
  try {
    const filePath = path.join(__dirname, '..', 'data', 'whatsapp_emojis.json');
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      whatsappEmojisDataset = JSON.parse(raw);
    } else {
      const cwdPath = path.join(process.cwd(), 'server', 'data', 'whatsapp_emojis.json');
      const raw = fs.readFileSync(cwdPath, 'utf8');
      whatsappEmojisDataset = JSON.parse(raw);
    }
  } catch (err) {
    console.warn('[Media Controller Emoji Load Error]:', err.message);
    whatsappEmojisDataset = [];
  }
  return whatsappEmojisDataset || [];
};

// 10. Get WhatsApp / Apple 3D Emojis with live search, categories, and keywords
export const getWhatsAppEmojis = async (req, res) => {
  const q = (req.query.q || '').trim().toLowerCase();
  const category = (req.query.category || '').trim();
  const limit = Math.min(parseInt(req.query.limit || '60', 10), 120);
  const page = Math.max(parseInt(req.query.page || '1', 10), 1);

  const all = loadWhatsAppEmojis();
  if (!all || all.length === 0) {
    return res.json([]);
  }

  let filtered = all;

  if (category && category.toLowerCase() !== 'all') {
    filtered = filtered.filter(
      (e) => e.category && e.category.toLowerCase() === category.toLowerCase()
    );
  }

  if (q) {
    const scored = [];
    for (const item of filtered) {
      let score = 0;
      const lowerName = item.name.toLowerCase();
      const lowerShort = item.short_name.toLowerCase();

      if (lowerShort === q || lowerName === q) {
        score += 100;
      } else if (item.keywords && item.keywords.includes(q)) {
        score += 90;
      } else if (lowerShort.startsWith(q)) {
        score += 70;
      } else if (lowerName.startsWith(q)) {
        score += 55;
      } else if (item.keywords && item.keywords.some((k) => k.startsWith(q))) {
        score += 45;
      } else if (lowerShort.includes(q) || lowerName.includes(q)) {
        score += 25;
      } else if (item.keywords && item.keywords.some((k) => k.includes(q))) {
        score += 15;
      }

      // Prioritize smileys, people, and characters for avatar discovery
      if (score > 0 && (item.category === 'Smileys & Emotion' || item.category === 'People & Body')) {
        score += 12;
      }

      if (score > 0) {
        scored.push({ item, score });
      }
    }

    scored.sort((a, b) => b.score - a.score || (a.item.sort_order - b.item.sort_order));
    filtered = scored.map((s) => s.item);
  }

  const offset = (page - 1) * limit;
  const sliced = filtered.slice(offset, offset + limit);

  const EMOJI_CDN = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple/img/apple/64';
  const result = sliced.map((e) => ({
    id: e.id,
    name: e.name,
    short_name: e.short_name,
    category: e.category,
    prompt: `3D glossy WhatsApp Apple-style ${e.name} emoji sticker avatar`,
    url: `${EMOJI_CDN}/${e.image}`
  }));

  res.json(result);
};

// 11. Intelligent Multi-Tier AI Avatar Generation with Smart Fallbacks
export const generateAiAvatar = async (req, res) => {
  const { prompt, style = 'anime' } = req.body;
  const rawPrompt = (prompt || '').trim();

  if (!rawPrompt) {
    return res.status(400).json({ error: 'Prompt is required to generate an avatar' });
  }

  try {
    const isAnime = style === 'anime';

    // 1. Enhanced prompt engineering
    const enhancedPrompt = isAnime
      ? `masterpiece anime portrait avatar of ${rawPrompt}, vibrant colors, sharp focus, detailed anime face and expressive eyes, ufotable studio ghibli anime key visual, clean dark background, 8k resolution, centered avatar icon`
      : `high resolution 3D glossy ${rawPrompt} Apple WhatsApp style emoji reaction sticker, 3D smooth plastic render, vibrant colors, studio rim lighting, centered avatar icon on clean dark background`;

    const seed = Math.floor(Math.random() * 1000000);
    const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(enhancedPrompt)}?width=384&height=384&nologo=true&seed=${seed}`;

    // 2. Attempt real AI diffusion generation via Pollinations
    try {
      const pollRes = await axios.get(pollinationsUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        responseType: 'arraybuffer',
        timeout: 11000
      });

      const contentType = pollRes.headers['content-type'] || '';
      if (pollRes.status === 200 && contentType.startsWith('image/')) {
        const base64Img = `data:${contentType};base64,${Buffer.from(pollRes.data).toString('base64')}`;
        return res.json({
          url: base64Img,
          prompt: rawPrompt,
          style,
          engine: 'ai-diffusion'
        });
      }
    } catch (pollErr) {
      console.warn('[AI Avatar Generator] Diffusion timed out or rate-limited:', pollErr.message);
    }

    // 3. Smart High-Quality Fallback (Style-specific)
    if (isAnime) {
      // Look up character from AniList if prompt mentions a real character or series
      const cleanName = rawPrompt
        .replace(/anime|character|portrait|avatar|style|face|boy|girl|man|woman|art/gi, '')
        .trim();

      if (cleanName.length >= 2) {
        try {
          const charSearchRes = await axios.post(
            'https://graphql.anilist.co',
            {
              query: `
                query ($search: String) {
                  Page(page: 1, perPage: 4) {
                    characters(search: $search, sort: [SEARCH_MATCH, FAVOURITES_DESC]) {
                      id
                      name { full userPreferred }
                      image { large medium }
                      media(page: 1, perPage: 1) {
                        nodes { title { english romaji } }
                      }
                    }
                  }
                }
              `,
              variables: { search: cleanName }
            },
            { headers: { 'Content-Type': 'application/json' }, timeout: 4500 }
          );

          const matchedChar = charSearchRes.data?.data?.Page?.characters?.[0];
          const charImg = matchedChar?.image?.large || matchedChar?.image?.medium;
          if (charImg && !charImg.includes('default.jpg')) {
            const seriesName = matchedChar.media?.nodes?.[0]?.title?.english || matchedChar.media?.nodes?.[0]?.title?.romaji || 'Anime';
            return res.json({
              url: charImg,
              prompt: rawPrompt,
              style,
              name: matchedChar.name?.full || matchedChar.name?.userPreferred,
              series: seriesName,
              engine: 'anilist-smart-match'
            });
          }
        } catch (charErr) {
          // ignore and proceed to vector fallback
        }
      }

      // Elegant anime vector portrait fallback (Lorelei style, authentic anime/manga)
      const loreleiUrl = `https://api.dicebear.com/7.x/lorelei/svg?seed=${encodeURIComponent(rawPrompt)}`;
      return res.json({
        url: loreleiUrl,
        prompt: rawPrompt,
        style,
        engine: 'anime-vector-portrait'
      });
    } else {
      // Emoji style smart fallback: match with WhatsApp/Apple 3D emoji collection
      const emojis = loadWhatsAppEmojis();
      const lowerPrompt = rawPrompt.toLowerCase();
      const words = lowerPrompt.split(/\s+/).filter(Boolean);

      let bestMatch = null;
      let highestScore = 0;

      for (const item of emojis) {
        let score = 0;
        const lowerName = item.name.toLowerCase();
        const lowerShort = item.short_name.toLowerCase();
        const kws = (item.keywords || []).map((k) => k.toLowerCase());

        if (lowerName === lowerPrompt || lowerShort === lowerPrompt) score += 100;
        else if (words.some((w) => lowerName.includes(w) || lowerShort.includes(w))) score += 70;
        else if (words.some((w) => kws.includes(w))) score += 50;

        if (score > highestScore) {
          highestScore = score;
          bestMatch = item;
        }
      }

      if (bestMatch && highestScore >= 50) {
        return res.json({
          url: bestMatch.url,
          prompt: rawPrompt,
          style,
          engine: 'emoji-smart-match'
        });
      }

      // Clean Apple emoji CDN fallback
      const defaultEmoji = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple/img/apple/64/1f60e.png';
      return res.json({
        url: defaultEmoji,
        prompt: rawPrompt,
        style,
        engine: 'emoji-fallback'
      });
    }
  } catch (err) {
    console.error('[Generate AI Avatar Error]:', err.message);
    const fallback = style === 'anime'
      ? `https://api.dicebear.com/7.x/lorelei/svg?seed=${encodeURIComponent(prompt)}`
      : 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple/img/apple/64/1f60e.png';
    return res.json({ url: fallback, prompt, style, engine: 'fallback' });
  }
};
