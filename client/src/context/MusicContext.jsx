import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import axios from 'axios';
import ConfirmModal from '../components/ConfirmModal';

const MusicContext = createContext();

export const useMusic = () => {
  const context = useContext(MusicContext);
  if (!context) {
    throw new Error('useMusic must be used within a MusicProvider');
  }
  return context;
};

// Helper: Check if track is sourced from YouTube
export const isYouTubeTrack = (track) => {
  if (!track) return false;
  return (
    track.source === 'youtube' ||
    (typeof track.id === 'string' && track.id.startsWith('yt_')) ||
    (typeof track.audio_url === 'string' && (track.audio_url.includes('youtube.com') || track.audio_url.includes('youtu.be'))) ||
    Boolean(track.youtube_id)
  );
};

// Helper: Extract 11-char YouTube Video ID
export const extractYouTubeId = (track) => {
  if (!track) return null;
  if (track.youtube_id) return track.youtube_id;
  if (typeof track.id === 'string' && track.id.startsWith('yt_')) {
    return track.id.replace('yt_', '');
  }
  if (typeof track.audio_url === 'string') {
    const match = track.audio_url.match(/(?:v=|\/embed\/|youtu\.be\/|\/v\/|\/e\/|watch\?v=)([^&?#/ ]{11})/);
    if (match) return match[1];
  }
  return null;
};

// Helper: Robust track locator by id (flexible string/number comparison), audio_url, or title/artist
export const findTrackIndex = (list, track) => {
  if (!Array.isArray(list) || !track) return -1;
  const tId = track.id != null ? String(track.id) : null;
  const tUrl = track.audio_url || null;
  const tTitle = track.title ? String(track.title).trim().toLowerCase() : null;
  const tArtist = track.artist ? String(track.artist).trim().toLowerCase() : null;

  return list.findIndex(item => {
    if (!item) return false;
    if (tId && item.id != null && String(item.id) === tId) return true;
    if (tUrl && item.audio_url && item.audio_url === tUrl) return true;
    if (tTitle && item.title && String(item.title).trim().toLowerCase() === tTitle) {
      if (!tArtist || !item.artist) return true;
      return String(item.artist).trim().toLowerCase() === tArtist;
    }
    return false;
  });
};

export const MusicProvider = ({ children }) => {
  const audioRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const isYtReadyRef = useRef(false);
  const pendingYtIdRef = useRef(null);
  const ytPollingRef = useRef(null);
  const bgAudioAnchorRef = useRef(null);
  const userInitiatedPauseRef = useRef(false);
  const currentTrackRef = useRef(null);
  const activeEngineRef = useRef('none'); // 'none' | 'html5' | 'youtube'

  // ── Favorites & Playlists State ──
  const [favorites, setFavorites] = useState(() => {
    try {
      const saved = localStorage.getItem('syncstream_favorites');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [playlists, setPlaylists] = useState(() => {
    try {
      const saved = localStorage.getItem('syncstream_user_playlists');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [currentTrack, setCurrentTrack] = useState(() => {
    try {
      const saved = localStorage.getItem('syncstream_last_track');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  currentTrackRef.current = currentTrack;

  const [queue, setQueue] = useState(() => {
    try {
      const saved = localStorage.getItem('syncstream_music_queue');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [queueIndex, setQueueIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  
  const [volume, setVolumeState] = useState(() => {
    try {
      const saved = localStorage.getItem('syncstream_music_vol');
      if (saved) {
        const val = parseFloat(saved);
        return isNaN(val) ? 0.85 : val;
      }
      return 0.85;
    } catch {
      return 0.85;
    }
  });
  
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState('none'); // 'none' | 'track' | 'queue'
  const [isShuffling, setIsShuffling] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [playbackError, setPlaybackError] = useState(null);
  const [songForPlaylistModal, setSongForPlaylistModal] = useState(null);
  const [modalTab, setModalTabState] = useState(() => {
    try {
      const saved = sessionStorage.getItem('syncstream_music_modal_tab');
      return saved && ['player', 'lyrics', 'queue'].includes(saved) ? saved : 'player';
    } catch {
      return 'player';
    }
  });

  const isLoopingRef = useRef(isLooping);
  isLoopingRef.current = isLooping;

  const queueRef = useRef(queue);
  queueRef.current = queue;

  const queueIndexRef = useRef(queueIndex);
  queueIndexRef.current = queueIndex;

  const isShufflingRef = useRef(isShuffling);
  isShufflingRef.current = isShuffling;

  const isTransitioningRef = useRef(false);

  const openAddToPlaylist = useCallback((song) => {
    if (song) {
      setSongForPlaylistModal(song);
    }
  }, []);

  const closeAddToPlaylist = useCallback(() => {
    setSongForPlaylistModal(null);
  }, []);

  const setModalTab = useCallback((tab) => {
    const validTab = ['player', 'lyrics', 'queue'].includes(tab) ? tab : 'player';
    setModalTabState(validTab);
    try {
      sessionStorage.setItem('syncstream_music_modal_tab', validTab);
    } catch (e) {}
  }, []);

  const openPlayerModal = useCallback(() => {
    setModalTab('player');
    setIsExpanded(true);
  }, [setModalTab]);

  const openLyricsModal = useCallback(() => {
    setModalTab('lyrics');
    setIsExpanded(true);
  }, [setModalTab]);

  const openQueueModal = useCallback(() => {
    setModalTab('queue');
    setIsExpanded(true);
  }, [setModalTab]);

  // Next Track forward declaration
  const nextTrackRef = useRef(null);

  // Play a single track and set as active queue (Dual-Engine: YouTube + HTML5)
  const playTrack = useCallback((track, trackList = null) => {
    if (!track) return;

    // 0. Update synchronous tracking refs immediately
    currentTrackRef.current = track;
    userInitiatedPauseRef.current = false;
    isTransitioningRef.current = false;

    setPlaybackError(null);
    setCurrentTrack(track);
    setCurrentTime(0);
    setDuration(track.duration || 0);

    if (trackList && trackList.length > 0) {
      queueRef.current = trackList;
      setQueue(trackList);
      const idx = findTrackIndex(trackList, track);
      const safeIdx = idx !== -1 ? idx : 0;
      queueIndexRef.current = safeIdx;
      setQueueIndex(safeIdx);
    } else {
      setQueue(prev => {
        const curList = queueRef.current?.length > 0 ? queueRef.current : prev;
        const exists = findTrackIndex(curList, track) !== -1;
        const updated = exists ? curList : [...curList, track];
        queueRef.current = updated;
        const curIdx = findTrackIndex(updated, track);
        const safeIdx = curIdx !== -1 ? curIdx : 0;
        queueIndexRef.current = safeIdx;
        setQueueIndex(safeIdx);
        return updated;
      });
    }

    // Engage mobile OS audio session anchor directly inside user gesture
    if (bgAudioAnchorRef.current) {
      bgAudioAnchorRef.current.play().catch(() => {});
    }

    if (isYouTubeTrack(track)) {
      activeEngineRef.current = 'youtube';

      // 1. Immediately and completely STOP and PURGE HTML5 audio engine
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
          audioRef.current.src = '';
        } catch (e) {}
      }

      // 2. Play on YouTube engine
      const ytId = extractYouTubeId(track);
      if (ytId) {
        setIsLoading(true);
        if (isYtReadyRef.current && ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
          try {
            const safeVol = isNaN(volume) ? 0.85 : volume;
            ytPlayerRef.current.setVolume(isMuted ? 0 : safeVol * 100);
            ytPlayerRef.current.loadVideoById(ytId);
            ytPlayerRef.current.playVideo();
            setIsPlaying(true);
          } catch (e) {
            console.warn('[YT Load Error]:', e);
          }
        } else {
          pendingYtIdRef.current = ytId;
        }
      }
    } else {
      activeEngineRef.current = 'html5';

      // 1. Immediately and completely STOP the YouTube player engine
      if (ytPlayerRef.current) {
        try {
          if (typeof ytPlayerRef.current.stopVideo === 'function') {
            ytPlayerRef.current.stopVideo();
          } else if (typeof ytPlayerRef.current.pauseVideo === 'function') {
            ytPlayerRef.current.pauseVideo();
          }
        } catch (e) {}
      }
      pendingYtIdRef.current = null;

      // 2. Play on HTML5 audio engine
      const audio = audioRef.current;
      if (audio && track.audio_url) {
        setIsLoading(true);
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch (e) {}

        audio.src = track.audio_url;
        const safeVol = isNaN(volume) ? 0.85 : volume;
        audio.volume = isMuted ? 0 : safeVol;

        audio.play().then(() => {
          setIsPlaying(true);
          setIsLoading(false);
        }).catch(err => {
          if (err.name !== 'AbortError') {
            console.warn('[Audio Playback Error]:', err.message);
            setIsPlaying(false);
          }
          setIsLoading(false);
        });
      }
    }

    try {
      localStorage.setItem('syncstream_last_track', JSON.stringify(track));
    } catch (e) {}
  }, [volume, isMuted]);

  // Seek to specific second across both engines
  const seek = useCallback((time) => {
    const clamped = Math.max(0, Math.min(time, duration || 0));
    setCurrentTime(clamped);

    if (isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube') {
      if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
        try {
          ytPlayerRef.current.seekTo(clamped, true);
        } catch (e) {}
      }
    } else {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = clamped;
      }
    }
  }, [duration]);

  // 10s Skip Forward
  const skipForward = useCallback((seconds = 10) => {
    const target = Math.min(currentTime + seconds, duration || 0);
    seek(target);
  }, [currentTime, duration, seek]);

  // 10s Skip Backward
  const skipBackward = useCallback((seconds = 10) => {
    const target = Math.max(currentTime - seconds, 0);
    seek(target);
  }, [currentTime, seek]);

  // Play entire queue starting at specific index
  const playQueue = useCallback((trackList, startIndex = 0) => {
    if (!trackList || trackList.length === 0) return;
    const safeStart = startIndex >= 0 && startIndex < trackList.length ? startIndex : 0;
    const target = trackList[safeStart] || trackList[0];
    queueRef.current = trackList;
    queueIndexRef.current = safeStart;
    setQueue(trackList);
    setQueueIndex(safeStart);
    playTrack(target, trackList);
  }, [playTrack]);

  // Next Track with robust dynamic track locator and anti-bounce
  const nextTrack = useCallback((manualSkip = false) => {
    const activeQueue = queueRef.current && queueRef.current.length > 0 ? queueRef.current : queue;
    if (!activeQueue || activeQueue.length === 0) return;

    if (isTransitioningRef.current && !manualSkip) return;
    isTransitioningRef.current = true;
    setTimeout(() => {
      isTransitioningRef.current = false;
    }, 650);

    // Dynamic resolution of currently active index in the queue
    let curIdx = findTrackIndex(activeQueue, currentTrackRef.current);
    if (curIdx === -1) {
      curIdx = queueIndexRef.current >= 0 && queueIndexRef.current < activeQueue.length ? queueIndexRef.current : 0;
    }

    let nextIndex = curIdx + 1;
    if (isShufflingRef.current && activeQueue.length > 1) {
      let rand = Math.floor(Math.random() * activeQueue.length);
      while (rand === curIdx && activeQueue.length > 1) {
        rand = Math.floor(Math.random() * activeQueue.length);
      }
      nextIndex = rand;
    } else if (nextIndex >= activeQueue.length) {
      if (isLoopingRef.current === 'queue' || manualSkip) {
        nextIndex = 0;
      } else {
        setIsPlaying(false);
        return;
      }
    }

    queueIndexRef.current = nextIndex;
    setQueueIndex(nextIndex);
    const nxt = activeQueue[nextIndex];
    if (nxt) {
      playTrack(nxt, activeQueue);
    }
  }, [queue, playTrack]);

  nextTrackRef.current = nextTrack;

  // Previous Track
  const prevTrack = useCallback((forcePrevious = false) => {
    if (!forcePrevious && currentTime > 3) {
      seek(0);
      return;
    }

    const activeQueue = queueRef.current && queueRef.current.length > 0 ? queueRef.current : queue;
    if (!activeQueue || activeQueue.length === 0) return;

    let curIdx = findTrackIndex(activeQueue, currentTrackRef.current);
    if (curIdx === -1) {
      curIdx = queueIndexRef.current >= 0 && queueIndexRef.current < activeQueue.length ? queueIndexRef.current : 0;
    }

    let prevIndex = curIdx - 1;
    if (prevIndex < 0) {
      prevIndex = activeQueue.length - 1;
    }

    queueIndexRef.current = prevIndex;
    setQueueIndex(prevIndex);
    const prv = activeQueue[prevIndex];
    if (prv) {
      playTrack(prv, activeQueue);
    }
  }, [currentTime, queue, seek, playTrack]);

  // Synchronize queue order when a playlist or favorites list is sorted or reordered
  const syncQueueOrder = useCallback((newTrackList) => {
    if (!Array.isArray(newTrackList) || newTrackList.length === 0) return;
    const curIdx = findTrackIndex(newTrackList, currentTrackRef.current);
    if (curIdx !== -1) {
      queueRef.current = newTrackList;
      queueIndexRef.current = curIdx;
      setQueue(newTrackList);
      setQueueIndex(curIdx);
    }
  }, []);

  // Toggle Play / Pause for dual engine
  const togglePlay = useCallback(() => {
    if (!currentTrack && queue.length > 0) {
      playTrack(queue[0], queue);
      return;
    }

    if (!currentTrack) return;

    if (isYouTubeTrack(currentTrack)) {
      activeEngineRef.current = 'youtube';
      // Ensure HTML5 audio is stopped
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
          audioRef.current.src = '';
        } catch (e) {}
      }
      if (ytPlayerRef.current && typeof ytPlayerRef.current.getPlayerState === 'function') {
        try {
          const state = ytPlayerRef.current.getPlayerState();
          if (state === 1 || isPlaying) {
            userInitiatedPauseRef.current = true;
            ytPlayerRef.current.pauseVideo();
            setIsPlaying(false);
            if (bgAudioAnchorRef.current) {
              bgAudioAnchorRef.current.pause();
            }
          } else {
            userInitiatedPauseRef.current = false;
            ytPlayerRef.current.playVideo();
            setIsPlaying(true);
            if (bgAudioAnchorRef.current) {
              bgAudioAnchorRef.current.play().catch(() => {});
            }
          }
        } catch (e) {
          console.warn('[YT Toggle Error]:', e);
        }
      }
    } else {
      activeEngineRef.current = 'html5';
      // Ensure YouTube player is stopped
      if (ytPlayerRef.current && typeof ytPlayerRef.current.stopVideo === 'function') {
        try { ytPlayerRef.current.stopVideo(); } catch (e) {}
      }
      const audio = audioRef.current;
      if (!audio) return;

      if (audio.paused) {
        userInitiatedPauseRef.current = false;
        if (!audio.src || audio.src !== currentTrack.audio_url) {
          audio.src = currentTrack.audio_url;
        }
        audio.play().then(() => setIsPlaying(true)).catch(console.error);
        if (bgAudioAnchorRef.current) {
          bgAudioAnchorRef.current.play().catch(() => {});
        }
      } else {
        userInitiatedPauseRef.current = true;
        audio.pause();
        setIsPlaying(false);
        if (bgAudioAnchorRef.current) {
          bgAudioAnchorRef.current.pause();
        }
      }
    }
  }, [currentTrack, queue, isPlaying, playTrack]);

  // Add Track to Queue
  const addToQueue = useCallback((track) => {
    if (!track) return;
    setQueue(prev => {
      const exists = prev.some(t => t.id === track.id);
      if (exists) return prev;
      return [...prev, track];
    });
  }, []);

  // Remove from Queue
  const removeFromQueue = useCallback((index) => {
    setQueue(prev => prev.filter((_, i) => i !== index));
    if (index < queueIndex) {
      setQueueIndex(prev => Math.max(0, prev - 1));
    }
  }, [queueIndex]);

  // Close / Dismiss Player completely
  const closePlayer = useCallback(() => {
    userInitiatedPauseRef.current = true;
    activeEngineRef.current = 'none';
    currentTrackRef.current = null;
    if (bgAudioAnchorRef.current) {
      bgAudioAnchorRef.current.pause();
    }

    try {
      if (typeof document !== 'undefined') {
        const doc = document;
        if (doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement) {
          const exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
          if (exit) exit.call(doc);
        }
      }
    } catch (e) {}

    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.src = '';
      } catch (e) {}
    }

    if (ytPlayerRef.current) {
      try {
        if (typeof ytPlayerRef.current.stopVideo === 'function') {
          ytPlayerRef.current.stopVideo();
        } else if (typeof ytPlayerRef.current.pauseVideo === 'function') {
          ytPlayerRef.current.pauseVideo();
        }
      } catch (e) {}
    }

    setCurrentTrack(null);
    setIsPlaying(false);
    setIsExpanded(false);
    setCurrentTime(0);
    setDuration(0);
    try {
      localStorage.removeItem('syncstream_last_track');
    } catch (e) {}
  }, []);

  // Clear Queue
  const clearQueue = useCallback(() => {
    setQueue(currentTrack ? [currentTrack] : []);
    setQueueIndex(0);
  }, [currentTrack]);

  // Volume Controller for both engines
  const setVolume = useCallback((val) => {
    const parsed = parseFloat(val);
    const clamped = isNaN(parsed) ? 0.85 : Math.max(0, Math.min(1, parsed));
    setVolumeState(clamped);

    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }

    if (ytPlayerRef.current && typeof ytPlayerRef.current.setVolume === 'function') {
      try {
        ytPlayerRef.current.setVolume(clamped * 100);
      } catch (e) {}
    }

    if (clamped > 0 && isMuted) {
      setIsMuted(false);
    }
    try {
      localStorage.setItem('syncstream_music_vol', clamped.toString());
    } catch (e) {}
  }, [isMuted]);

  // Toggle Mute
  const toggleMute = useCallback(() => {
    if (isMuted) {
      const safeVol = isNaN(volume) ? 0.85 : volume;
      if (audioRef.current) audioRef.current.volume = safeVol;
      if (ytPlayerRef.current && typeof ytPlayerRef.current.unMute === 'function') {
        try {
          ytPlayerRef.current.unMute();
          ytPlayerRef.current.setVolume(safeVol * 100);
        } catch (e) {}
      }
      setIsMuted(false);
    } else {
      if (audioRef.current) audioRef.current.volume = 0;
      if (ytPlayerRef.current && typeof ytPlayerRef.current.mute === 'function') {
        try {
          ytPlayerRef.current.mute();
        } catch (e) {}
      }
      setIsMuted(true);
    }
  }, [isMuted, volume]);

  // Toggle Loop
  const toggleLoop = useCallback(() => {
    setIsLooping(prev => {
      if (prev === 'none') return 'track';
      if (prev === 'track') return 'queue';
      return 'none';
    });
  }, []);

  // Toggle Shuffle
  const toggleShuffle = useCallback(() => {
    setIsShuffling(prev => !prev);
  }, []);

  // Initialize YouTube IFrame API lazily when a YouTube track is active
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isYouTubeTrack(currentTrack) && !pendingYtIdRef.current && !ytPlayerRef.current && !window.YT) {
      return;
    }

    const initYT = () => {
      if (ytPlayerRef.current || !window.YT || !window.YT.Player) return;
      try {
        ytPlayerRef.current = new window.YT.Player('syncstream-hidden-yt-iframe', {
          height: '160',
          width: '160',
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
            enablejsapi: 1,
            widget_referrer: window.location.origin
          },
          events: {
            onReady: (event) => {
              isYtReadyRef.current = true;
              const safeVol = isNaN(volume) ? 0.85 : volume;
              try {
                event.target.setVolume(isMuted ? 0 : safeVol * 100);
              } catch (e) {}
              if (pendingYtIdRef.current) {
                const vid = pendingYtIdRef.current;
                pendingYtIdRef.current = null;
                if (isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube') {
                  try {
                    event.target.loadVideoById(vid);
                    event.target.playVideo();
                  } catch (e) {}
                }
              }
            },
            onStateChange: (event) => {
              // 1 = PLAYING, 2 = PAUSED, 3 = BUFFERING, 0 = ENDED
              if (event.data === 1) {
                // GUARD: If active engine is NOT YouTube or current track is NOT YouTube, STOP YouTube immediately!
                if (!isYouTubeTrack(currentTrackRef.current) || activeEngineRef.current !== 'youtube') {
                  try {
                    ytPlayerRef.current?.stopVideo();
                  } catch (e) {}
                  return;
                }
                userInitiatedPauseRef.current = false;
                setIsPlaying(true);
                setIsLoading(false);
                setPlaybackError(null);
                const d = ytPlayerRef.current?.getDuration?.();
                if (d && d > 0) setDuration(d);
                if (bgAudioAnchorRef.current && bgAudioAnchorRef.current.paused) {
                  bgAudioAnchorRef.current.play().catch(() => {});
                }
              } else if (event.data === 2) {
                // Paused state: check if paused because video reached end
                const cur = ytPlayerRef.current?.getCurrentTime?.() || 0;
                const dur = ytPlayerRef.current?.getDuration?.() || currentTrackRef.current?.duration || 0;
                if (dur > 1 && cur >= dur - 1.2 && !isTransitioningRef.current) {
                  if (isLoopingRef.current === 'track') {
                    try {
                      ytPlayerRef.current?.seekTo(0, true);
                      ytPlayerRef.current?.playVideo();
                    } catch (e) {}
                  } else {
                    nextTrackRef.current?.(false);
                  }
                  return;
                }

                // If paused but user did NOT initiate the pause (e.g. screen lock / background auto-pause)
                // ONLY re-trigger if current track is an active YouTube track and not at the end of the video!
                if (!userInitiatedPauseRef.current && isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube') {
                  try {
                    ytPlayerRef.current?.playVideo();
                  } catch (e) {}
                  setIsPlaying(true);
                  if (bgAudioAnchorRef.current && bgAudioAnchorRef.current.paused) {
                    bgAudioAnchorRef.current.play().catch(() => {});
                  }
                } else {
                  if (activeEngineRef.current === 'youtube') {
                    setIsPlaying(false);
                    setIsLoading(false);
                  }
                }
              } else if (event.data === 3) {
                if (activeEngineRef.current === 'youtube') {
                  setIsLoading(true);
                }
              } else if (event.data === 0) {
                if (activeEngineRef.current === 'youtube') {
                  setIsPlaying(false);
                  if (isLoopingRef.current === 'track') {
                    try {
                      ytPlayerRef.current.seekTo(0, true);
                      ytPlayerRef.current.playVideo();
                    } catch (e) {}
                  } else if (nextTrackRef.current) {
                    nextTrackRef.current(false);
                  }
                }
              }
            },
            onError: (err) => {
              if (activeEngineRef.current === 'youtube') {
                console.warn('[YouTube Player Event Error]:', err.data);
                setIsLoading(false);
                setIsPlaying(false);
                setPlaybackError('Unable to stream this YouTube track.');
              }
            }
          }
        });
      } catch (err) {
        console.warn('YouTube Player init error:', err.message);
      }
    };

    if (!window.YT) {
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        const firstScriptTag = document.getElementsByTagName('script')[0];
        firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);
      }
      window.onYouTubeIframeAPIReady = () => {
        initYT();
      };
    } else if (window.YT.loaded) {
      initYT();
    } else {
      window.onYouTubeIframeAPIReady = () => {
        initYT();
      };
    }
  }, [currentTrack, volume, isMuted]);

  // Polling for YouTube player playback time, duration and background watchdog
  useEffect(() => {
    if (isPlaying && isYouTubeTrack(currentTrack) && activeEngineRef.current === 'youtube') {
      ytPollingRef.current = setInterval(() => {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function') {
          try {
            // Guard: If switched away from YouTube, stop immediately and return
            if (!isYouTubeTrack(currentTrackRef.current) || activeEngineRef.current !== 'youtube') {
              ytPlayerRef.current.stopVideo();
              return;
            }
            const cur = ytPlayerRef.current.getCurrentTime() || 0;
            const dur = ytPlayerRef.current.getDuration() || currentTrackRef.current?.duration || 0;
            setCurrentTime(cur);
            if (dur > 0) setDuration(dur);

            // Autoplay completion watchdog: Detect track finish even if onStateChange event 0 was skipped
            if (dur > 1 && cur >= dur - 0.75 && !isTransitioningRef.current) {
              if (isLoopingRef.current === 'track') {
                try {
                  ytPlayerRef.current.seekTo(0, true);
                  ytPlayerRef.current.playVideo();
                } catch (e) {}
              } else {
                nextTrackRef.current?.(false);
              }
              return;
            }

            // Auto-pause Watchdog: If user didn't pause, but YouTube state is paused in mid-track, resume
            if (
              !userInitiatedPauseRef.current &&
              isYouTubeTrack(currentTrackRef.current) &&
              activeEngineRef.current === 'youtube' &&
              typeof ytPlayerRef.current.getPlayerState === 'function'
            ) {
              const state = ytPlayerRef.current.getPlayerState();
              if (state === 2 && (dur === 0 || cur < dur - 1.5)) {
                ytPlayerRef.current.playVideo();
              }
            }
          } catch (e) {}
        }
      }, 500);
    } else {
      if (ytPollingRef.current) {
        clearInterval(ytPollingRef.current);
        ytPollingRef.current = null;
      }
    }
    return () => {
      if (ytPollingRef.current) {
        clearInterval(ytPollingRef.current);
        ytPollingRef.current = null;
      }
    };
  }, [isPlaying, currentTrack]);

  // Safe Mount & Initialization of HTML5 Audio Engine
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.preload = 'metadata';
      const safeVol = isNaN(volume) ? 0.85 : volume;
      audioRef.current.volume = safeVol;
    }

    const audio = audioRef.current;

    const handleTimeUpdate = () => {
      if (activeEngineRef.current === 'html5') {
        setCurrentTime(audio.currentTime);
        // Autoplay completion watchdog for HTML5: advance if audio reaches end of duration
        if (
          !isTransitioningRef.current &&
          audio.duration > 0 &&
          audio.currentTime >= audio.duration - 0.25 &&
          isLoopingRef.current !== 'track'
        ) {
          nextTrackRef.current?.(false);
        }
      }
    };
    const handleLoadedMetadata = () => {
      if (activeEngineRef.current === 'html5') {
        setDuration(audio.duration || currentTrackRef.current?.duration || 0);
        setIsLoading(false);
      }
    };
    const handleWaiting = () => {
      if (activeEngineRef.current === 'html5') setIsLoading(true);
    };
    const handleCanPlay = () => {
      if (activeEngineRef.current === 'html5') setIsLoading(false);
    };
    const handlePlaying = () => {
      // Guard: If currently on YouTube engine, HTML5 audio MUST NOT play!
      if (activeEngineRef.current !== 'html5' || isYouTubeTrack(currentTrackRef.current)) {
        try {
          audio.pause();
          audio.currentTime = 0;
          audio.src = '';
        } catch (e) {}
        return;
      }
      setIsPlaying(true);
      setIsLoading(false);
      setPlaybackError(null);
    };
    const handlePause = () => {
      if (activeEngineRef.current === 'html5') {
        setIsPlaying(false);
      }
    };
    const handleEnded = () => {
      if (activeEngineRef.current !== 'html5') return;
      if (isLoopingRef.current === 'track') {
        audio.currentTime = 0;
        audio.play().catch(console.error);
      } else {
        nextTrackRef.current?.(false);
      }
    };
    const handleError = (e) => {
      if (activeEngineRef.current === 'html5' && !isYouTubeTrack(currentTrackRef.current)) {
        console.warn('Audio playback stream error:', e);
        setIsLoading(false);
        setIsPlaying(false);
        setPlaybackError('Unable to stream this audio track.');
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
    };
  }, [isLooping, nextTrack, currentTrack, volume]);

  // ── Sync DOM Background Audio Anchor with Playback State ──
  useEffect(() => {
    const anchor = bgAudioAnchorRef.current;
    if (!anchor) return;
    try {
      anchor.volume = 0.001; // Inaudible anchor holding mobile OS audio thread
    } catch (e) {}
    if (isPlaying && !userInitiatedPauseRef.current) {
      anchor.play().catch(() => {});
    } else {
      anchor.pause();
    }
  }, [isPlaying]);

  // ── Mobile Background Resilience (Tab Switch / Screen Lock / Inactivity) ──
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const handleBackgroundEvent = () => {
      // If actively playing and not paused by user
      if (isPlaying && !userInitiatedPauseRef.current) {
        if (bgAudioAnchorRef.current && bgAudioAnchorRef.current.paused) {
          bgAudioAnchorRef.current.play().catch(() => {});
        }

        if (isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube' && ytPlayerRef.current) {
          try {
            ytPlayerRef.current.playVideo();
          } catch (e) {}

          // Defensive sequential re-triggers for delayed auto-pause
          setTimeout(() => {
            if (!userInitiatedPauseRef.current && isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube' && ytPlayerRef.current?.getPlayerState?.() === 2) {
              try { ytPlayerRef.current.playVideo(); } catch (e) {}
            }
          }, 100);

          setTimeout(() => {
            if (!userInitiatedPauseRef.current && isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube' && ytPlayerRef.current?.getPlayerState?.() === 2) {
              try { ytPlayerRef.current.playVideo(); } catch (e) {}
            }
          }, 400);

          setTimeout(() => {
            if (!userInitiatedPauseRef.current && isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube' && ytPlayerRef.current?.getPlayerState?.() === 2) {
              try { ytPlayerRef.current.playVideo(); } catch (e) {}
            }
          }, 900);
        }
      }
    };

    const handleForegroundEvent = () => {
      if (isPlaying && !userInitiatedPauseRef.current && isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube') {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.getPlayerState === 'function') {
          try {
            const state = ytPlayerRef.current.getPlayerState();
            if (state === 2) {
              ytPlayerRef.current.playVideo();
            }
          } catch (e) {}
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        handleBackgroundEvent();
      } else {
        handleForegroundEvent();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', handleBackgroundEvent);
    window.addEventListener('blur', handleBackgroundEvent);
    window.addEventListener('focus', handleForegroundEvent);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', handleBackgroundEvent);
      window.removeEventListener('blur', handleBackgroundEvent);
      window.removeEventListener('focus', handleForegroundEvent);
    };
  }, [isPlaying, currentTrack]);

  // ── Standard Web MediaSession API (Lockscreen, Bluetooth & Notification Controls) ──
  useEffect(() => {
    if (typeof window === 'undefined' || !('mediaSession' in navigator) || !currentTrack) return;

    try {
      const artwork = currentTrack.image ? [
        { src: currentTrack.image, sizes: '96x96', type: 'image/jpeg' },
        { src: currentTrack.image, sizes: '128x128', type: 'image/jpeg' },
        { src: currentTrack.image, sizes: '192x192', type: 'image/jpeg' },
        { src: currentTrack.image, sizes: '256x256', type: 'image/jpeg' },
        { src: currentTrack.image, sizes: '512x512', type: 'image/jpeg' }
      ] : [];

      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: currentTrack.title || 'SyncStream Music',
        artist: currentTrack.artist || 'SyncStream',
        album: currentTrack.album || 'SyncStream Library',
        artwork
      });

      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      if (duration > 0 && typeof navigator.mediaSession.setPositionState === 'function') {
        try {
          navigator.mediaSession.setPositionState({
            duration: Math.max(duration, 1),
            playbackRate: 1.0,
            position: Math.min(Math.max(currentTime, 0), duration)
          });
        } catch (e) {}
      }
    } catch (err) {
      console.warn('MediaSession update warning:', err);
    }
  }, [currentTrack, isPlaying, duration, currentTime]);

  // MediaSession Action Handlers (Play / Pause / Next / Prev / Seek)
  useEffect(() => {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;

    const actionHandlers = [
      ['play', () => {
        userInitiatedPauseRef.current = false;
        if (isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube') {
          try {
            ytPlayerRef.current?.playVideo();
          } catch (e) {}
          setIsPlaying(true);
          if (bgAudioAnchorRef.current) {
            bgAudioAnchorRef.current.play().catch(() => {});
          }
        } else {
          togglePlay();
        }
      }],
      ['pause', () => {
        userInitiatedPauseRef.current = true;
        if (isYouTubeTrack(currentTrackRef.current) && activeEngineRef.current === 'youtube') {
          try {
            ytPlayerRef.current?.pauseVideo();
          } catch (e) {}
          setIsPlaying(false);
          if (bgAudioAnchorRef.current) {
            bgAudioAnchorRef.current.pause();
          }
        } else {
          togglePlay();
        }
      }],
      ['previoustrack', () => { prevTrack(); }],
      ['nexttrack', () => { nextTrack(); }],
      ['seekto', (details) => { if (details.seekTime !== undefined) seek(details.seekTime); }],
      ['seekbackward', (details) => { skipBackward(details.seekOffset || 10); }],
      ['seekforward', (details) => { skipForward(details.seekOffset || 10); }],
      ['stop', () => { closePlayer(); }]
    ];

    for (const [action, handler] of actionHandlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch (e) {}
    }

    return () => {
      for (const [action] of actionHandlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch (e) {}
      }
    };
  }, [isPlaying, currentTrack, togglePlay, prevTrack, nextTrack, seek, skipBackward, skipForward, closePlayer]);

  // Sync queue to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('syncstream_music_queue', JSON.stringify(queue));
    } catch (e) {}
  }, [queue]);

  // Fetch user favorites and playlists from server on mount / token change
  const refreshLibrary = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return;

    try {
      const [favRes, playRes] = await Promise.allSettled([
        axios.get('/api/music/favorites'),
        axios.get('/api/music/playlists')
      ]);

      if (favRes.status === 'fulfilled' && Array.isArray(favRes.value.data)) {
        let serverFavs = favRes.value.data;
        try {
          const savedOrder = localStorage.getItem('syncstream_favorites_order');
          if (savedOrder) {
            const orderIds = JSON.parse(savedOrder);
            if (Array.isArray(orderIds)) {
              serverFavs.sort((a, b) => {
                const idxA = orderIds.indexOf(a.id);
                const idxB = orderIds.indexOf(b.id);
                if (idxA !== -1 && idxB !== -1) return idxA - idxB;
                if (idxA !== -1) return -1;
                if (idxB !== -1) return 1;
                return 0;
              });
            }
          }
        } catch (e) {}
        setFavorites(serverFavs);
        localStorage.setItem('syncstream_favorites', JSON.stringify(favRes.value.data));
      }

      if (playRes.status === 'fulfilled' && Array.isArray(playRes.value.data)) {
        setPlaylists(playRes.value.data);
        localStorage.setItem('syncstream_user_playlists', JSON.stringify(playRes.value.data));
      }
    } catch (e) {
      console.warn('Library sync failed:', e.message);
    }
  }, []);

  useEffect(() => {
    refreshLibrary();
  }, [refreshLibrary]);

  // Is Favorite Check
  const isFavorite = useCallback((songId) => {
    if (!songId) return false;
    return favorites.some(f => f.id === songId);
  }, [favorites]);

  // State for Confirmation Dialog when removing song from Favorites
  const [favoriteToRemove, setFavoriteToRemove] = useState(null);

  // Directly perform favorite removal after user confirms
  const confirmRemoveFavorite = useCallback(async (song) => {
    if (!song || !song.id) return;
    const updated = favorites.filter(f => f.id !== song.id);
    setFavorites(updated);
    try {
      localStorage.setItem('syncstream_favorites', JSON.stringify(updated));
    } catch (e) {}

    const token = localStorage.getItem('token');
    if (token) {
      try {
        await axios.delete(`/api/music/favorites/${song.id}`);
      } catch (err) {
        console.warn('Failed to sync favorite on server:', err.message);
      }
    }
    setFavoriteToRemove(null);
  }, [favorites]);

  // Toggle Favorite: If already favorite, triggers confirmation dialog. If not, adds immediately!
  const toggleFavorite = useCallback(async (song, skipConfirm = false) => {
    if (!song || !song.id) return;
    const exists = favorites.some(f => f.id === song.id);
    
    if (exists) {
      if (skipConfirm) {
        await confirmRemoveFavorite(song);
      } else {
        setFavoriteToRemove(song);
      }
      return;
    }

    // Adding to Favorites - Instant without prompt
    const updated = [{ ...song, media_type: 'music' }, ...favorites];
    setFavorites(updated);
    try {
      localStorage.setItem('syncstream_favorites', JSON.stringify(updated));
    } catch (e) {}

    const token = localStorage.getItem('token');
    if (token) {
      try {
        await axios.post('/api/music/favorites', { song });
      } catch (err) {
        console.warn('Failed to sync favorite on server:', err.message);
      }
    }
  }, [favorites, confirmRemoveFavorite]);

  // Reorder user favorite songs
  const reorderFavorites = useCallback((newFavorites) => {
    if (!Array.isArray(newFavorites)) return;
    setFavorites(newFavorites);
    try {
      localStorage.setItem('syncstream_favorites', JSON.stringify(newFavorites));
      localStorage.setItem('syncstream_favorites_order', JSON.stringify(newFavorites.map(s => s.id)));
    } catch (e) {}
  }, []);

  // Create Playlist
  const createPlaylist = useCallback(async (name, description = '') => {
    if (!name || !name.trim()) return null;
    const token = localStorage.getItem('token');
    
    if (token) {
      try {
        const res = await axios.post('/api/music/playlists', { name: name.trim(), description });
        const newPl = res.data;
        setPlaylists(prev => [newPl, ...prev]);
        return newPl;
      } catch (err) {
        console.warn('Server playlist creation failed, saving locally:', err.message);
      }
    }

    const localPl = {
      id: `pl-${Date.now()}`,
      name: name.trim(),
      description: description.trim(),
      track_count: 0,
      cover_image: null,
      created_at: new Date().toISOString()
    };
    setPlaylists(prev => {
      const updated = [localPl, ...prev];
      try {
        localStorage.setItem('syncstream_user_playlists', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    return localPl;
  }, []);

  // Delete Playlist
  const deletePlaylist = useCallback(async (playlistId) => {
    if (!playlistId) return;
    setPlaylists(prev => {
      const updated = prev.filter(p => p.id !== playlistId);
      try {
        localStorage.setItem('syncstream_user_playlists', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    const token = localStorage.getItem('token');
    if (token && typeof playlistId === 'number') {
      try {
        await axios.delete(`/api/music/playlists/${playlistId}`);
      } catch (e) {}
    }
  }, []);

  // Update / Edit Playlist Name & Description
  const updatePlaylist = useCallback(async (playlistId, name, description = '') => {
    if (!playlistId || !name || !name.trim()) return false;
    const cleanName = name.trim();
    const cleanDesc = description.trim();

    setPlaylists(prev => {
      const updated = prev.map(p => {
        if (p.id === playlistId) {
          return { ...p, name: cleanName, description: cleanDesc };
        }
        return p;
      });
      try {
        localStorage.setItem('syncstream_user_playlists', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });

    const token = localStorage.getItem('token');
    if (token && typeof playlistId === 'number') {
      try {
        await axios.put(`/api/music/playlists/${playlistId}`, { name: cleanName, description: cleanDesc });
        return true;
      } catch (e) {
        console.warn('Failed to update playlist on server:', e.message);
      }
    }
    return true;
  }, []);

  // Add Song to Playlist
  const addSongToPlaylist = useCallback(async (playlistId, song) => {
    if (!playlistId || !song) return false;

    setPlaylists(prev => prev.map(p => {
      if (p.id === playlistId) {
        return {
          ...p,
          track_count: (p.track_count || 0) + 1,
          cover_image: song.image || song.poster_path || p.cover_image
        };
      }
      return p;
    }));

    const token = localStorage.getItem('token');
    if (token && typeof playlistId === 'number') {
      try {
        await axios.post(`/api/music/playlists/${playlistId}/songs`, { song });
        return true;
      } catch (err) {
        console.warn('Failed to add song to server playlist:', err.message);
      }
    }
    return true;
  }, []);

  // Remove Song from Playlist
  const removeSongFromPlaylist = useCallback(async (playlistId, songId) => {
    if (!playlistId || !songId) return;

    setPlaylists(prev => prev.map(p => {
      if (p.id === playlistId) {
        return {
          ...p,
          track_count: Math.max(0, (p.track_count || 1) - 1)
        };
      }
      return p;
    }));

    const token = localStorage.getItem('token');
    if (token && typeof playlistId === 'number') {
      try {
        await axios.delete(`/api/music/playlists/${playlistId}/songs/${songId}`);
      } catch (e) {}
    }
  }, []);

  const value = {
    currentTrack,
    queue,
    queueIndex,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isLooping,
    isShuffling,
    isLoading,
    isExpanded,
    playbackError,
    modalTab,
    songForPlaylistModal,
    openAddToPlaylist,
    closeAddToPlaylist,
    favorites,
    playlists,
    isFavorite,
    toggleFavorite,
    confirmRemoveFavorite,
    favoriteToRemove,
    setFavoriteToRemove,
    reorderFavorites,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addSongToPlaylist,
    removeSongFromPlaylist,
    refreshLibrary,
    setModalTab,
    openPlayerModal,
    openLyricsModal,
    openQueueModal,
    playTrack,
    playQueue,
    togglePlay,
    seek,
    skipForward,
    skipBackward,
    nextTrack,
    prevTrack,
    syncQueueOrder,
    addToQueue,
    removeFromQueue,
    clearQueue,
    setVolume,
    toggleMute,
    toggleLoop,
    toggleShuffle,
    setIsExpanded,
    closePlayer
  };

  return (
    <MusicContext.Provider value={value}>
      {children}

      {/* Global Confirmation Alert Box for Removing Song from Favorites */}
      <ConfirmModal
        isOpen={Boolean(favoriteToRemove)}
        title="Remove from Favorites"
        message={`Are you sure you want to remove "${favoriteToRemove?.title || 'this track'}" from your favorite songs?`}
        confirmText="Remove from Favorites"
        confirmVariant="danger"
        iconType="heart"
        itemPreview={favoriteToRemove ? {
          title: favoriteToRemove.title,
          subtitle: favoriteToRemove.artist,
          image: favoriteToRemove.image,
          badge: 'Liked Track',
          badgeColor: 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
        } : null}
        onConfirm={() => confirmRemoveFavorite(favoriteToRemove)}
        onCancel={() => setFavoriteToRemove(null)}
      />

      {/* In-DOM Audio Anchor for mobile OS audio session keep-alive */}
      <audio
        ref={bgAudioAnchorRef}
        loop
        playsInline
        preload="auto"
        src="data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA"
        style={{
          position: 'fixed',
          bottom: 0,
          right: 0,
          width: '1px',
          height: '1px',
          opacity: 0.01,
          pointerEvents: 'none',
          zIndex: 1
        }}
        aria-hidden="true"
      />

      {/* Invisible YouTube Iframe Engine (Kept active in live DOM tree for uninterrupted background playback) */}
      <div
        id="syncstream-hidden-yt-container"
        style={{
          position: 'fixed',
          bottom: 0,
          right: 0,
          width: '200px',
          height: '200px',
          opacity: 0.01,
          pointerEvents: 'none',
          zIndex: 1,
          clipPath: 'inset(99%)',
          overflow: 'hidden'
        }}
        aria-hidden="true"
      >
        <div id="syncstream-hidden-yt-iframe" />
      </div>
    </MusicContext.Provider>
  );
};
