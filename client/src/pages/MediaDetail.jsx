import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useMusic } from '../context/MusicContext';
import MediaGrid from '../components/MediaGrid';
import MangaReader from '../components/MangaReader';
import VideoPlayer from '../components/VideoPlayer';
import EmbedPlayer from '../components/EmbedPlayer';
import EqualizerBars from '../components/EqualizerBars';
import ConfirmModal from '../components/ConfirmModal';
import ServerSelector from '../components/ServerSelector';
import SolidSelect from '../components/SolidSelect';
import QualityBadge from '../components/QualityBadge';
import { getMediaQuality } from '../utils/mediaQuality';
import { recordContinueWatching, getSavedProgress } from '../utils/continueWatching';
import { getMangaReadHistory, markMangaChapterRead, isChapterMarkedRead, isChapterLastRead } from '../utils/mangaProgress';
import { formatMediaPoster, handlePosterError } from '../utils/posterFallback';
import { STREAMING_SERVERS, DEFAULT_SERVER_KEY, normalizeServerKey, supportsDirectAnimeId, getEmbedStreamUrl } from '../utils/streamingServers';
import { resolveDirectStream } from '../utils/streamResolver';
import { fetchClientAniListDetail, fetchClientAniListMangaDetail, buildSyntheticAnimeEpisodes } from '../utils/liveAnime';
import { Star, Heart, Tv, BookOpen, Loader2, Play, Users, Film, AlertTriangle, ShieldCheck, Layers, Clock, SkipForward, Pause, X, User, Server, RotateCcw, Zap, Globe, CheckCircle2, ArrowUpDown } from 'lucide-react';

function CastAvatarCard({ member, onSelect, gridMode = false }) {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = (member?.name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';

  const avatarSrc = member.person_avatar || member.profile_path;

  return (
    <button
      type="button"
      onClick={onSelect}
      title={`View all movies & series for ${member.name}`}
      className={`group p-2.5 sm:p-3 rounded-2xl border border-darkBorder bg-darkCard/55 hover:border-accentCyan/70 hover:bg-accentCyan/10 hover:shadow-[0_0_20px_rgba(var(--accent-cyan),0.25)] hover:-translate-y-1 text-center transition-all duration-300 flex flex-col items-center gap-2 cursor-pointer active:scale-95 ${
        gridMode ? 'w-full' : 'snap-start shrink-0 w-[108px] xs:w-[118px] sm:w-[136px]'
      }`}
    >
      {/* Avatar with animated orbital conic glint */}
      <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full p-[2px] flex items-center justify-center overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,rgba(var(--accent-cyan),0.95),rgba(var(--accent-purple),0.9),rgba(var(--accent-pink),0.85),rgba(var(--accent-cyan),0.95))] transition-opacity duration-300 animate-orbit-cw opacity-50 group-hover:opacity-100"
        />
        <div className="relative z-10 w-full h-full rounded-full overflow-hidden bg-darkBg border border-black/60 flex items-center justify-center">
          {avatarSrc && !imgFailed ? (
            <img
              src={avatarSrc}
              alt={member.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-accentCyan/25 via-accentPurple/25 to-accentPink/20 flex items-center justify-center">
              {initials ? (
                <span className="text-xs sm:text-sm font-black text-white font-outfit tracking-wider">
                  {initials}
                </span>
              ) : (
                <User className="w-5 h-5 text-accentCyan" />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Name & Character / Role */}
      <div className="w-full min-w-0 space-y-0.5">
        <p className="text-[11px] sm:text-xs font-bold text-white truncate group-hover:text-accentCyan transition-colors" title={member.name}>
          {member.name}
        </p>
        {member.character && (
          <p className="text-[9px] sm:text-[10px] font-semibold text-accentCyan/85 truncate" title={member.character}>
            {member.character}
          </p>
        )}
        <span className="inline-block text-[8px] font-bold uppercase tracking-wider text-gray-400 group-hover:text-accentCyan transition-colors">
          Filmography &rarr;
        </span>
      </div>
    </button>
  );
}

const formatDuration = (mins, mediaType, episodesCount) => {
  const m = parseInt(mins, 10);
  if (!isNaN(m) && m > 0) {
    if (mediaType === 'movie') {
      const h = Math.floor(m / 60);
      const rem = m % 60;
      return h > 0 ? (rem > 0 ? `${h}h ${rem}m` : `${h}h`) : `${m}m`;
    }
    if (m >= 60 && mediaType !== 'anime') {
      const h = Math.floor(m / 60);
      const rem = m % 60;
      return `${h > 0 ? `${h}h ${rem}m` : `${m}m`} / ep`;
    }
    return `${m}m / ep`;
  }
  if (episodesCount) {
    return `${episodesCount} eps`;
  }
  return null;
};

export default function MediaDetail() {
  const { type, id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { playTrack } = useMusic();

  const urlSeason = searchParams.get('season');
  const urlEpisode = searchParams.get('episode');
  const urlPlay = searchParams.get('play');
  const urlChapter = searchParams.get('chapter');
  const urlServer = searchParams.get('server');
  const urlTime = searchParams.get('time');

  // Look up saved continue watching / reading progress
  const savedProgress = getSavedProgress(id, type);

  const [detail, setDetail] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [activeChapterId, setActiveChapterId] = useState(null);
  const [activeChapterTitle, setActiveChapterTitle] = useState('');
  const [mangaLang, setMangaLang] = useState('en');
  const [availableMangaLangs, setAvailableMangaLangs] = useState([{ code: 'en', label: 'English', isRaw: false }]);
  const [mangaOriginalLang, setMangaOriginalLang] = useState('ja');
  const [mangaChapterSource, setMangaChapterSource] = useState('');
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [chapterOrderDesc, setChapterOrderDesc] = useState(false);
  const [mangaHistory, setMangaHistory] = useState(() => getMangaReadHistory(id));

  useEffect(() => {
    setMangaHistory(getMangaReadHistory(id, detail?.mangadex_id));
  }, [id, type, detail?.mangadex_id]);

  const formatChapterHeading = (ch) => {
    if (!ch) return '';
    const num = ch.chapter ?? '';
    const rawTitle = String(ch.title || '').trim();
    const defaultNumTitle = `Chapter ${num}`;
    if (!rawTitle || rawTitle.toLowerCase() === defaultNumTitle.toLowerCase()) {
      return defaultNumTitle;
    }
    return `Chapter ${num}: ${rawTitle}`;
  };

  const openMangaChapter = (chId, explicitTitle = '', explicitLang = mangaLang) => {
    const chObj = chapters.find((c) => String(c.id) === String(chId));
    const heading = explicitTitle || (chObj ? formatChapterHeading(chObj) : activeChapterTitle);
    setActiveChapterId(chId);
    if (heading) setActiveChapterTitle(heading);
    if (chObj) {
      const updated = markMangaChapterRead(id, detail?.mangadex_id, chObj, explicitLang);
      setMangaHistory(updated);
    }
  };

  const loadMangaChapters = async ({
    sourceId,
    targetLang = 'en',
    detailObj = null,
    autoSelectTarget = null
  }) => {
    const meta = detailObj || detail;
    const effectiveSourceId = sourceId || meta?.mangadex_id || id;
    if (!effectiveSourceId) return [];

    setChaptersLoading(true);
    try {
      const alIdParam = String(id || '').startsWith('al_m_')
        ? String(id)
        : (meta?.anilist_id ? `al_m_${meta.anilist_id}` : '');
      const altTitleParam = meta?.romaji_title || meta?.native_title || meta?.original_title || '';
      const extraTitlesParam = Array.isArray(meta?.alt_titles) ? meta.alt_titles.slice(0, 4).join(' | ') : '';
      const chaptersRes = await axios.get(`/api/media/manga/chapters/${encodeURIComponent(effectiveSourceId)}`, {
        params: {
          lang: targetLang,
          title: meta?.title || '',
          altTitle: altTitleParam,
          alId: alIdParam,
          extraTitles: extraTitlesParam
        }
      });

      const payload = chaptersRes.data;
      const chList = Array.isArray(payload)
        ? payload
        : (Array.isArray(payload?.chapters) ? payload.chapters : []);
      const resolvedLang = payload?.language || (targetLang === 'raw' ? (payload?.originalLanguage || 'ja') : targetLang);
      const origLang = payload?.originalLanguage || 'ja';
      const langs = Array.isArray(payload?.availableLanguages) && payload.availableLanguages.length > 0
        ? payload.availableLanguages
        : [{ code: 'en', label: 'English', isRaw: false }];

      setChapters(chList);
      setMangaLang(resolvedLang);
      setMangaOriginalLang(origLang);
      setAvailableMangaLangs(langs);
      setMangaChapterSource(payload?.source || '');

      const canonicalMdId = payload?.mangadexId || meta?.mangadex_id;
      setMangaHistory(getMangaReadHistory(id, canonicalMdId));

      if (autoSelectTarget && chList.length > 0) {
        const found = chList.find(
          (c) => String(c.id) === String(autoSelectTarget) || String(c.chapter) === String(autoSelectTarget)
        );
        if (found) {
          setActiveChapterId(found.id);
          setActiveChapterTitle(formatChapterHeading(found));
          setMangaHistory(markMangaChapterRead(id, canonicalMdId, found, resolvedLang));
        }
      }
      return chList;
    } catch (chErr) {
      console.warn('Failed to load manga chapters list:', chErr.message);
      setChapters([]);
      return [];
    } finally {
      setChaptersLoading(false);
    }
  };

  const handleMangaLanguageChange = async (nextLang) => {
    setMangaLang(nextLang);
    await loadMangaChapters({
      sourceId: detail?.mangadex_id || id,
      targetLang: nextLang,
      detailObj: detail
    });
  };
  
  // Section refs for auto-scrolling on continue watching / resume
  const playerSectionRef = useRef(null);
  const mangaSectionRef = useRef(null);
  
  // Anime episodes tracking
  const [episodes, setEpisodes] = useState([]);
  const [activeSeason, setActiveSeason] = useState(urlSeason ? parseInt(urlSeason, 10) : (savedProgress?.season_number || 1));
  const [activeEpisode, setActiveEpisode] = useState(urlEpisode ? parseInt(urlEpisode, 10) : (savedProgress?.episode_number || 1));
  
  // Streaming server source tracking (Preserves user's chosen server permanently)
  const initialServer = normalizeServerKey(urlServer || savedProgress?.server_key || DEFAULT_SERVER_KEY);
  const [embedServer, setEmbedServer] = useState(initialServer);
  const isExtendedServer = STREAMING_SERVERS.findIndex(s => s.key === initialServer) >= 5;
  const [showAllServers, setShowAllServers] = useState(isExtendedServer);
  const [customUrl, setCustomUrl] = useState('');

  // Solution 1: Direct Ad-Free Stream (.m3u8 / MP4) State
  const [directStream, setDirectStream] = useState(null);
  const [isResolvingStream, setIsResolvingStream] = useState(false);
  const [streamSourceMode, setStreamSourceMode] = useState('direct'); // 'direct' | 'embed'

  // Playback timestamp resume tracking (resumes where user stopped)
  const initialTime = urlTime ? parseInt(urlTime, 10) : (savedProgress?.progress_seconds || 0);
  const [resumeTime, setResumeTime] = useState(initialTime);
  const [showResumeBanner, setShowResumeBanner] = useState(initialTime > 15);
  const progressTrackerRef = useRef({
    currentTime: initialTime,
    duration: savedProgress?.duration_seconds || 0,
    serverKey: initialServer
  });
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  const [watchlist, setWatchlist] = useState([]);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const [heartBurstKey, setHeartBurstKey] = useState(0);
  const [ratingSweepReady, setRatingSweepReady] = useState(false);
  
  const [seasonEpisodes, setSeasonEpisodes] = useState([]);
  const [currentSeasonData, setCurrentSeasonData] = useState(null);
  const [upNextCounting, setUpNextCounting] = useState(false);
  const [upNextSeconds, setUpNextSeconds] = useState(8);
  const [upNextDismissed, setUpNextDismissed] = useState(false);
  const [castFilter, setCastFilter] = useState('all');
  const [castExpanded, setCastExpanded] = useState(false);

  // Playback modes for Video Content
  // 'trailer' | 'solo-html5' | 'solo-embed'
  const [playbackMode, setPlaybackMode] = useState(
    urlPlay === 'true' || urlEpisode ? 'solo-embed' : 'trailer'
  );

  // Dynamic voice event listener for next/previous episode commands
  useEffect(() => {
    const handleEpisodeChange = (e) => {
      const { delta, episode, season } = e.detail || {};
      if (season && typeof season === 'number') {
        setActiveSeason(season);
      }
      if (typeof episode === 'number') {
        setActiveEpisode(episode);
        setPlaybackMode('solo-embed');
      } else if (typeof delta === 'number') {
        setActiveEpisode((prev) => {
          const next = Math.max(1, prev + delta);
          return next;
        });
        setPlaybackMode('solo-embed');
      }
    };
    window.addEventListener('syncstream:change-episode', handleEpisodeChange);
    return () => window.removeEventListener('syncstream:change-episode', handleEpisodeChange);
  }, []);

  // Update state when URL query params change
  useEffect(() => {
    if (urlSeason) {
      setActiveSeason(parseInt(urlSeason, 10));
    }
    if (urlEpisode) {
      setActiveEpisode(parseInt(urlEpisode, 10));
      setPlaybackMode('solo-embed');
    }
    if (urlPlay === 'true') {
      setPlaybackMode('solo-embed');
    }
  }, [urlSeason, urlEpisode, urlPlay]);

  // Fetch all details
  useEffect(() => {
    const fetchDetails = async () => {
      if (type === 'music') {
        try {
          const res = await axios.get(`/api/music/song/${id}`);
          if (res.data) {
            playTrack(res.data, [res.data]);
          }
        } catch (e) {}
        navigate('/music');
        return;
      }

      setLoading(true);
      setError(null);
      setActiveChapterId(null);
      try {
        let detailData = null;
        const isAniListAnimeId = type === 'anime' && !String(id).startsWith('tmdb_m_') && (String(id).startsWith('al_') || isNaN(parseInt(id, 10)));
        const isAniListMangaId = type === 'manga' && (String(id).startsWith('al_m_') || /^\d+$/.test(String(id)));

        // Direct Browser AniList Detail Fetch for al_* anime & al_m_* manga (bypasses Render shared-IP 429!)
        if (isAniListAnimeId) {
          detailData = await fetchClientAniListDetail(id);
        } else if (isAniListMangaId) {
          detailData = await fetchClientAniListMangaDetail(id);
        }

        if (!detailData) {
          const detailRes = await axios.get(`/api/media/detail/${type}/${id}`);
          detailData = detailRes.data;
        }

        if (!detailData) {
          throw new Error('Empty media detail payload');
        }
        setDetail(detailData);

        // Check saved continue watching progress if not explicitly in URL
        const savedProgress = getSavedProgress(id, type);

        // If an unmapped AniList title has no TMDB ID yet and active server needs TMDB, prefer native AniList/MAL mirrors
        if (isAniListAnimeId && !detailData.tmdb_id && !urlServer) {
          const activeSrv = savedProgress?.server_key || embedServer;
          if (!supportsDirectAnimeId(activeSrv, { hasMalId: Boolean(detailData.mal_id) })) {
            setEmbedServer(DEFAULT_SERVER_KEY);
          }
        }

        const isAniMovie = type === 'anime' && (detailData.tmdb_type === 'movie' || String(detailData.format || '').toUpperCase() === 'MOVIE');

        if ((type === 'tv' || (type === 'anime' && !isAniMovie)) && detailData.seasons && detailData.seasons.length > 0) {
          if (!urlSeason) {
            const resumeSeason = savedProgress?.season_number;
            const resumeEpisode = savedProgress?.episode_number;

            if (resumeSeason) {
              setActiveSeason(resumeSeason);
              if (resumeEpisode) {
                setActiveEpisode(resumeEpisode);
              }
            } else {
              const firstSeason = detailData.seasons.find(s => s.season_number > 0) || detailData.seasons[0];
              setActiveSeason(detailData.default_season || firstSeason.season_number);
            }
          }
        }

        // Set default playback mode based on trailer presence or continue watching
        if (urlPlay === 'true' || urlEpisode || urlChapter || savedProgress) {
          if (type !== 'manga') {
            setPlaybackMode('solo-embed');
          }
        } else if (detailData.youtube_trailer) {
          setPlaybackMode('trailer');
        } else if (type !== 'manga') {
          setPlaybackMode('solo-embed');
        }

        // If manga, fetch chapters list across MangaDex (all languages) + WeebCentral English backfill
        if (type === 'manga') {
          const chapterSourceId = detailData.mangadex_id || id;
          const targetChapter = urlChapter || (urlPlay === 'true' ? savedProgress?.chapter_id : null);
          setMangaLang('en');
          await loadMangaChapters({
            sourceId: chapterSourceId,
            targetLang: 'en',
            detailObj: detailData,
            autoSelectTarget: targetChapter
          });
        }

        // If logged in, check watchlist
        if (user) {
          fetchWatchlistStatus();
        }
      } catch (err) {
        console.error('Error loading media details:', err);
        setError('Failed to fetch details for this title. Please check your network or try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [type, id, user]);

  useEffect(() => {
    const isAniMovie = type === 'anime' && (detail?.tmdb_type === 'movie' || String(detail?.format || '').toUpperCase() === 'MOVIE');
    if ((type === 'tv' || (type === 'anime' && !isAniMovie)) && activeSeason !== null) {
      const isAniListId = !String(id).startsWith('tmdb_m_') && (String(id).startsWith('al_') || isNaN(parseInt(id, 10)));
      if (isAniListId && !detail) return; // Wait for client AniList detail to resolve tmdb_id/seasons

      const fetchSeason = async () => {
        const seasonLookupId = isAniListId ? detail?.tmdb_id : (detail?.tmdb_id || id);
        if (seasonLookupId) {
          try {
            const res = await axios.get(`/api/media/tv/${seasonLookupId}/season/${activeSeason}`);
            if (res.data?.episodes?.length > 0) {
              const offset = (detail?.episode_offset && activeSeason === detail?.default_season) ? detail.episode_offset : 0;
              if (offset > 0) {
                const sliced = res.data.episodes
                  .slice(offset, offset + (detail?.episodes_count || res.data.episodes.length))
                  .map((ep, idx) => ({
                    ...ep,
                    tmdb_episode_number: ep.episode_number,
                    episode_number: idx + 1
                  }));
                if (sliced.length > 0) {
                  setCurrentSeasonData({ ...res.data, episodes: sliced });
                  setSeasonEpisodes(sliced);
                  return;
                }
              }
              setCurrentSeasonData(res.data);
              setSeasonEpisodes(res.data.episodes);
              return;
            }
          } catch (err) {
            console.warn('TMDB season fallback notice:', err.message);
          }
        }
        // Fallback: build clean synthetic episodes directly from AniList detail
        if (detail) {
          const synthetic = buildSyntheticAnimeEpisodes(detail, activeSeason);
          setCurrentSeasonData(synthetic);
          setSeasonEpisodes(synthetic.episodes);
        }
      };
      fetchSeason();
    }
  }, [type, id, activeSeason, detail]);

  // Solution 1: Automatically resolve ad-free direct stream (.m3u8 / MP4) on load or episode change
  useEffect(() => {
    if (!detail || playbackMode === 'trailer') return;
    let isCancelled = false;

    const fetchDirectStream = async () => {
      setIsResolvingStream(true);
      try {
        const isAniListId = type === 'anime' && !String(id).startsWith('tmdb_m_') && (String(id).startsWith('al_') || isNaN(parseInt(id, 10)));
        const isAniMovie = type === 'anime' && (detail?.tmdb_type === 'movie' || String(detail?.format || '').toUpperCase() === 'MOVIE');
        const effectiveType = isAniMovie ? 'movie' : (type === 'anime' ? 'tv' : type);
        const offset = (detail?.episode_offset && activeSeason === detail?.default_season) ? detail.episode_offset : 0;

        const streamResult = await resolveDirectStream({
          tmdbId: isAniListId ? (detail.tmdb_id || '') : (detail.tmdb_id || id),
          imdbId: detail.imdb_id,
          type: effectiveType,
          title: detail.title || detail.name || '',
          releaseYear: detail.release_date ? parseInt(detail.release_date.split('-')[0], 10) : undefined,
          season: activeSeason,
          episode: (activeEpisode || 1) + offset
        });

        if (!isCancelled) {
          if (streamResult && streamResult.success && streamResult.streamUrl) {
            setDirectStream(streamResult);
            setStreamSourceMode('direct');
          } else {
            setDirectStream(null);
            setStreamSourceMode('embed');
          }
        }
      } catch (err) {
        if (!isCancelled) {
          console.warn('[MediaDetail] Direct stream resolution error:', err.message);
          setDirectStream(null);
          setStreamSourceMode('embed');
        }
      } finally {
        if (!isCancelled) setIsResolvingStream(false);
      }
    };

    fetchDirectStream();
    return () => { isCancelled = true; };
  }, [type, id, activeSeason, activeEpisode, detail?.id, detail?.tmdb_id, playbackMode]);

  // Save an instant snapshot of Continue Watching progress including current server & timestamp
  const saveProgressSnapshot = (targetServer = null, targetTime = null) => {
    const mediaTitle = detail?.title || detail?.name;
    if (!detail || !mediaTitle || playbackMode === 'trailer') return;
    const curServer = normalizeServerKey(targetServer || embedServer || DEFAULT_SERVER_KEY);
    const curTime = targetTime !== null && targetTime !== undefined
      ? targetTime
      : (progressTrackerRef.current.currentTime || resumeTime || 0);
    const curDuration = progressTrackerRef.current.duration || 0;
    const itemQuality = getMediaQuality({ ...detail, media_type: type });
    const itemReleaseDate = detail.release_date || detail.first_air_date || null;

    if (type === 'movie') {
      recordContinueWatching({
        external_media_id: id,
        media_type: 'movie',
        title: mediaTitle,
        poster_path: detail.poster_path,
        backdrop_path: detail.backdrop_path,
        server_key: curServer,
        release_date: itemReleaseDate,
        quality: itemQuality,
        progress_seconds: curTime,
        duration_seconds: curDuration
      });
    } else if ((type === 'tv' || type === 'anime') && activeEpisode) {
      const curSeasonData = seasonEpisodes?.find(e => e.episode_number === activeEpisode);
      const curAnimeData = episodes?.find(e => parseInt(e.episode || e.number, 10) === activeEpisode);
      const epTitle = curSeasonData?.name || curAnimeData?.title || `Episode ${activeEpisode}`;

      recordContinueWatching({
        external_media_id: id,
        media_type: type,
        title: mediaTitle,
        poster_path: detail.poster_path,
        backdrop_path: detail.backdrop_path,
        season_number: activeSeason,
        episode_number: activeEpisode,
        episode_title: epTitle,
        server_key: curServer,
        release_date: itemReleaseDate,
        quality: itemQuality,
        progress_seconds: curTime,
        duration_seconds: curDuration
      });
    }
  };

  // Switch server and immediately save preference
  const handleSelectServer = (serverKey) => {
    setEmbedServer(serverKey);
    setStreamSourceMode('embed');
    progressTrackerRef.current.serverKey = serverKey;
    saveProgressSnapshot(serverKey);
  };

  const handleSelectDirectStream = () => {
    if (directStream?.streamUrl) {
      setStreamSourceMode('direct');
    }
  };

  // Progress update callback from EmbedPlayer / VideoPlayer
  const handleProgressUpdate = (currentTime, duration) => {
    if (typeof currentTime === 'number' && currentTime >= 0) {
      progressTrackerRef.current.currentTime = currentTime;
      if (duration) progressTrackerRef.current.duration = duration;
    }
  };

  // Helper to format seconds to MM:SS or HH:MM:SS
  const formatTimestamp = (seconds) => {
    if (!seconds || seconds <= 0) return '00:00';
    const total = Math.floor(seconds);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Automatically record Continue Watching progress with periodic heartbeat and unmount save
  useEffect(() => {
    if (!detail || !detail.title || playbackMode === 'trailer') return;

    // Save immediate state on mode switch or episode selection
    saveProgressSnapshot();

    // Heartbeat: advances watching timer and syncs progress every 10 seconds while viewing
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        progressTrackerRef.current.currentTime += 5;
        saveProgressSnapshot();
      }
    }, 10000);

    const handleBeforeUnload = () => {
      saveProgressSnapshot();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearInterval(interval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      saveProgressSnapshot();
    };
  }, [detail, type, id, playbackMode, embedServer, activeSeason, activeEpisode]);

  // Automatically record Manga reading progress
  useEffect(() => {
    if (!detail || type !== 'manga' || !activeChapterId) return;
    const currentCh = chapters?.find(c => String(c.id) === String(activeChapterId));
    const chNum = currentCh?.chapter || '';
    const chTitle = currentCh?.title || activeChapterTitle || (chNum ? `Chapter ${chNum}` : '');

    recordContinueWatching({
      external_media_id: id,
      media_type: 'manga',
      title: detail.title || detail.name || 'Manga',
      poster_path: detail.poster_path,
      backdrop_path: detail.backdrop_path,
      chapter_id: activeChapterId,
      chapter_number: chNum,
      chapter_title: chTitle
    });
  }, [detail, type, id, activeChapterId, activeChapterTitle, chapters]);

  // Auto-scroll directly to player or manga reader when resuming or playing
  useEffect(() => {
    if (!detail) return;
    if (urlPlay === 'true' || urlEpisode || urlChapter) {
      const timer = setTimeout(() => {
        if (type === 'manga' && mangaSectionRef.current) {
          mangaSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (playerSectionRef.current) {
          playerSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [urlPlay, urlEpisode, urlChapter, type, activeChapterId, detail]);

  const fetchWatchlistStatus = async () => {
    try {
      const res = await axios.get('/api/media/watchlist');
      setWatchlist(res.data || []);
      const match = res.data.some(
        item => item.external_media_id === id.toString() && item.media_type === type
      );
      setInWatchlist(match);
    } catch (err) {
      console.warn('Watchlist query error:', err.message);
    }
  };

  const confirmRemoveFromWatchlist = async () => {
    setShowRemoveConfirm(false);
    setWatchlistLoading(true);
    try {
      await axios.delete(`/api/media/watchlist/${id}`);
      setInWatchlist(false);
    } catch (err) {
      console.error('Failed to remove from watchlist:', err);
    } finally {
      setWatchlistLoading(false);
    }
  };

  const handleWatchlistToggle = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (inWatchlist) {
      setShowRemoveConfirm(true);
      return;
    }
    setWatchlistLoading(true);
    try {
      await axios.post('/api/media/watchlist', {
        external_media_id: id,
        media_type: type,
        title: detail.title,
        poster_path: detail.poster_path
      });
      setInWatchlist(true);
      setHeartBurstKey((k) => k + 1);
    } catch (err) {
      console.error('Failed to toggle watchlist:', err);
    } finally {
      setWatchlistLoading(false);
    }
  };

  useEffect(() => {
    setRatingSweepReady(false);
    if (!loading && detail) {
      const raf = requestAnimationFrame(() => {
        setTimeout(() => setRatingSweepReady(true), 60);
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [loading, detail?.id]);

  // Reset Up-Next Autoplay & Cast filters when media changes
  useEffect(() => {
    setCastFilter('all');
    setCastExpanded(false);
  }, [type, id]);

  useEffect(() => {
    setUpNextCounting(false);
    setUpNextSeconds(8);
    setUpNextDismissed(false);
  }, [type, id, activeSeason, activeEpisode]);

  useEffect(() => {
    if (!upNextCounting) return;
    if (upNextSeconds <= 0) {
      setUpNextCounting(false);
      setUpNextSeconds(8);
      setActiveEpisode((prev) => prev + 1);
      setPlaybackMode('solo-embed');
      return;
    }
    const timer = setTimeout(() => setUpNextSeconds((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [upNextCounting, upNextSeconds]);

  const handleCreateWatchParty = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const res = await axios.post('/api/rooms/create', {
        external_media_id: id,
        media_type: type
      });
      const { room_code } = res.data.room;
      navigate(`/room/${room_code}`);
    } catch (err) {
      console.error('Failed to instantiate Watch Party:', err);
      alert('Could not start watch party lobby. Please try again.');
    }
  };

  const isAnimeMovie = type === 'anime' && (detail?.tmdb_type === 'movie' || String(detail?.format || '').toUpperCase() === 'MOVIE');
  const effectiveMediaType = isAnimeMovie ? 'movie' : type;
  const isAniListEntry = type === 'anime' && !String(id).startsWith('tmdb_m_') && (String(id).startsWith('al_') || isNaN(parseInt(id, 10)));

  const getEmbedUrl = () => {
    const offset = (detail?.episode_offset && activeSeason === detail?.default_season) ? detail.episode_offset : 0;
    return getEmbedStreamUrl({
      serverKey: embedServer,
      mediaType: effectiveMediaType,
      id,
      tmdbId: isAniListEntry ? (detail?.tmdb_id || null) : (detail?.tmdb_id || id),
      imdbId: detail?.imdb_id || null,
      malId: detail?.mal_id || null,
      season: activeSeason || 1,
      episode: activeEpisode || 1,
      episodeOffset: offset,
      startTime: resumeTime
    });
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-36 gap-4">
        <Loader2 className="w-12 h-12 animate-spin text-accentCyan" />
        <p className="text-gray-400 font-medium">Downloading global title assets...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/20 p-8 rounded-3xl max-w-lg mx-auto text-center space-y-4 my-12">
        <p className="text-red-400 font-bold">{error}</p>
        <button 
          onClick={() => navigate('/')} 
          className="px-6 py-2.5 bg-darkCard border border-darkBorder hover:border-white/20 rounded-xl text-sm font-semibold text-gray-200 transition"
        >
          Return Home
        </button>
      </div>
    );
  }

  const isEpisodic = (type === 'tv' || (type === 'anime' && !isAnimeMovie));
  const durationLabel = formatDuration(detail?.runtime || detail?.duration, type, detail?.episodes_count);

  const seasonsList = (() => {
    if (!isEpisodic) return [];
    const list = [];
    const seenSeasonNums = new Set();

    if (detail?.seasons && detail.seasons.length > 0) {
      detail.seasons.forEach((s) => {
        if (!seenSeasonNums.has(s.season_number)) {
          seenSeasonNums.add(s.season_number);
          list.push(s);
        }
      });
    }

    // Fallback: If only 1 season was returned but number_of_seasons > 1
    if (detail?.number_of_seasons && detail.number_of_seasons > list.length) {
      for (let sNum = 1; sNum <= detail.number_of_seasons; sNum++) {
        if (!seenSeasonNums.has(sNum)) {
          seenSeasonNums.add(sNum);
          list.push({
            id: sNum,
            season_number: sNum,
            name: `Season ${sNum}`,
            episode_count: Math.round((detail.number_of_episodes || 12) / detail.number_of_seasons) || 12,
            poster_path: detail.poster_path
          });
        }
      }
    }

    // Check related_franchise for other seasons if still only 1
    if (list.length <= 1 && detail?.related_franchise?.length > 0) {
      detail.related_franchise.forEach((rf) => {
        const match = (rf.title || '').match(/season\s*(\d+)|(\d+)(?:nd|rd|th)?\s*season/i);
        const sNum = match ? parseInt(match[1] || match[2], 10) : null;
        if (sNum && !seenSeasonNums.has(sNum)) {
          seenSeasonNums.add(sNum);
          list.push({
            id: rf.id,
            season_number: sNum,
            name: rf.title || `Season ${sNum}`,
            episode_count: 12,
            poster_path: rf.poster_path
          });
        }
      });
    }

    if (list.length === 0) {
      list.push({ id: 1, season_number: 1, name: 'Season 1', episode_count: detail?.episodes_count || 12 });
    }

    return list.sort((a, b) => a.season_number - b.season_number);
  })();

  const currentSeason = isEpisodic ? (seasonsList.find(s => s.season_number === activeSeason) || seasonsList[0]) : null;
  const activeOverview = (isEpisodic && (currentSeasonData?.overview || currentSeason?.overview)) ? (currentSeasonData?.overview || currentSeason?.overview) : (detail?.overview || 'No synopsis available for this title.');
  const activePoster = formatMediaPoster({
    ...detail,
    media_type: type,
    poster_path: (isEpisodic && currentSeasonData?.poster_path)
      ? currentSeasonData.poster_path
      : (isEpisodic && currentSeason?.poster_path ? currentSeason.poster_path : detail?.poster_path)
  });
  const activeSeasonName = isEpisodic ? (currentSeason?.name || `Season ${activeSeason}`) : '';

  const relatedEntries = (() => {
    if (!detail) return [];
    const list = [];
    
    // 1. All seasons from seasonsList (only for TV & Anime)
    if (isEpisodic && seasonsList.length > 0) {
      seasonsList.forEach((s) => {
        let badge = `SEASON ${s.season_number}`;
        if (s.season_number === 0) badge = 'SPECIAL';
        else if (s.name && s.name.toLowerCase().includes('ova')) badge = 'OVA';
        else if (s.name && s.name.toLowerCase().includes('special')) badge = 'SPECIAL';
        else if (s.name && s.name.toLowerCase() !== `season ${s.season_number}` && s.name.length <= 12) badge = s.name.toUpperCase();

        const seasonFuture = s.air_date && Number.isFinite(Date.parse(s.air_date)) && (Date.parse(s.air_date) - Date.now() > 86400000);
        list.push({
          id: `season_${s.season_number}`,
          season_number: s.season_number,
          title: s.name || `${detail.title} Season ${s.season_number}`,
          badge,
          badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40',
          type: 'tv',
          quality: seasonFuture ? 'CAM' : (detail.quality || null),
          full_release_date: s.air_date || detail.release_date || '',
          release_date: s.air_date ? s.air_date.split('-')[0] : (detail.release_date?.split('-')[0] || ''),
          poster_path: s.poster_path || detail.poster_path,
          isSeason: true,
          isActive: (activeSeason || 1) === s.season_number
        });
      });
    }

    // 2. Any related franchise movies/series from detail.related_franchise (for movies, tv, anime)
    if (detail.related_franchise && detail.related_franchise.length > 0) {
      const hasCurrent = detail.related_franchise.some(rf => String(rf.id) === String(detail.id));

      if (!isEpisodic && !hasCurrent) {
        list.push({
          id: detail.id,
          title: detail.title,
          badge: 'NOW PLAYING',
          badgeColor: 'bg-[#10b981] text-black border-[#10b981]',
          type: 'movie',
          quality: detail.quality || null,
          full_release_date: detail.release_date || '',
          release_date: detail.release_date ? detail.release_date.split('-')[0] : '',
          poster_path: detail.poster_path,
          isSeason: false,
          isActive: true
        });
      }

      detail.related_franchise.forEach((rf) => {
        const isCurrentActive = String(rf.id) === String(detail.id);
        list.push({
          id: rf.id,
          title: rf.title,
          badge: isCurrentActive ? 'NOW PLAYING' : (rf.badge || (rf.type === 'movie' ? 'MOVIE' : 'TV')),
          badgeColor: isCurrentActive 
            ? 'bg-[#10b981] text-black border-[#10b981]' 
            : (rf.type === 'movie' ? 'bg-amber-500/20 text-amber-400 border-amber-500/40' : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40'),
          type: rf.type || 'movie',
          format: rf.format || null,
          status: rf.status || null,
          quality: isCurrentActive ? (detail.quality || rf.quality || null) : (rf.quality || null),
          full_release_date: rf.full_release_date || rf.release_date || '',
          release_date: rf.release_date ? rf.release_date.split('-')[0] : '',
          poster_path: rf.poster_path || detail.poster_path,
          isSeason: false,
          isActive: isCurrentActive
        });
      });
    }

    return list;
  })();

  return (
    <div className="max-w-7xl mx-auto py-4 sm:py-6 px-3.5 sm:px-6 md:px-8 space-y-4 sm:space-y-6 relative">
      
      {/* Top Controls Header Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 glass-panel border border-darkBorder p-3.5 sm:p-4 rounded-2xl shadow-xl">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="space-y-0.5 sm:space-y-1 min-w-0 flex-1">
            <h1 className="font-extrabold text-base sm:text-lg md:text-xl text-white font-outfit truncate">
              Watch: {detail.title}
            </h1>
            <p className="text-[11px] sm:text-xs text-gray-400 flex items-center gap-1.5 flex-wrap">
              <span className="text-accentCyan font-semibold capitalize">Solo Stream</span>
              <span>•</span>
              <span className="capitalize">{type}</span>
              {detail.release_date && <span>• {detail.release_date}</span>}
              {durationLabel && (
                <span className="flex items-center gap-1 text-accentCyan font-bold">
                  • <Clock className="w-3 h-3 text-accentCyan" /> {durationLabel}
                </span>
              )}
              {detail.vote_average && (
                <span className="flex items-center gap-1 text-yellow-400">
                  • <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" /> {parseFloat(detail.vote_average).toFixed(1)}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Action Widgets */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 justify-end w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10">
          <button
            onClick={handleWatchlistToggle}
            disabled={watchlistLoading}
            className={`relative overflow-visible flex-1 sm:flex-initial flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 xs:px-3 sm:px-4 py-2 rounded-xl text-[11px] xs:text-xs font-bold whitespace-nowrap transition-all duration-300 border cursor-pointer active:scale-95 ${
              inWatchlist
                ? 'border-accentPink text-accentPink bg-accentPink/20 hover:bg-accentPink/30 shadow-[0_0_20px_rgba(var(--accent-pink),0.4)]'
                : 'border-darkBorder text-gray-300 bg-darkCard/50 hover:bg-white/5 hover:border-white/25'
            }`}
          >
            {/* Heart-Burst Radial Particles on Save */}
            {heartBurstKey > 0 && inWatchlist && (
              <span key={heartBurstKey} aria-hidden="true" className="pointer-events-none absolute left-4 sm:left-5 top-1/2 -translate-y-1/2">
                <span className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 border-accentPink animate-shockwave" />
                {[
                  { px: '-16px', py: '-16px', color: 'bg-accentPink' },
                  { px: '0px', py: '-22px', color: 'bg-accentCyan' },
                  { px: '16px', py: '-16px', color: 'bg-accentPurple' },
                  { px: '20px', py: '2px', color: 'bg-accentPink' },
                  { px: '14px', py: '16px', color: 'bg-amber-400' },
                  { px: '-14px', py: '16px', color: 'bg-accentCyan' },
                  { px: '-20px', py: '2px', color: 'bg-accentPurple' }
                ].map((pt, idx) => (
                  <span
                    key={idx}
                    style={{ '--px': pt.px, '--py': pt.py }}
                    className={`absolute left-0 top-0 w-1.5 h-1.5 rounded-full ${pt.color} animate-heart-particle`}
                  />
                ))}
              </span>
            )}
            <Heart
              key={`heart-icon-${heartBurstKey}`}
              className={`w-3.5 h-3.5 transition-transform duration-300 ${
                inWatchlist ? 'fill-current animate-heart-spring drop-shadow-[0_0_8px_rgba(var(--accent-pink),0.8)]' : ''
              }`}
            />
            <span>{inWatchlist ? 'Saved in Library' : 'Add to Library'}</span>
          </button>

          {type !== 'manga' && (
            <button
              onClick={handleCreateWatchParty}
              className="btn-shimmer flex-1 sm:flex-initial flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 xs:px-3 sm:px-4 py-2 rounded-xl text-[11px] xs:text-xs font-bold whitespace-nowrap transition border border-accentCyan/40 bg-accentCyan/15 text-accentCyan hover:bg-accentCyan hover:text-black shadow-lg shadow-accentCyan/10 cursor-pointer active:scale-95"
            >
              <Users className="w-3.5 h-3.5 fill-accentCyan/30" />
              <span>Watch Party</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Media Overview Card AT THE TOP (with Ambient Backdrop Glow Bleed + Animated Star Meter) ── */}
      <div className="relative overflow-hidden glass-panel border border-darkBorder p-4 sm:p-6 md:p-8 rounded-2xl shadow-2xl flex flex-col sm:flex-row gap-4 sm:gap-6 md:gap-8 items-start">
        {/* Ambient Backdrop Glow Bleed */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center blur-3xl saturate-150 pointer-events-none animate-ambient-breathe"
          style={{ backgroundImage: `url(${activePoster})` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-darkBg/92 via-[#090d1e]/85 to-darkBg/95 pointer-events-none"
        />

        <div className="relative z-10 w-[125px] sm:w-[155px] md:w-[200px] aspect-[2/3] rounded-2xl overflow-hidden border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.85)] bg-darkCard shrink-0 mx-auto sm:mx-0">
          <img 
            src={activePoster} 
            alt={detail?.title || 'Poster'}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
            onError={(e) => handlePosterError(e, { ...detail, media_type: type })}
          />
        </div>

        <div className="relative z-10 flex-grow space-y-3 sm:space-y-4 text-left w-full min-w-0">
          <div className="space-y-1.5 sm:space-y-2">
            <div className="flex items-start justify-between gap-2 xs:gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h2 className="text-lg xs:text-xl sm:text-2xl md:text-3xl font-extrabold text-white font-outfit break-words">
                  {detail.title}
                </h2>
                {(type === 'tv' || type === 'anime') && activeSeason && (
                  <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 uppercase tracking-wider">
                    {activeSeasonName}
                  </span>
                )}
              </div>

              {/* Interactive Animated SVG Star Rating Meter */}
              {detail.vote_average && (() => {
                const rawScore = Math.min(10, Math.max(0, parseFloat(detail.vote_average) || 0));
                const radius = 19;
                const circumference = 2 * Math.PI * radius;
                const offset = ratingSweepReady ? circumference * (1 - rawScore / 10) : circumference;
                const ringStroke = rawScore >= 7.5 ? '#22d3ee' : rawScore >= 6 ? '#facc15' : '#fb7185';
                return (
                  <div
                    className="relative w-11 h-11 sm:w-14 sm:h-14 shrink-0 flex items-center justify-center rounded-full bg-black/55 border border-white/10 shadow-[0_0_20px_rgba(0,0,0,0.6)] backdrop-blur-md group/rating"
                    title={`User Score: ${rawScore.toFixed(1)} / 10`}
                  >
                    <svg className="w-full h-full -rotate-90 p-0.5" viewBox="0 0 46 46">
                      <circle
                        cx="23"
                        cy="23"
                        r={radius}
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="3.5"
                      />
                      <circle
                        cx="23"
                        cy="23"
                        r={radius}
                        fill="none"
                        stroke={ringStroke}
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={offset}
                        style={{
                          transition: 'stroke-dashoffset 1.05s cubic-bezier(0.22, 1, 0.36, 1)',
                          filter: `drop-shadow(0 0 5px ${ringStroke})`
                        }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                      <span className="text-[11px] sm:text-xs font-black text-white font-mono">
                        {rawScore.toFixed(1)}
                      </span>
                      <Star className="w-2.5 h-2.5 text-yellow-400 fill-yellow-400 mt-0.5 group-hover/rating:scale-125 transition-transform" />
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs sm:text-sm text-gray-400 font-semibold">
              <span className="capitalize text-accentCyan bg-accentCyan/10 border border-accentCyan/20 px-2 py-0.5 rounded-md text-[11px] sm:text-xs font-bold uppercase tracking-wider">
                {type}
              </span>
              <QualityBadge
                item={{
                  ...detail,
                  media_type: type,
                  quality:
                    isEpisodic &&
                    currentSeason?.air_date &&
                    Number.isFinite(Date.parse(currentSeason.air_date)) &&
                    Date.parse(currentSeason.air_date) - Date.now() > 86400000
                      ? 'CAM'
                      : detail.quality
                }}
              />
              {currentSeason?.air_date ? (
                <span>• Season Air: {currentSeason.air_date}</span>
              ) : (
                detail.release_date && <span>• {detail.release_date}</span>
              )}
              {durationLabel && (
                <span className="flex items-center gap-1 text-accentCyan font-bold">
                  • <Clock className="w-3.5 h-3.5 text-accentCyan" /> {durationLabel}
                </span>
              )}
              {isEpisodic && (seasonsList.length > 1 || detail.number_of_seasons > 1) && (
                <span>• {seasonsList.length || detail.number_of_seasons} Seasons</span>
              )}
              {detail.episodes_count && (
                <span>• {detail.episodes_count} Eps</span>
              )}
            </div>

            {/* Genres */}
            {detail.genres && detail.genres.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {detail.genres.map((g, idx) => {
                  const gLabel = typeof g === 'string' ? g : (g?.name || '');
                  if (!gLabel) return null;
                  const gKey = typeof g === 'string' ? g : (g?.id || gLabel);
                  return (
                    <button
                      key={`${gKey}-${idx}`}
                      type="button"
                      onClick={() => navigate(`/search?type=${type}&genre=${encodeURIComponent(gKey)}`)}
                      className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-medium bg-white/[0.06] hover:bg-white/[0.12] text-gray-300 hover:text-white border border-white/10 hover:border-white/25 transition-all cursor-pointer backdrop-blur-md active:scale-95 shadow-sm"
                    >
                      {gLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Synopsis (Displays the active season's synopsis!) */}
          <div className="space-y-1">
            <h3 className="font-bold text-gray-200 text-xs sm:text-sm uppercase tracking-wider">
              {activeSeasonName ? `${activeSeasonName} Synopsis` : 'Synopsis'}
            </h3>
            <p className="text-gray-300 text-xs sm:text-sm leading-relaxed max-w-4xl font-normal">
              {activeOverview}
            </p>
          </div>
        </div>
      </div>

      {/* Video Block & Theater Controls */}
      {type !== 'manga' && (
        <div ref={playerSectionRef} id="syncstream-player-section" className="space-y-4 text-left scroll-mt-24">
          {/* Resume Playback Notice Banner */}
          {showResumeBanner && resumeTime > 15 && (
            <div className="flex items-center justify-between gap-3 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-white/[0.04] border border-white/15 backdrop-blur-md shadow-lg animate-fade-in">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-accentCyan animate-ping shrink-0" />
                <p className="text-xs sm:text-sm font-semibold text-gray-200 truncate">
                  Resumed at <span className="text-accentCyan font-mono font-bold">{formatTimestamp(resumeTime)}</span> on <span className="text-white font-bold">{STREAMING_SERVERS.find(s => s.key === embedServer)?.label || embedServer}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setResumeTime(0);
                    setShowResumeBanner(false);
                    progressTrackerRef.current.currentTime = 0;
                    saveProgressSnapshot(embedServer, 0);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[10px] sm:text-xs font-bold text-gray-300 hover:text-white transition active:scale-95 cursor-pointer"
                  title="Start playback from the beginning (00:00)"
                >
                  <RotateCcw className="w-3 h-3 text-accentCyan" />
                  <span>Restart (00:00)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowResumeBanner(false)}
                  className="p-1 rounded-lg text-gray-400 hover:text-white transition cursor-pointer"
                  aria-label="Dismiss resume notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Playback Mode tabs */}
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3 flex-wrap gap-2 sm:gap-4">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 border border-white/10 p-1 rounded-xl bg-white/[0.03] font-semibold max-w-full">
              {detail.youtube_trailer && (
                <button
                  onClick={() => setPlaybackMode('trailer')}
                  className={`text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    playbackMode === 'trailer' ? 'bg-white/[0.12] text-white font-extrabold' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  YouTube Trailer
                </button>
              )}
              <button
                onClick={() => setPlaybackMode('solo-embed')}
                className={`text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  playbackMode === 'solo-embed' ? 'bg-white/[0.12] text-white font-extrabold' : 'text-gray-400 hover:text-white'
                }`}
              >
                Standard Embed
              </button>
              <button
                onClick={() => setPlaybackMode('solo-html5')}
                className={`text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  playbackMode === 'solo-html5' ? 'bg-white/[0.12] text-white font-extrabold' : 'text-gray-400 hover:text-white'
                }`}
              >
                Custom Video/Embed
              </button>
            </div>
            
            <span className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 font-medium shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Solo Stream</span>
            </span>
          </div>

          {/* Stream Engine Selector: Ad-Free Direct Stream vs Mirror Servers */}
          {playbackMode === 'solo-embed' && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 p-2.5 sm:p-3 rounded-2xl bg-gradient-to-r from-darkCard via-black/40 to-darkCard border border-darkBorder shadow-lg">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleSelectDirectStream}
                  disabled={!directStream?.streamUrl && !isResolvingStream}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    streamSourceMode === 'direct' && directStream?.streamUrl
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/20'
                      : (directStream?.streamUrl 
                          ? 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10' 
                          : 'bg-white/[0.02] text-gray-500 border border-white/5 cursor-not-allowed')
                  }`}
                  title={directStream?.streamUrl ? 'Ad-free direct stream extracted' : 'Resolving direct stream...'}
                >
                  <Zap className={`w-3.5 h-3.5 shrink-0 ${streamSourceMode === 'direct' && directStream?.streamUrl ? 'text-emerald-400 fill-current' : 'text-gray-400'}`} />
                  <span>Ad-Free Direct</span>
                  {directStream?.streamUrl && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-400 font-mono">
                      Ready
                    </span>
                  )}
                  {isResolvingStream && (
                    <Loader2 className="w-3 h-3 animate-spin text-accentCyan" />
                  )}
                </button>

                <button
                  onClick={() => setStreamSourceMode('embed')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    streamSourceMode === 'embed'
                      ? 'bg-accentCyan/20 text-accentCyan border border-accentCyan/40 shadow-sm shadow-accentCyan/20'
                      : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
                  }`}
                >
                  <Server className="w-3.5 h-3.5 shrink-0" />
                  <span>Mirror Servers ({STREAMING_SERVERS.length})</span>
                </button>
              </div>

              {/* Status Badge */}
              <div className="flex items-center gap-2 text-[11px] font-mono text-gray-400 self-end sm:self-auto">
                {streamSourceMode === 'direct' && directStream?.streamUrl ? (
                  <span className="text-emerald-400 font-semibold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Zero Redirects &bull; Native HLS ({directStream.quality || '1080p'})
                  </span>
                ) : (
                  <span className="text-accentCyan font-semibold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-accentCyan animate-pulse" />
                    Active Mirror: {STREAMING_SERVERS.find(s => s.key === embedServer)?.name || embedServer}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Streaming Server Selector (only for Standard Embed) */}
          {playbackMode === 'solo-embed' && (streamSourceMode === 'embed' || !directStream?.streamUrl) && (
            <ServerSelector
              servers={STREAMING_SERVERS}
              activeServer={embedServer}
              onSelectServer={handleSelectServer}
              showAllServers={showAllServers}
              onToggleAllServers={() => setShowAllServers((prev) => !prev)}
            />
          )}

          {/* Custom Stream Input Box (only for Custom mode) */}
          {playbackMode === 'solo-html5' && (
            <div className="flex flex-col gap-2 border border-darkBorder bg-black/20 p-3.5 sm:p-4 rounded-2xl">
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                Paste Direct Video URL (.mp4, .m3u8) or Custom Embed URL:
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="e.g. https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  className="flex-grow min-w-0 px-3 sm:px-4 py-2 bg-darkCard border border-darkBorder rounded-xl text-xs sm:text-sm text-gray-200 focus:outline-none focus:border-accentCyan transition"
                />
                {customUrl && (
                  <button
                    onClick={() => setCustomUrl('')}
                    className="px-3 py-2 bg-darkCard border border-darkBorder hover:border-red-500/30 hover:text-red-400 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 self-end sm:self-auto"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Players Rendering */}
          <div className="max-w-5xl mx-auto w-full">
            {playbackMode === 'trailer' && detail.youtube_trailer && (
              <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-darkBorder shadow-2xl">
                <iframe
                  src={`https://www.youtube.com/embed/${detail.youtube_trailer}`}
                  title={`${detail.title} Trailer`}
                  className="w-full h-full border-0"
                  allowFullScreen
                />
              </div>
            )}

            {playbackMode === 'solo-embed' && (
              streamSourceMode === 'direct' && directStream?.streamUrl ? (
                <VideoPlayer
                  src={directStream.streamUrl}
                  isHost={true}
                  initialTime={resumeTime}
                  onProgressUpdate={handleProgressUpdate}
                  subtitles={directStream.subtitles || []}
                  provider={directStream.provider}
                />
              ) : (() => {
                const resolvedEmbedUrl = getEmbedUrl();
                if (!resolvedEmbedUrl) {
                  return (
                    <div className="flex flex-col items-center justify-center aspect-video w-full rounded-2xl bg-darkCard border border-white/10 text-center p-5 sm:p-8 gap-3">
                      <AlertTriangle className="w-10 h-10 text-amber-400" />
                      <h4 className="text-sm sm:text-base font-bold text-white">
                        TMDB Mapping Unavailable for This Server
                      </h4>
                      <p className="text-xs sm:text-sm text-gray-400 max-w-md">
                        {STREAMING_SERVERS.find((s) => s.key === embedServer)?.name || embedServer} requires a TMDB ID. To avoid playing the wrong show, use an AniList-native mirror below or retry TMDB lookup.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleSelectServer('twoembed')}
                          className="px-3.5 py-2 rounded-xl bg-accentCyan/15 border border-accentCyan/40 text-accentCyan text-xs font-bold hover:bg-accentCyan/25 transition cursor-pointer"
                        >
                          Switch to #01 2Embed PRO (Zero Ads)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectServer('primesrc')}
                          className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold hover:bg-emerald-500/25 transition cursor-pointer"
                        >
                          Switch to #02 PrimeSRC PRO (Fast HLS)
                        </button>
                        {isAniListEntry && (
                          <button
                            type="button"
                            onClick={async () => {
                              const refreshed = await fetchClientAniListDetail(id, { forceRefresh: true });
                              if (refreshed) setDetail(refreshed);
                            }}
                            className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/15 text-gray-200 text-xs font-semibold hover:bg-white/10 transition cursor-pointer"
                          >
                            Retry TMDB Sync
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }
                return (
                  <EmbedPlayer
                    embedUrl={resolvedEmbedUrl}
                    title={detail.title}
                    initialTime={resumeTime}
                    onProgressUpdate={handleProgressUpdate}
                  />
                );
              })()
            )}

            {playbackMode === 'solo-html5' && (() => {
              const videoSrc = customUrl || detail.video_url || '';
              if (!videoSrc) {
                return (
                  <div className="flex flex-col items-center justify-center aspect-video w-full rounded-2xl bg-darkCard border border-darkBorder text-center p-6 gap-3">
                    <Tv className="w-12 h-12 text-gray-500" />
                    <h4 className="text-lg font-bold text-gray-300">Awaiting stream source...</h4>
                    <p className="text-sm text-gray-500 max-w-sm">Please paste a video URL or embed link above to start playback.</p>
                  </div>
                );
              }

              const isDirectStream = videoSrc.match(/\.(mp4|m3u8|webm|ogg|mp3)(\?.*)?$/i) || 
                                    videoSrc.includes('gtv-videos-bucket') || 
                                    videoSrc.includes('stream') ||
                                    videoSrc.includes('.m3u8');
              
              if (isDirectStream) {
                return (
                  <VideoPlayer
                    src={videoSrc}
                    isHost={true}
                    initialTime={resumeTime}
                    onProgressUpdate={handleProgressUpdate}
                  />
                );
              } else {
                return (
                  <EmbedPlayer
                    embedUrl={videoSrc}
                    title={detail.title}
                    initialTime={resumeTime}
                    onProgressUpdate={handleProgressUpdate}
                  />
                );
              }
            })()}
          </div>

          {/* ── Up-Next Autoplay Countdown Ring (Episodic Series / Anime) ── */}
          {(() => {
            const currentSeasonInfo = detail.seasons?.find(s => s.season_number === activeSeason);
            const totalEps = seasonEpisodes.length > 0
              ? seasonEpisodes.length
              : (currentSeasonInfo ? currentSeasonInfo.episode_count : (detail.episodes_count || 12));
            const nextEpNum = activeEpisode + 1;
            const hasNext = isEpisodic && playbackMode !== 'trailer' && !upNextDismissed && nextEpNum <= totalEps;
            if (!hasNext) return null;

            const nextEpDetail = seasonEpisodes.find(e => e.episode_number === nextEpNum);
            const nextAnimeEp = episodes.find(e => parseInt(e.episode || e.number, 10) === nextEpNum);
            const nextEpTitle = nextEpDetail?.name || nextAnimeEp?.title || `Episode ${nextEpNum}`;
            const radius = 15;
            const circumference = 2 * Math.PI * radius;
            const ringOffset = upNextCounting ? circumference * (1 - upNextSeconds / 8) : 0;

            return (
              <div className="max-w-5xl mx-auto w-full rounded-2xl border border-accentCyan/35 bg-gradient-to-r from-[#071124]/95 via-[#0d1633]/90 to-[#110c24]/95 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_0_24px_rgba(var(--accent-cyan),0.14)] backdrop-blur-md">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Animated Circular Countdown Ring */}
                  <div className="relative w-10 h-10 shrink-0 flex items-center justify-center rounded-full bg-black/50 border border-white/10">
                    <svg className="w-full h-full -rotate-90 p-0.5" viewBox="0 0 38 38">
                      <circle
                        cx="19"
                        cy="19"
                        r={radius}
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="2.8"
                      />
                      <circle
                        cx="19"
                        cy="19"
                        r={radius}
                        fill="none"
                        stroke="rgb(var(--accent-cyan))"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={ringOffset}
                        style={{
                          transition: 'stroke-dashoffset 0.85s linear',
                          filter: 'drop-shadow(0 0 5px rgba(var(--accent-cyan),0.8))'
                        }}
                      />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[11px] font-black font-mono text-accentCyan">
                      {upNextCounting ? `${upNextSeconds}` : <SkipForward className="w-3.5 h-3.5 fill-current" />}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-black uppercase tracking-wider text-accentCyan">
                        {upNextCounting ? `Auto-Playing Next in ${upNextSeconds}s` : 'Up Next Queue'}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-gray-200 font-bold">
                        Ep {nextEpNum}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-bold text-white truncate">
                      {nextEpTitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0 justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (upNextCounting) {
                        setUpNextCounting(false);
                        setUpNextSeconds(8);
                      } else {
                        setUpNextSeconds(8);
                        setUpNextCounting(true);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer active:scale-95 ${
                      upNextCounting
                        ? 'border-amber-400/50 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25'
                        : 'border-white/15 bg-white/5 text-gray-200 hover:border-accentCyan/50 hover:text-accentCyan'
                    }`}
                  >
                    {upNextCounting ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                    <span>{upNextCounting ? 'Pause Timer' : '8s Auto-Next'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setUpNextCounting(false);
                      setUpNextSeconds(8);
                      setActiveEpisode(nextEpNum);
                      setPlaybackMode('solo-embed');
                    }}
                    className="btn-shimmer px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-accentCyan to-accentPurple text-black font-extrabold text-[11px] flex items-center gap-1.5 transition shadow-md cursor-pointer active:scale-95"
                  >
                    <SkipForward className="w-3.5 h-3.5 fill-current" />
                    <span>Play Ep {nextEpNum}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setUpNextCounting(false);
                      setUpNextDismissed(true);
                    }}
                    aria-label="Dismiss Up Next banner"
                    className="p-1.5 rounded-lg border border-white/10 text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Season and Episode selector Directory for TV/Anime ONLY - NEVER FOR MOVIES */}
          {isEpisodic && (
            <div className="border border-darkBorder bg-black/10 rounded-2xl p-3 sm:p-4 space-y-3 sm:space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 border-b border-darkBorder/60 pb-3">
                <h4 className="font-bold text-xs sm:text-sm text-gray-300 flex items-center gap-1.5 font-outfit truncate">
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-accentCyan fill-current shrink-0" />
                  <span>Episodes Directory</span>
                </h4>

                {/* Season selector (TV shows & Anime - ALWAYS VISIBLE!) */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Season:</span>
                  <SolidSelect
                    value={activeSeason || 1}
                    onChange={(val) => {
                      const sNum = parseInt(val, 10);
                      setActiveSeason(sNum);
                      setActiveEpisode(1);
                    }}
                    align="right"
                    options={seasonsList.map((s) => ({
                      value: s.season_number,
                      label: `${s.name || `Season ${s.season_number}`} (${s.episode_count || detail.episodes_count || 12} eps)`
                    }))}
                  />
                </div>
              </div>

              {/* Vertical Scrollbar Episodes Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-2.5 max-h-[300px] overflow-y-auto pr-1 sm:pr-2 scrollbar-thin scrollbar-thumb-accentCyan/50 scrollbar-track-black/40">
                {(() => {
                  const currentSeasonInfo = detail.seasons?.find(s => s.season_number === activeSeason);
                  const epCount = seasonEpisodes.length > 0
                    ? seasonEpisodes.length
                    : (currentSeasonInfo ? currentSeasonInfo.episode_count : (detail.episodes_count || 12));

                  return Array.from({ length: Math.max(epCount, 1) }, (_, i) => {
                    const epNum = i + 1;
                    const isSelected = activeEpisode === epNum;
                    const epDetail = seasonEpisodes.find(e => e.episode_number === epNum);
                    const matchedAnimeEp = episodes.find(e => parseInt(e.episode || e.number, 10) === epNum);
                    const epTitle = epDetail?.name || matchedAnimeEp?.title || `Episode ${epNum}`;

                    return (
                      <button
                        key={epNum}
                        onClick={() => {
                          setActiveEpisode(epNum);
                          setPlaybackMode('solo-embed');
                        }}
                        className={`relative overflow-hidden p-2 sm:p-2.5 rounded-xl border text-left transition-all duration-300 flex flex-col gap-1 group cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'ep-scanner-glint border-accentCyan bg-accentCyan/15 text-accentCyan shadow-[0_0_20px_rgba(var(--accent-cyan),0.3)] ring-1 ring-accentCyan/50'
                            : 'border-darkBorder bg-darkCard/30 text-gray-400 hover:text-white hover:border-accentCyan/40 hover:bg-darkCard/70 hover:-translate-y-0.5'
                        }`}
                      >
                        <div className="relative z-10 flex items-center justify-between gap-1.5 w-full">
                          <span className={`text-[9px] uppercase font-bold transition ${
                            isSelected ? 'text-accentCyan' : 'text-accentPurple group-hover:text-accentCyan'
                          }`}>
                            Episode {epNum}
                          </span>
                          {isSelected ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-accentCyan/20 border border-accentCyan/40 text-[8px] font-black uppercase tracking-wider text-accentCyan shrink-0">
                              <EqualizerBars isPlaying={true} size="sm" bars={3} className="!h-2.5" />
                              <span className="hidden xs:inline">Playing</span>
                            </span>
                          ) : (
                            <span className="opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 text-[8px] font-bold uppercase tracking-wider text-accentCyan">
                              Watch
                            </span>
                          )}
                        </div>
                        <span className="relative z-10 text-[11px] sm:text-xs font-semibold truncate w-full text-gray-200 group-hover:text-white" title={epTitle}>
                          {epTitle}
                        </span>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {/* ── RELATED SEASONS & SERIES / MOVIES ── */}
          {relatedEntries.length > 0 && (
            <div className="glass-panel border border-darkBorder p-3.5 sm:p-5 rounded-2xl shadow-xl space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between border-b border-darkBorder/60 pb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="p-1 sm:p-1.5 rounded-lg bg-[#10b981]/20 text-[#10b981] flex items-center justify-center shrink-0">
                    <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                  </span>
                  <h3 className="font-black text-xs sm:text-sm uppercase tracking-wider text-white font-outfit truncate">
                    {type === 'movie' ? 'Related Movies & Franchise' : 'Related Seasons & Series'}
                  </h3>
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-gray-400 uppercase tracking-wider font-mono shrink-0">
                  {relatedEntries.length} Entries
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3">
                {relatedEntries.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.isSeason) {
                        setActiveSeason(item.season_number);
                        setActiveEpisode(1);
                        setPlaybackMode('solo-embed');
                      } else {
                        navigate(`/media/${item.type}/${item.id}`);
                      }
                    }}
                    className={`relative overflow-hidden rounded-xl p-2.5 sm:p-3 text-left transition-all duration-200 group flex flex-col justify-between min-h-[90px] sm:min-h-[95px] cursor-pointer active:scale-95 ${
                      item.isActive
                        ? 'border-2 border-[#10b981] bg-[#10b981]/15 text-white shadow-[0_0_20px_rgba(16,185,129,0.45)] ring-1 ring-[#10b981]'
                        : 'border border-darkBorder bg-darkCard/70 hover:border-white/30 hover:bg-darkCard text-gray-300'
                    }`}
                  >
                    {item.poster_path && (
                      <div 
                        className="absolute inset-0 bg-cover bg-center opacity-10 group-hover:opacity-20 pointer-events-none transition-opacity"
                        style={{ backgroundImage: `url(${item.poster_path})` }}
                      />
                    )}
                    
                    <div className="relative z-10 space-y-1">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className={`inline-block text-[8px] sm:text-[9px] font-black uppercase px-1.5 sm:px-2 py-0.5 rounded-md border tracking-wider ${
                          item.isActive
                            ? 'bg-[#10b981] text-black border-[#10b981]'
                            : item.badgeColor
                        }`}>
                          {item.badge}
                        </span>
                        <QualityBadge item={{ ...item, media_type: item.type || type }} size="xs" />
                      </div>
                      <h4 className="text-[11px] sm:text-xs font-bold line-clamp-2 text-white group-hover:text-accentCyan transition">
                        {item.title}
                      </h4>
                    </div>

                    <div className="relative z-10 pt-2 flex items-center justify-between text-[9px] sm:text-[10px] text-gray-400 font-semibold uppercase">
                      <span>{item.type} {item.release_date ? `• ${item.release_date}` : ''}</span>
                      {item.isActive && (
                        <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-[#10b981] animate-ping" />
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Manga Chapters List (Manga content) */}
      {type === 'manga' && (() => {
        const chronologicalChapters = [...chapters].sort((a, b) => {
          const na = parseFloat(a?.chapter);
          const nb = parseFloat(b?.chapter);
          if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
          return String(a?.chapter || '').localeCompare(String(b?.chapter || ''), undefined, { numeric: true });
        });
        const displayedChapters = chapterOrderDesc
          ? [...chronologicalChapters].reverse()
          : chronologicalChapters;
        const readCount = chronologicalChapters.filter((ch) => isChapterMarkedRead(mangaHistory, ch)).length;
        const resumeChapter = chronologicalChapters.find((ch) => isChapterLastRead(mangaHistory, ch))
          || (chronologicalChapters.length > 0 ? chronologicalChapters[0] : null);
        const hasLastRead = chronologicalChapters.some((ch) => isChapterLastRead(mangaHistory, ch));
        const langOptions = (availableMangaLangs || []).map((item) => {
          const code = typeof item === 'string' ? item : item.code;
          const label = typeof item === 'string'
            ? code.toUpperCase()
            : item.label;
          return { value: code, label };
        });
        const hasRawOption = langOptions.some((o) => o.value === mangaOriginalLang);
        if (mangaOriginalLang && !hasRawOption) {
          const rawNames = { ja: 'Japanese (Raw)', ko: 'Korean (Raw)', zh: 'Chinese (Raw)' };
          langOptions.push({
            value: mangaOriginalLang,
            label: rawNames[mangaOriginalLang] || `${mangaOriginalLang.toUpperCase()} (Raw)`
          });
        }
        const currentLangLabel = langOptions.find((l) => l.value === mangaLang)?.label || mangaLang.toUpperCase();

        return (
          <section ref={mangaSectionRef} id="syncstream-manga-section" className="space-y-5 scroll-mt-24">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 font-outfit">
                  <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-accentCyan" />
                  Chapters Directory
                </h2>
                {chronologicalChapters.length > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/12 text-[11px] font-semibold text-gray-200">
                    {chronologicalChapters.length} Ch.{readCount > 0 ? ` • ${readCount} Read` : ''}
                  </span>
                )}
                {mangaChapterSource && (
                  <span className="px-2.5 py-1 rounded-full bg-accentCyan/15 border border-accentCyan/35 text-[11px] font-bold text-accentCyan">
                    {mangaChapterSource}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!activeChapterId && resumeChapter && (
                  <button
                    type="button"
                    onClick={() => openMangaChapter(resumeChapter.id, formatChapterHeading(resumeChapter))}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-accentCyan text-darkBg hover:opacity-95 text-xs font-black transition cursor-pointer shadow-sm"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    {hasLastRead ? `Continue Ch. ${resumeChapter.chapter}` : `Start Ch. ${resumeChapter.chapter}`}
                  </button>
                )}

                <div className="flex items-center gap-1.5 bg-darkCard/90 border border-white/15 rounded-xl pl-2.5 pr-1 py-0.5">
                  <Globe className="w-3.5 h-3.5 text-accentCyan shrink-0" />
                  <span className="text-[11px] text-gray-400 font-semibold hidden sm:inline">Language:</span>
                  <SolidSelect
                    value={mangaLang}
                    onChange={async (nextLang) => {
                      const prevCh = chronologicalChapters.find((c) => String(c.id) === String(activeChapterId));
                      await handleMangaLanguageChange(nextLang);
                      if (activeChapterId && prevCh) {
                        setActiveChapterId(null);
                        setActiveChapterTitle('');
                      }
                    }}
                    options={langOptions.length > 0 ? langOptions : [{ value: 'en', label: 'English' }]}
                    className="min-w-[130px] sm:min-w-[155px]"
                  />
                </div>

                {!activeChapterId && chronologicalChapters.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setChapterOrderDesc((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-darkCard border border-white/15 hover:border-white/30 text-xs font-semibold text-gray-200 transition cursor-pointer"
                    title="Toggle chapter list sort order"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-accentCyan" />
                    {chapterOrderDesc ? 'Newest First' : 'Oldest First'}
                  </button>
                )}
              </div>
            </div>

            {activeChapterId ? (
              /* Render Reader inline */
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-darkBorder pb-3 flex-wrap gap-2">
                  <h3 className="font-semibold text-base sm:text-lg text-accentCyan truncate min-w-0 flex-1">
                    Reading ({currentLangLabel}): {activeChapterTitle}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChapterId(null);
                      setActiveChapterTitle('');
                    }}
                    className="px-3 sm:px-4 py-1.5 sm:py-2 bg-darkCard border border-darkBorder hover:border-white/25 rounded-xl text-xs font-semibold text-gray-200 transition shrink-0 cursor-pointer"
                  >
                    Close Reader &amp; View Chapters
                  </button>
                </div>

                <MangaReader
                  chapterId={activeChapterId}
                  chapters={chronologicalChapters}
                  readChapterIds={mangaHistory.readIds}
                  readChapterNumbers={mangaHistory.readNumbers}
                  lastChapterId={mangaHistory.lastChapterId}
                  lastChapterNumber={mangaHistory.lastChapterNumber}
                  onChapterSelect={(chId, chTitle) => openMangaChapter(chId, chTitle, mangaLang)}
                  onChapterComplete={() => {
                    setActiveChapterId(null);
                    setActiveChapterTitle('');
                  }}
                />
              </div>
            ) : chaptersLoading ? (
              <div className="py-14 flex flex-col items-center justify-center gap-3 border border-white/10 rounded-2xl bg-darkCard/50">
                <Loader2 className="w-7 h-7 animate-spin text-accentCyan" />
                <p className="text-xs sm:text-sm text-gray-300 font-medium">Loading {currentLangLabel} chapters...</p>
              </div>
            ) : (
              /* Renders grid of chapters with read & grey highlight markers */
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 max-h-[460px] overflow-y-auto pr-1 sm:pr-2">
                {displayedChapters.length === 0 ? (
                  <div className="col-span-full py-8 px-4 text-center text-gray-300 border border-dashed border-white/15 rounded-2xl bg-darkCard/60 space-y-3">
                    <p className="text-sm font-medium">No chapters found in {currentLangLabel} for this manga.</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {mangaLang !== 'en' && (
                        <button
                          type="button"
                          onClick={() => handleMangaLanguageChange('en')}
                          className="px-3 py-1.5 rounded-lg bg-accentCyan text-darkBg text-xs font-bold cursor-pointer"
                        >
                          Switch to English
                        </button>
                      )}
                      {langOptions
                        .filter((o) => o.value !== mangaLang && o.value !== 'en')
                        .slice(0, 3)
                        .map((o) => (
                          <button
                            key={o.value}
                            type="button"
                            onClick={() => handleMangaLanguageChange(o.value)}
                            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-gray-200 text-xs font-semibold cursor-pointer"
                          >
                            Try {o.label}
                          </button>
                        ))}
                    </div>
                  </div>
                ) : (
                  displayedChapters.map((ch) => {
                    const isRead = isChapterMarkedRead(mangaHistory, ch);
                    const isLastRead = isChapterLastRead(mangaHistory, ch);
                    const heading = formatChapterHeading(ch);

                    return (
                      <button
                        key={ch.id}
                        type="button"
                        data-read={isRead ? 'true' : 'false'}
                        data-last-read={isLastRead ? 'true' : 'false'}
                        onClick={() => openMangaChapter(ch.id, heading, mangaLang)}
                        className={
                          isLastRead
                            ? 'bg-zinc-700/75 border-2 border-zinc-400 hover:border-zinc-200 hover:bg-zinc-700/90 text-left p-3 sm:p-4 rounded-xl flex items-center justify-between group shadow-md transition active:scale-95 cursor-pointer'
                            : isRead
                              ? 'bg-zinc-800/80 border border-zinc-600/60 hover:border-zinc-400 hover:bg-zinc-800 text-left p-3 sm:p-4 rounded-xl flex items-center justify-between group transition active:scale-95 cursor-pointer opacity-80 hover:opacity-100'
                              : 'bg-white/[0.05] border border-white/15 hover:border-accentCyan/60 hover:bg-white/[0.09] text-left p-3 sm:p-4 rounded-xl flex items-center justify-between group shadow-md transition active:scale-95 cursor-pointer'
                        }
                      >
                        <div className="space-y-1.5 min-w-0 flex-1 pr-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className={`text-xs font-black ${isRead ? 'text-zinc-300' : 'text-accentCyan'}`}>
                              Chapter {ch.chapter}
                            </p>
                            {isLastRead && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-500/80 border border-zinc-300/60 text-[10px] font-bold text-white">
                                <Clock className="w-2.5 h-2.5" />
                                Last Read
                              </span>
                            )}
                            {isRead && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-700 border border-zinc-500/50 text-[10px] font-semibold text-zinc-200">
                                <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
                                Read
                              </span>
                            )}
                          </div>
                          <p className={`text-xs sm:text-sm font-bold truncate ${isRead ? 'text-zinc-400' : 'text-white'}`}>
                            {ch.title || `Chapter ${ch.chapter}`}
                          </p>
                        </div>
                        {isRead ? (
                          <CheckCircle2 className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${isLastRead ? 'text-zinc-100' : 'text-zinc-400'}`} />
                        ) : (
                          <Play className="w-4 h-4 text-accentCyan group-hover:scale-110 transition-transform fill-current shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* ── Interactive Cast & Crew Avatar Carousel Glint ── */}
      {detail.cast && detail.cast.length > 0 && (() => {
        const castCount = detail.cast.filter(m => (m.role_type || 'Cast') !== 'Crew' && m.role_type !== 'Creator').length;
        const crewCount = detail.cast.filter(m => m.role_type === 'Crew' || m.role_type === 'Creator').length;
        const filteredCast = detail.cast.filter((m) => {
          if (castFilter === 'Cast') return (m.role_type || 'Cast') !== 'Crew' && m.role_type !== 'Creator';
          if (castFilter === 'Crew') return m.role_type === 'Crew' || m.role_type === 'Creator';
          return true;
        });

        const handleOpenPerson = (member) => {
          const defaultSource = type === 'manga' ? 'mangadex' : (String(id).startsWith('al_') ? 'anilist_staff' : 'tmdb');
          const targetSource = member.source || defaultSource;
          const targetId = member.id || 'search';
          const targetName = member.name || member.character || '';
          navigate(`/person/${encodeURIComponent(targetSource)}/${encodeURIComponent(targetId)}?name=${encodeURIComponent(targetName)}`, {
            state: { member }
          });
        };

        return (
          <section className="glass-panel border border-darkBorder p-3.5 sm:p-5 rounded-2xl shadow-xl space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-darkBorder/60 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="p-1.5 rounded-lg bg-accentPurple/20 text-accentPurple flex items-center justify-center shrink-0">
                  <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </span>
                <h3 className="font-black text-xs sm:text-sm uppercase tracking-wider text-white font-outfit truncate">
                  {type === 'manga' ? 'Creators & Authors' : type === 'anime' ? 'Featured Cast, Voice & Staff' : 'Featured Cast & Crew'}
                </h3>
                <span className="text-[10px] sm:text-xs font-bold text-accentCyan bg-accentCyan/10 border border-accentCyan/25 px-2 py-0.5 rounded-full font-mono shrink-0">
                  {filteredCast.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {castCount > 0 && crewCount > 0 && (
                  <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-black/35 border border-white/10">
                    {[
                      { key: 'all', label: `All (${detail.cast.length})` },
                      { key: 'Cast', label: `Cast (${castCount})` },
                      { key: 'Crew', label: `Crew (${crewCount})` }
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setCastFilter(tab.key)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] sm:text-[11px] font-bold transition cursor-pointer ${
                          castFilter === tab.key
                            ? 'bg-accentCyan/20 text-accentCyan border border-accentCyan/40'
                            : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}

                {filteredCast.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setCastExpanded((prev) => !prev)}
                    className="px-2.5 py-1 rounded-xl border border-white/15 bg-white/5 hover:border-accentCyan/50 hover:text-accentCyan text-[10px] sm:text-[11px] font-bold text-gray-300 transition cursor-pointer active:scale-95"
                  >
                    {castExpanded ? 'Carousel View' : `View All (${filteredCast.length})`}
                  </button>
                )}
              </div>
            </div>

            {castExpanded ? (
              <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3">
                {filteredCast.map((member, idx) => (
                  <CastAvatarCard
                    key={`${member.id || member.name}-${idx}`}
                    member={member}
                    gridMode={true}
                    onSelect={() => handleOpenPerson(member)}
                  />
                ))}
              </div>
            ) : (
              <div className="flex items-stretch gap-2.5 sm:gap-3.5 overflow-x-auto pb-1.5 scrollbar-none snap-x snap-mandatory -mx-1 px-1">
                {filteredCast.map((member, idx) => (
                  <CastAvatarCard
                    key={`${member.id || member.name}-${idx}`}
                    member={member}
                    onSelect={() => handleOpenPerson(member)}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {/* Recommendations */}
      {detail.recommendations && detail.recommendations.length > 0 && (
        <section className="border-t border-darkBorder/40 pt-8 sm:pt-12">
          <MediaGrid items={detail.recommendations} title="Suggested Recommendations" />
        </section>
      )}

      {/* Confirmation Alert Box for Removing from Library */}
      <ConfirmModal
        isOpen={showRemoveConfirm}
        title={
          type === 'movie'
            ? 'Remove Movie from Library'
            : type === 'tv'
            ? 'Remove TV Series from Library'
            : type === 'anime'
            ? 'Remove Anime from Library'
            : type === 'manga'
            ? 'Remove Manga from Library'
            : 'Remove from Library'
        }
        message={`Are you sure you want to remove "${detail?.title || detail?.name || 'this title'}" from your library?`}
        confirmText="Remove from Library"
        confirmVariant="danger"
        iconType={
          type === 'movie'
            ? 'movie'
            : type === 'tv'
            ? 'tv'
            : type === 'anime'
            ? 'anime'
            : type === 'manga'
            ? 'manga'
            : 'trash'
        }
        itemPreview={{
          title: detail?.title || detail?.name || 'Untitled',
          subtitle: detail?.release_date || detail?.first_air_date || type?.toUpperCase(),
          image: detail?.poster_path,
          badge:
            type === 'movie'
              ? 'Movie'
              : type === 'tv'
              ? 'TV Series'
              : type === 'anime'
              ? 'Anime'
              : type === 'manga'
              ? 'Manga'
              : 'Library',
          badgeColor:
            type === 'movie'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
              : type === 'tv'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : type === 'anime'
              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
              : type === 'manga'
              ? 'bg-pink-500/20 text-pink-300 border border-pink-500/30'
              : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
        }}
        onConfirm={confirmRemoveFromWatchlist}
        onCancel={() => setShowRemoveConfirm(false)}
      />

    </div>
  );
}
