import React, { useState, useEffect, useRef } from 'react';
import { Loader2, MonitorOff, Maximize, Minimize, Keyboard } from 'lucide-react';
import { isEditableKeyboardTarget, resolvePlayerKeyAction, dispatchEmbedPostMessage } from '../utils/playerShortcuts';

export default function EmbedPlayer({ embedUrl, title, initialTime = 0, syncEvent = null, onProgressUpdate = null }) {
  const [loading, setLoading] = useState(true);
  const iframeRef = useRef(null);
  const containerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [keyOsd, setKeyOsd] = useState(null);

  const isPlayingRef = useRef(true);
  const isMutedRef = useRef(false);
  const volumeRef = useRef(1);
  const trackedTimeRef = useRef(Number(initialTime) || 0);
  const keyOsdTimerRef = useRef(null);
  const keyHandlersRef = useRef(null);

  const showOsd = (label) => {
    setKeyOsd({ label, key: Date.now() });
    if (keyOsdTimerRef.current) clearTimeout(keyOsdTimerRef.current);
    keyOsdTimerRef.current = setTimeout(() => setKeyOsd(null), 950);
  };

  useEffect(() => {
    trackedTimeRef.current = Number(initialTime) || 0;
  }, [initialTime, embedUrl]);

  // Keep lightweight estimated playback clock when actively viewing embed so ±10s relay has an accurate baseline
  useEffect(() => {
    if (!embedUrl) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && isPlayingRef.current) {
        trackedTimeRef.current += 1;
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [embedUrl]);

  // PostMessage listener for external streaming embeds (Playerjs, Plyr, JW, Artplayer, custom)
  useEffect(() => {
    const handleWindowMessage = (e) => {
      try {
        let payload = e.data;
        if (typeof payload === 'string' && (payload.startsWith('{') || payload.startsWith('['))) {
          payload = JSON.parse(payload);
        }
        if (!payload) return;

        const evtName = String(payload.event || payload.type || payload.data?.event || '').toLowerCase();
        if (evtName === 'play' || evtName === 'playing') isPlayingRef.current = true;
        if (evtName === 'pause' || evtName === 'paused') isPlayingRef.current = false;

        const timeVal = payload.currentTime ?? payload.time ?? payload.progress ?? payload.data?.currentTime ?? payload.data?.time;
        const durVal = payload.duration ?? payload.data?.duration;

        if (typeof timeVal === 'number' && timeVal >= 0) {
          trackedTimeRef.current = Math.floor(timeVal);
          if (onProgressUpdate) {
            onProgressUpdate(Math.floor(timeVal), durVal ? Math.floor(durVal) : 0);
          }
        }
      } catch {
        // Silently ignore non-JSON messages
      }
    };

    window.addEventListener('message', handleWindowMessage);
    return () => window.removeEventListener('message', handleWindowMessage);
  }, [onProgressUpdate]);

  // Trigger clean loading overlay whenever stream source / server changes (with 2.0s safety timeout)
  useEffect(() => {
    if (embedUrl) {
      setLoading(true);
      isPlayingRef.current = true;
      const safetyTimer = setTimeout(() => {
        setLoading(false);
      }, 2000);
      return () => clearTimeout(safetyTimer);
    }
  }, [embedUrl]);

  // Relay Watch Party playback synchronization commands (Play, Pause, Seek) to embed iframe
  useEffect(() => {
    if (!syncEvent || !iframeRef.current?.contentWindow) return;
    const cw = iframeRef.current.contentWindow;
    const { event, time } = syncEvent;

    if (event === 'play') {
      isPlayingRef.current = true;
      dispatchEmbedPostMessage(cw, 'play');
    } else if (event === 'pause') {
      isPlayingRef.current = false;
      dispatchEmbedPostMessage(cw, 'pause');
    } else if (event === 'seek' && typeof time === 'number') {
      trackedTimeRef.current = Math.max(0, time);
      dispatchEmbedPostMessage(cw, 'seek', { time, delta: 0 });
    }
  }, [syncEvent]);

  // Track Fullscreen state changes (ESC key, browser exit, etc.)
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      if (containerRef.current.requestFullscreen) {
        containerRef.current.requestFullscreen().catch((err) => console.error(err));
      } else if (containerRef.current.webkitRequestFullscreen) {
        containerRef.current.webkitRequestFullscreen();
      } else if (containerRef.current.msRequestFullscreen) {
        containerRef.current.msRequestFullscreen();
      }
      showOsd('Fullscreen');
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch((err) => console.error(err));
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen();
      }
      showOsd('Exit Fullscreen');
    }
  };

  keyHandlersRef.current = {
    handleKeyAction: (action) => {
      const cw = iframeRef.current?.contentWindow;

      if (action.type === 'toggle_fullscreen') {
        toggleFullscreen();
        return;
      }

      if (action.type === 'toggle_play') {
        const nextPlay = !isPlayingRef.current;
        isPlayingRef.current = nextPlay;
        dispatchEmbedPostMessage(cw, nextPlay ? 'play' : 'pause');
        showOsd(nextPlay ? 'Play' : 'Pause');
        return;
      }

      if (action.type === 'seek_relative') {
        const nextTime = Math.max(0, trackedTimeRef.current + action.delta);
        trackedTimeRef.current = nextTime;
        dispatchEmbedPostMessage(cw, 'seek', { time: nextTime, delta: action.delta });
        showOsd(action.delta < 0 ? `Rewind ${action.delta}s` : `Forward +${action.delta}s`);
        return;
      }

      if (action.type === 'toggle_mute') {
        const nextMute = !isMutedRef.current;
        isMutedRef.current = nextMute;
        dispatchEmbedPostMessage(cw, 'mute', nextMute);
        showOsd(nextMute ? 'Muted' : 'Unmuted');
        return;
      }

      if (action.type === 'volume_delta') {
        const nextVol = Math.max(0, Math.min(1, Math.round(((isMutedRef.current ? 0 : volumeRef.current) + action.delta) * 100) / 100));
        volumeRef.current = nextVol;
        isMutedRef.current = nextVol === 0;
        dispatchEmbedPostMessage(cw, 'volume', nextVol);
        showOsd(`Volume ${Math.round(nextVol * 100)}%`);
      }
    }
  };

  // Global keyboard handler when focus is on parent window:
  // 1) Prevents Space/Arrow page scrolling across ALL 10 servers
  // 2) Relays playback/seek/volume postMessage commands + handles F Fullscreen
  // 3) Preserves focus inside iframe when user interacts inside the embed (no blur-stealing)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!embedUrl || !containerRef.current || isEditableKeyboardTarget(e.target, containerRef.current)) return;
      const action = resolvePlayerKeyAction(e, e.target);
      if (!action) return;
      if (!['toggle_fullscreen', 'toggle_play', 'seek_relative', 'toggle_mute', 'volume_delta'].includes(action.type)) {
        return;
      }
      e.preventDefault();
      keyHandlersRef.current?.handleKeyAction(action);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (keyOsdTimerRef.current) clearTimeout(keyOsdTimerRef.current);
    };
  }, [embedUrl]);

  // ── Redirect & Popup Neutralizer (without stealing keyboard focus from video iframe) ──
  useEffect(() => {
    const originalOpen = window.open;
    const dummyWindow = {
      closed: true,
      focus: () => {},
      blur: () => {},
      close: () => {},
      postMessage: () => {},
      location: { href: '', replace: () => {}, assign: () => {} }
    };

    try {
      window.open = function (...args) {
        console.warn('[SyncStream Shield] Neutralized external popup redirect:', args[0]);
        return dummyWindow;
      };
    } catch {}

    const originalPushState = window.history.pushState.bind(window.history);
    const originalReplaceState = window.history.replaceState.bind(window.history);

    try {
      window.history.pushState = function (...args) {
        const url = args[2];
        if (url && typeof url === 'string' && !url.startsWith('/') && !url.startsWith(window.location.origin)) {
          console.warn('[SyncStream Shield] Blocked external pushState redirect:', url);
          return;
        }
        return originalPushState(...args);
      };

      window.history.replaceState = function (...args) {
        const url = args[2];
        if (url && typeof url === 'string' && !url.startsWith('/') && !url.startsWith(window.location.origin)) {
          console.warn('[SyncStream Shield] Blocked external replaceState redirect:', url);
          return;
        }
        return originalReplaceState(...args);
      };
    } catch {}

    const handleNavigation = (e) => {
      try {
        const dest = e.destination?.url;
        if (dest && typeof dest === 'string') {
          const isAppInternal = dest.startsWith(window.location.origin) || dest.startsWith('/') || dest.startsWith('about:blank');
          if (!isAppInternal) {
            console.warn('[SyncStream Shield] Blocked unauthorized top redirect:', dest);
            e.preventDefault();
          }
        }
      } catch {
        // Ignored
      }
    };

    if (window.navigation && window.navigation.addEventListener) {
      window.navigation.addEventListener('navigate', handleNavigation);
    }

    let isUserNavigating = false;
    const handleDocClick = (e) => {
      const a = e.target.closest('a');
      if (a && a.href && a.href.startsWith(window.location.origin)) {
        isUserNavigating = true;
        setTimeout(() => { isUserNavigating = false; }, 1200);
      }
    };
    document.addEventListener('click', handleDocClick, true);

    const handleBeforeUnload = (e) => {
      if (!isUserNavigating) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      try {
        window.open = originalOpen;
        window.history.pushState = originalPushState;
        window.history.replaceState = originalReplaceState;
      } catch {}
      if (window.navigation && window.navigation.removeEventListener) {
        window.navigation.removeEventListener('navigate', handleNavigation);
      }
      document.removeEventListener('click', handleDocClick, true);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  if (!embedUrl) {
    return (
      <div className="flex flex-col items-center justify-center aspect-video w-full rounded-2xl bg-darkCard border border-darkBorder text-center p-6 gap-3">
        <MonitorOff className="w-12 h-12 text-gray-500" />
        <h4 className="text-lg font-bold text-gray-300">No Streaming URL Provided</h4>
        <p className="text-sm text-gray-500 max-w-sm">No streaming configuration is available for this content type.</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className={`relative w-full ${isFullscreen ? 'h-screen' : 'aspect-video'} rounded-2xl overflow-hidden bg-black border border-darkBorder shadow-2xl transition-all duration-300 group focus:outline-none`}
    >
      {/* Keyboard Shortcut Feedback Pill (OSD) */}
      {keyOsd && (
        <div
          key={keyOsd.key}
          aria-live="polite"
          className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-black/80 backdrop-blur-md border border-accentCyan/40 text-xs sm:text-sm font-bold text-white shadow-xl"
        >
          {keyOsd.label}
        </div>
      )}

      {/* High-End Clean Loading Overlay */}
      {loading && (
        <div
          onClick={() => {
            setLoading(false);
            try { iframeRef.current?.focus(); } catch {}
          }}
          className="absolute inset-0 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3 z-10 select-none cursor-pointer"
          title="Click to dismiss overlay"
        >
          <div className="relative p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 shadow-xl">
            <Loader2 className="w-8 h-8 animate-spin text-accentCyan" />
          </div>
          <div className="flex flex-col items-center gap-1 px-4 text-center">
            <span className="text-sm font-semibold text-white tracking-wide">
              Loading Player...
            </span>
            <span className="text-[11px] text-gray-400">
              Click anywhere to dismiss &bull; Or select mirrors below
            </span>
          </div>
        </div>
      )}

      {/* Embedded Player Iframe with Complete Media Permissions and ZERO Sandbox */}
      <iframe
        ref={iframeRef}
        src={embedUrl}
        title={title || 'Media Streaming Embed'}
        className="w-full h-full border-0"
        allowFullScreen={true}
        webkitallowfullscreen="true"
        mozallowfullscreen="true"
        scrolling="no"
        allow="autoplay *; fullscreen *; encrypted-media *; picture-in-picture *; accelerometer *; gyroscope *; screen-wake-lock *; display-capture *; clipboard-write *"
        referrerPolicy="origin-when-cross-origin"
        onLoad={() => setLoading(false)}
      />

      {/* Floating Controls Bar (Top Right) */}
      <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
        <div
          title="Player shortcuts: Space/K Play-Pause, Left/Right or J/L Seek ±10s, M Mute, F Fullscreen"
          className="hidden md:flex items-center gap-1.5 bg-black/70 text-gray-300 px-2.5 py-1.5 rounded-xl backdrop-blur-md border border-white/10 text-[11px] font-medium opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
        >
          <Keyboard className="w-3.5 h-3.5 text-accentCyan" />
          <span>Space • ←/→ 10s • M • F</span>
        </div>

        {/* Fullscreen Button */}
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit Fullscreen (F / Esc)' : 'Enter Fullscreen (F)'}
          className="bg-black/70 hover:bg-black/90 text-gray-300 hover:text-white p-2 rounded-xl backdrop-blur-md border border-white/10 shadow-lg transition hover:scale-105 active:scale-95 cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize className="w-4 h-4 text-accentCyan" />
          ) : (
            <Maximize className="w-4 h-4 text-accentCyan" />
          )}
        </button>
      </div>
    </div>
  );
}
