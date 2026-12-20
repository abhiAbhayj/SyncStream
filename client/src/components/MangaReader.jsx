import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RefreshCw,
  CheckCircle2,
  Zap,
  BookOpen,
  Eye,
  EyeOff,
  ArrowDown,
  ArrowRight,
  ArrowLeft,
  X
} from 'lucide-react';
import SolidSelect from './SolidSelect';

const MODE_STORAGE_KEY = 'syncstream_manga_mode';
const QUALITY_STORAGE_KEY = 'syncstream_manga_quality';
const FIT_STORAGE_KEY = 'syncstream_manga_fit';
const MIN_ZOOM = 50;
const MAX_ZOOM = 300;

// In-memory client cache of chapter pages for instant back/forward chapter switching
const clientChapterPagesCache = new Map();

function saveClientPagesCache(key, data) {
  if (clientChapterPagesCache.size > 60) {
    const oldest = clientChapterPagesCache.keys().next().value;
    clientChapterPagesCache.delete(oldest);
  }
  clientChapterPagesCache.set(key, data);
}

function preloadImageUrl(url) {
  if (!url || typeof Image === 'undefined') return;
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  img.src = url;
}

function resolveReaderImageUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  if (url.startsWith('/api/') && axios.defaults.baseURL) {
    return `${axios.defaults.baseURL.replace(/\/$/, '')}${url}`;
  }
  return url;
}

async function fetchOrReadChapterPages(chapterId) {
  const key = String(chapterId || '').trim();
  if (!key) return { fastPages: [], hqPages: [], source: '' };

  if (clientChapterPagesCache.has(key)) {
    return clientChapterPagesCache.get(key);
  }

  const res = await axios.get(`/api/media/manga/pages/${encodeURIComponent(key)}`);
  const data = res.data || {};
  const fastPages = (Array.isArray(data.pages) ? data.pages : []).map(resolveReaderImageUrl);
  const hqPages = (Array.isArray(data.hqPages) && data.hqPages.length > 0 ? data.hqPages : fastPages).map(resolveReaderImageUrl);
  const normalized = {
    fastPages,
    hqPages,
    source: data.source || ''
  };
  if (fastPages.length > 0) {
    saveClientPagesCache(key, normalized);
  }
  return normalized;
}

function guessProxyProvider(url) {
  const s = String(url || '').toLowerCase();
  if (s.includes('mangakatana')) return 'mk';
  if (s.includes('readdetectiveconan') || s.includes('mangapill')) return 'mp';
  if (
    s.includes('planeptune') ||
    s.includes('lowee') ||
    s.includes('lastation') ||
    s.includes('leanbox') ||
    s.includes('ivalice') ||
    s.includes('gamindustri') ||
    s.includes('compsci88') ||
    s.includes('weebcentral')
  ) {
    return 'wc';
  }
  return 'md';
}

function ReaderPageImage({
  src,
  alt,
  eager = false,
  className = '',
  style = {},
  onDoubleClick,
  draggable = false
}) {
  const [status, setStatus] = useState('loading');
  const [fallbackSrc, setFallbackSrc] = useState(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    setStatus('loading');
    setFallbackSrc(null);
    setRetryToken(0);
  }, [src]);

  const activeBaseSrc = fallbackSrc || src;
  const effectiveSrc = retryToken > 0 && activeBaseSrc
    ? `${activeBaseSrc}${activeBaseSrc.includes('?') ? '&' : '?'}_r=${retryToken}`
    : activeBaseSrc;

  const isProxied = Boolean(activeBaseSrc && activeBaseSrc.includes('/api/media/manga/image'));

  const handleImageError = () => {
    if (!fallbackSrc && src && src.startsWith('https://') && !src.includes('/api/media/manga/image')) {
      const proxied = resolveReaderImageUrl(
        `/api/media/manga/image?p=${guessProxyProvider(src)}&u=${encodeURIComponent(src)}`
      );
      setFallbackSrc(proxied);
      setStatus('loading');
      return;
    }
    if (retryToken === 0 && activeBaseSrc) {
      setTimeout(() => {
        setRetryToken(1);
      }, 300);
      return;
    }
    setStatus('error');
  };

  return (
    <div className="relative flex items-center justify-center w-full">
      {status === 'loading' && (
        <div className="w-full max-w-[680px] min-h-[240px] sm:min-h-[340px] rounded-xl bg-white/[0.03] border border-white/10 flex flex-col items-center justify-center gap-2 animate-pulse my-1">
          <div className="w-7 h-7 border-2 border-accentCyan border-t-transparent rounded-full animate-spin" />
          <span className="text-[11px] font-medium text-gray-400">Loading page...</span>
        </div>
      )}

      {status === 'error' ? (
        <div className="w-full max-w-[560px] min-h-[200px] rounded-xl bg-darkCard/90 border border-white/15 flex flex-col items-center justify-center gap-3 p-6 my-2 text-center">
          <p className="text-xs sm:text-sm text-gray-300 font-medium">Page image failed to load.</p>
          <button
            type="button"
            onClick={() => {
              setStatus('loading');
              setRetryToken((n) => n + 1);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-accentCyan text-darkBg text-xs font-bold cursor-pointer hover:opacity-90"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Page
          </button>
        </div>
      ) : (
        <img
          src={effectiveSrc}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy={isProxied ? undefined : 'no-referrer'}
          draggable={draggable}
          onDoubleClick={onDoubleClick}
          onLoad={() => setStatus('loaded')}
          onError={handleImageError}
          className={`${className} ${status === 'loading' ? 'opacity-0 max-h-0 overflow-hidden pointer-events-none' : ''}`}
          style={style}
        />
      )}
    </div>
  );
}

export default function MangaReader({
  chapterId,
  chapters = [],
  readChapterIds = [],
  readChapterNumbers = [],
  lastChapterId = null,
  lastChapterNumber = null,
  onChapterSelect,
  onChapterComplete
}) {
  const [pageData, setPageData] = useState({ fastPages: [], hqPages: [], source: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(0);

  const [readingMode, setReadingMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === 'vertical' || saved === 'ltr' || saved === 'rtl') return saved;
    } catch {
      // Ignore storage error
    }
    return 'vertical';
  });

  const [qualityMode, setQualityMode] = useState(() => {
    try {
      return window.localStorage.getItem(QUALITY_STORAGE_KEY) === 'hq' ? 'hq' : 'fast';
    } catch {
      return 'fast';
    }
  });

  const [fitMode, setFitMode] = useState(() => {
    try {
      return window.localStorage.getItem(FIT_STORAGE_KEY) === 'width' ? 'width' : 'screen';
    } catch {
      return 'screen';
    }
  });

  const [zoom, setZoom] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);

  const portalRootRef = useRef(null);
  const scrollAreaRef = useRef(null);
  const dragPanRef = useRef({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0, moved: false });
  const lastTapRef = useRef(0);

  const pages = useMemo(() => {
    if (qualityMode === 'hq' && pageData.hqPages.length > 0) {
      return pageData.hqPages;
    }
    return pageData.fastPages;
  }, [pageData, qualityMode]);

  const hasDistinctHq = useMemo(() => {
    return (
      pageData.hqPages.length > 0 &&
      pageData.fastPages.length > 0 &&
      pageData.hqPages[0] !== pageData.fastPages[0]
    );
  }, [pageData]);

  // Sort chapters chronologically so Previous/Next always follow reading order
  const chronologicalChapters = useMemo(() => {
    return [...chapters].sort((a, b) => {
      const na = parseFloat(a?.chapter);
      const nb = parseFloat(b?.chapter);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
      return String(a?.chapter || '').localeCompare(String(b?.chapter || ''), undefined, { numeric: true });
    });
  }, [chapters]);

  const currentChapterIndex = chronologicalChapters.findIndex(
    (c) => String(c.id) === String(chapterId)
  );
  const currentChapterObj = currentChapterIndex >= 0 ? chronologicalChapters[currentChapterIndex] : null;
  const prevChapter = currentChapterIndex > 0 ? chronologicalChapters[currentChapterIndex - 1] : null;
  const nextChapter =
    currentChapterIndex >= 0 && currentChapterIndex < chronologicalChapters.length - 1
      ? chronologicalChapters[currentChapterIndex + 1]
      : null;

  const formatChapterTitle = useCallback((ch) => {
    if (!ch) return '';
    const num = ch.chapter ?? '';
    const t = String(ch.title || '').trim();
    if (!t || t.toLowerCase() === `chapter ${num}`.toLowerCase()) {
      return `Chapter ${num}`;
    }
    return `Chapter ${num}: ${t}`;
  }, []);

  const readIdSet = useMemo(() => new Set((readChapterIds || []).map((x) => String(x))), [readChapterIds]);
  const readNumSet = useMemo(
    () => new Set((readChapterNumbers || []).map((x) => String(x).trim()).filter(Boolean)),
    [readChapterNumbers]
  );

  const chapterSelectOptions = useMemo(() => {
    return chronologicalChapters.map((c) => {
      const isRead = readIdSet.has(String(c.id)) || readNumSet.has(String(c.chapter || '').trim());
      const isLast =
        (lastChapterId && String(c.id) === String(lastChapterId)) ||
        (lastChapterNumber && String(c.chapter || '').trim() === String(lastChapterNumber).trim());
      const suffix = isLast ? ' (Last Read)' : isRead ? ' [Read]' : '';
      return {
        value: c.id,
        label: `Ch. ${c.chapter}${c.title && c.title !== `Chapter ${c.chapter}` ? ` — ${c.title}` : ''}${suffix}`
      };
    });
  }, [chronologicalChapters, readIdSet, readNumSet, lastChapterId, lastChapterNumber]);

  const changeReadingMode = useCallback((nextMode) => {
    setReadingMode(nextMode);
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage error
    }
  }, []);

  const toggleQualityMode = useCallback(() => {
    setQualityMode((prev) => {
      const next = prev === 'fast' ? 'hq' : 'fast';
      try {
        window.localStorage.setItem(QUALITY_STORAGE_KEY, next);
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const toggleFitMode = useCallback(() => {
    setFitMode((prev) => {
      const next = prev === 'screen' ? 'width' : 'screen';
      try {
        window.localStorage.setItem(FIT_STORAGE_KEY, next);
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const adjustZoom = useCallback((delta) => {
    setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + delta)));
  }, []);

  const handleToggleDoubleZoom = useCallback(() => {
    setZoom((z) => (z === 100 ? 180 : 100));
  }, []);

  const switchChapter = useCallback(
    (ch) => {
      if (!ch || !onChapterSelect) return;
      onChapterSelect(ch.id, formatChapterTitle(ch));
    },
    [onChapterSelect, formatChapterTitle]
  );

  // Load current chapter pages fast via client cache + API
  useEffect(() => {
    if (!chapterId) return;
    let isCancelled = false;

    const load = async () => {
      const hadCache = clientChapterPagesCache.has(String(chapterId));
      if (!hadCache) setLoading(true);
      setError('');
      setCurrentPage(0);
      setScrollProgress(0);
      if (scrollAreaRef.current) {
        scrollAreaRef.current.scrollTop = 0;
        scrollAreaRef.current.scrollLeft = 0;
      }

      try {
        const fetched = await fetchOrReadChapterPages(chapterId);
        if (isCancelled) return;
        setPageData(fetched);
        if (fetched.fastPages.length === 0) {
          setError('No readable pages found for this chapter.');
        } else {
          // Immediately warm first 4 pages into browser cache
          const initialList = qualityMode === 'hq' ? fetched.hqPages : fetched.fastPages;
          initialList.slice(0, 4).forEach(preloadImageUrl);
        }
      } catch (err) {
        if (isCancelled) return;
        setError(err.response?.data?.message || 'Failed to load chapter pages. Try switching language or retrying.');
      } finally {
        if (!isCancelled) setLoading(false);
      }
    };

    load();
    return () => {
      isCancelled = true;
    };
  }, [chapterId, qualityMode]);

  // Preload upcoming pages & prefetch next chapter when near the end
  useEffect(() => {
    if (pages.length === 0) return;

    if (readingMode !== 'vertical') {
      const toPreload = [currentPage + 1, currentPage + 2, currentPage + 3, currentPage - 1];
      toPreload.forEach((idx) => {
        if (idx >= 0 && idx < pages.length) {
          preloadImageUrl(pages[idx]);
        }
      });
    }

    const nearEnd = readingMode === 'vertical' || currentPage >= Math.max(0, pages.length - 4);
    if (nearEnd && nextChapter?.id) {
      fetchOrReadChapterPages(nextChapter.id)
        .then((nextData) => {
          nextData.fastPages.slice(0, 2).forEach(preloadImageUrl);
        })
        .catch(() => {});
    }
  }, [pages, currentPage, readingMode, nextChapter]);

  // Scroll tracking inside active viewport container
  useEffect(() => {
    const scroller = scrollAreaRef.current;
    if (!scroller) return;

    const handleScroll = () => {
      if (readingMode !== 'vertical') return;
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      if (maxScroll <= 10) {
        setScrollProgress(100);
        return;
      }
      const pct = Math.max(0, Math.min(100, Math.round((scroller.scrollTop / maxScroll) * 100)));
      setScrollProgress(pct);
    };

    scroller.addEventListener('scroll', handleScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', handleScroll);
  }, [readingMode, isFullscreen, loading]);

  // Manage body scroll lock + Escape key + native Fullscreen sync
  useEffect(() => {
    if (isFullscreen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const tryEnterNative = async () => {
        try {
          if (portalRootRef.current && document.fullscreenEnabled && !document.fullscreenElement) {
            await portalRootRef.current.requestFullscreen();
          }
        } catch {
          // Portal fixed overlay still gives full mobile & desktop fullscreen seamlessly
        }
      };
      tryEnterNative();

      const handleNativeFsChange = () => {
        if (!document.fullscreenElement && isFullscreen) {
          // Allow portal overlay to stay clean unless Escape was pressed
        }
      };
      document.addEventListener('fullscreenchange', handleNativeFsChange);

      return () => {
        document.body.style.overflow = prevOverflow;
        document.removeEventListener('fullscreenchange', handleNativeFsChange);
      };
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      setHudHidden(false);
    }
  }, [isFullscreen]);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      if (prev) setHudHidden(false);
      return !prev;
    });
  }, []);

  const goToNextPage = useCallback(() => {
    if (currentPage < pages.length - 1) {
      setCurrentPage((p) => p + 1);
      if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
    } else if (nextChapter) {
      switchChapter(nextChapter);
    } else if (onChapterComplete) {
      onChapterComplete();
    }
  }, [currentPage, pages.length, nextChapter, switchChapter, onChapterComplete]);

  const goToPrevPage = useCallback(() => {
    if (currentPage > 0) {
      setCurrentPage((p) => p - 1);
      if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
    } else if (prevChapter) {
      switchChapter(prevChapter);
    }
  }, [currentPage, prevChapter, switchChapter]);

  // Keyboard shortcuts: Arrow navigation (respects LTR vs RTL), +/- zoom, 0 reset, F fullscreen, Esc exit
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === 'Escape' && isFullscreen) {
        e.preventDefault();
        setIsFullscreen(false);
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        adjustZoom(25);
        return;
      }
      if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        adjustZoom(-25);
        return;
      }
      if (e.key === '0') {
        e.preventDefault();
        setZoom(100);
        return;
      }

      if (readingMode !== 'vertical') {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          if (readingMode === 'rtl') goToPrevPage();
          else goToNextPage();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (readingMode === 'rtl') goToNextPage();
          else goToPrevPage();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, readingMode, toggleFullscreen, adjustZoom, goToNextPage, goToPrevPage]);

  // Non-passive Ctrl + Wheel zoom support for desktop inspection of artwork
  useEffect(() => {
    const scroller = scrollAreaRef.current;
    if (!scroller) return;

    const handleWheelZoom = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        adjustZoom(e.deltaY < 0 ? 15 : -15);
      }
    };

    scroller.addEventListener('wheel', handleWheelZoom, { passive: false });
    return () => scroller.removeEventListener('wheel', handleWheelZoom);
  }, [adjustZoom, readingMode, isFullscreen, loading]);

  // Drag-to-pan handlers when zoomed > 100%
  const handleMouseDownPan = (e) => {
    if (zoom <= 100 || !scrollAreaRef.current) return;
    dragPanRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollAreaRef.current.scrollLeft,
      scrollTop: scrollAreaRef.current.scrollTop,
      moved: false
    };
  };

  const handleMouseMovePan = (e) => {
    if (!dragPanRef.current.active || !scrollAreaRef.current) return;
    const dx = e.clientX - dragPanRef.current.startX;
    const dy = e.clientY - dragPanRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragPanRef.current.moved = true;
    }
    scrollAreaRef.current.scrollLeft = dragPanRef.current.scrollLeft - dx;
    scrollAreaRef.current.scrollTop = dragPanRef.current.scrollTop - dy;
  };

  const handleMouseUpPan = () => {
    dragPanRef.current.active = false;
  };

  // Single vs double-tap handler for paged modes
  const handlePagedSurfaceClick = (e) => {
    if (dragPanRef.current.moved) {
      dragPanRef.current.moved = false;
      return;
    }

    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      lastTapRef.current = 0;
      handleToggleDoubleZoom();
      return;
    }
    lastTapRef.current = now;

    // When zoomed in, prefer manual edge buttons/arrows instead of click-flipping while panning
    if (zoom > 100) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = (e.clientX - rect.left) / Math.max(1, rect.width);

    if (isFullscreen && xRatio >= 0.36 && xRatio <= 0.64) {
      setHudHidden((h) => !h);
      return;
    }

    if (readingMode === 'rtl') {
      if (xRatio < 0.45) goToNextPage();
      else if (xRatio > 0.55) goToPrevPage();
    } else {
      if (xRatio > 0.55) goToNextPage();
      else if (xRatio < 0.45) goToPrevPage();
    }
  };

  const pagePercent = pages.length > 0 ? Math.round(((currentPage + 1) / pages.length) * 100) : 0;
  const activeProgress = readingMode === 'vertical' ? scrollProgress : pagePercent;

  // Responsive image style for vertical strip vs paged LTR/RTL modes
  const verticalImgStyle = useMemo(() => {
    if (zoom === 100) {
      return { width: '100%', maxWidth: '860px' };
    }
    return {
      width: `${zoom}%`,
      maxWidth: zoom > 100 ? 'none' : `${Math.round(860 * (zoom / 100))}px`
    };
  }, [zoom]);

  const pagedImgStyle = useMemo(() => {
    if (zoom !== 100) {
      return {
        width: `${zoom}%`,
        maxWidth: 'none',
        maxHeight: 'none'
      };
    }
    if (fitMode === 'width') {
      return {
        width: '100%',
        maxWidth: '940px',
        maxHeight: 'none'
      };
    }
    return {
      width: 'auto',
      maxWidth: '100%',
      maxHeight: isFullscreen ? 'calc(100dvh - 132px)' : '76vh'
    };
  }, [zoom, fitMode, isFullscreen]);

  const renderControlToolbar = () => (
    <div
      className={`sticky top-0 z-30 flex flex-col gap-2 px-3 sm:px-4 py-2.5 bg-[#0b0f19]/95 backdrop-blur-md border-b border-white/12 shadow-lg transition-all ${
        isFullscreen && hudHidden ? 'hidden' : 'flex'
      }`}
    >
      {/* Row 1: Chapter Switching & Fullscreen / Close */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 w-full sm:w-auto sm:flex-1">
          <button
            type="button"
            disabled={!prevChapter}
            onClick={() => switchChapter(prevChapter)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-gray-200 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer shrink-0 whitespace-nowrap"
            title={prevChapter ? `Previous: Ch. ${prevChapter.chapter}` : 'First Chapter'}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Prev Ch.</span>
          </button>

          {chapters.length > 0 ? (
            <SolidSelect
              value={chapterId}
              onChange={(val) => {
                const chosen = chronologicalChapters.find((c) => String(c.id) === String(val));
                if (chosen) switchChapter(chosen);
              }}
              options={chapterSelectOptions}
              className="flex-1 min-w-0 sm:max-w-[340px]"
            />
          ) : (
            <span className="text-xs font-bold text-accentCyan truncate px-2 flex-1">
              {currentChapterObj ? formatChapterTitle(currentChapterObj) : 'Reading Chapter'}
            </span>
          )}

          <button
            type="button"
            disabled={!nextChapter}
            onClick={() => switchChapter(nextChapter)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-accentCyan/20 hover:bg-accentCyan/30 border border-accentCyan/40 text-xs font-bold text-accentCyan disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer shrink-0 whitespace-nowrap"
            title={nextChapter ? `Next: Ch. ${nextChapter.chapter}` : 'Latest Chapter'}
          >
            <span className="hidden xs:inline">Next Ch.</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0">
          {isFullscreen && (
            <button
              type="button"
              onClick={() => setHudHidden(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-gray-300 cursor-pointer"
              title="Hide Controls (Tap center screen to restore)"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Hide UI</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
              isFullscreen
                ? 'bg-accentCyan text-darkBg border-accentCyan'
                : 'bg-white/[0.06] hover:bg-white/[0.14] text-white border-white/15'
            }`}
            title="Toggle Fullscreen (Shortcut: F)"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
          </button>

          {isFullscreen && onChapterComplete && (
            <button
              type="button"
              onClick={() => {
                setIsFullscreen(false);
                onChapterComplete();
              }}
              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-red-500/20 border border-white/12 text-gray-300 hover:text-white cursor-pointer"
              title="Close Reader & View Chapters"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Reading Modes (Top-Down / L->R / R<-L), Zoom In/Out, Fast HD vs HQ */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* Reading Direction Switcher */}
        <div className="flex items-center gap-1 p-0.5 rounded-xl bg-white/[0.04] border border-white/10 max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => changeReadingMode('vertical')}
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              readingMode === 'vertical'
                ? 'bg-accentCyan text-darkBg shadow-sm'
                : 'text-gray-300 hover:text-white'
            }`}
            title="Top-Down Vertical Webtoon Strip"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            <span>Top-Down</span>
          </button>
          <button
            type="button"
            onClick={() => changeReadingMode('ltr')}
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              readingMode === 'ltr'
                ? 'bg-accentCyan text-darkBg shadow-sm'
                : 'text-gray-300 hover:text-white'
            }`}
            title="Left to Right Paged Reading"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>Left → Right</span>
          </button>
          <button
            type="button"
            onClick={() => changeReadingMode('rtl')}
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              readingMode === 'rtl'
                ? 'bg-accentCyan text-darkBg shadow-sm'
                : 'text-gray-300 hover:text-white'
            }`}
            title="Right to Left Paged Reading (Japanese Manga)"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Right ← Left</span>
          </button>
        </div>

        {/* Zoom Controls + Fit + Speed/Quality */}
        <div className="flex flex-wrap items-center gap-1.5">
          {readingMode !== 'vertical' && (
            <button
              type="button"
              onClick={toggleFitMode}
              className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[11px] font-semibold text-gray-200 cursor-pointer"
              title="Toggle Page Fit"
            >
              {fitMode === 'screen' ? 'Fit Screen' : 'Fit Width'}
            </button>
          )}

          <div className="inline-flex items-center bg-white/[0.05] border border-white/12 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => adjustZoom(-25)}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom Out"
              className="p-1.5 text-gray-200 hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              title="Zoom Out (-)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="px-2 py-1 text-[11px] font-bold text-white hover:bg-white/10 min-w-[46px] text-center cursor-pointer"
              title="Click to reset Zoom to 100% (Shortcut: 0)"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(25)}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom In"
              className="p-1.5 text-gray-200 hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              title="Zoom In (+)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {zoom !== 100 && (
              <button
                type="button"
                onClick={() => setZoom(100)}
                aria-label="Reset Zoom"
                className="p-1.5 text-accentCyan hover:bg-white/10 border-l border-white/10 cursor-pointer"
                title="Reset Zoom"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>

          {hasDistinctHq && (
            <button
              type="button"
              onClick={toggleQualityMode}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                qualityMode === 'fast'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-accentPurple/20 border-accentPurple/40 text-purple-200'
              }`}
              title="Fast uses lighter scans for instant page loading; HQ loads original uncompressed scans"
            >
              <Zap className="w-3 h-3" />
              {qualityMode === 'fast' ? 'Fast' : 'HQ'}
            </button>
          )}
        </div>
      </div>

      {/* Slim Chapter Reading Progress Bar */}
      <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
        <div
          className="h-full bg-accentCyan transition-all duration-200"
          style={{ width: `${activeProgress}%` }}
        />
      </div>
    </div>
  );

  const renderReaderBody = () => {
    if (loading) {
      return (
        <div className="flex flex-col items-center justify-center py-28 gap-3 text-gray-300">
          <div className="w-9 h-9 border-2 border-accentCyan border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium">Loading chapter pages...</p>
        </div>
      );
    }

    if (error) {
      return (
        <div className="py-20 px-4 text-center space-y-4">
          <p className="text-red-400 text-sm font-medium">{error}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                clientChapterPagesCache.delete(String(chapterId));
                setError('');
                setLoading(true);
                fetchOrReadChapterPages(chapterId)
                  .then((d) => {
                    setPageData(d);
                    if (d.fastPages.length === 0) setError('No readable pages found.');
                  })
                  .catch(() => setError('Retry failed.'))
                  .finally(() => setLoading(false));
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accentCyan text-darkBg text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Chapter
            </button>
            {onChapterComplete && (
              <button
                type="button"
                onClick={onChapterComplete}
                className="px-4 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold cursor-pointer"
              >
                Back to Chapters
              </button>
            )}
          </div>
        </div>
      );
    }

    if (readingMode === 'vertical') {
      return (
        <div
          ref={scrollAreaRef}
          onMouseDown={handleMouseDownPan}
          onMouseMove={handleMouseMovePan}
          onMouseUp={handleMouseUpPan}
          onMouseLeave={handleMouseUpPan}
          className={`flex-1 w-full overflow-auto ${isFullscreen ? 'h-full' : 'max-h-[78vh]'} px-1 sm:px-4 py-3 ${
            zoom > 100 ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
          style={{ touchAction: 'pan-x pan-y pinch-zoom' }}
        >
          <div className="flex flex-col items-center gap-1 min-w-full">
            {pages.map((imgUrl, idx) => (
              <div
                key={`${chapterId}-${idx}`}
                className="w-full flex justify-center overflow-x-auto"
              >
                <ReaderPageImage
                  src={imgUrl}
                  alt={`Page ${idx + 1}`}
                  eager={idx < 6}
                  onDoubleClick={handleToggleDoubleZoom}
                  className="h-auto object-contain select-none rounded-sm shadow-lg"
                  style={verticalImgStyle}
                />
              </div>
            ))}

            {/* End-of-Chapter Footer Navigation */}
            <div className="w-full max-w-[760px] mt-6 mb-8 p-5 rounded-2xl bg-darkCard/90 border border-white/12 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-gray-200 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Finished {currentChapterObj ? formatChapterTitle(currentChapterObj) : 'Chapter'} ({pages.length} pages)</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {prevChapter && (
                  <button
                    type="button"
                    onClick={() => switchChapter(prevChapter)}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-semibold text-gray-200 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Ch. {prevChapter.chapter}
                  </button>
                )}
                {nextChapter ? (
                  <button
                    type="button"
                    onClick={() => switchChapter(nextChapter)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accentCyan text-darkBg text-xs font-black cursor-pointer hover:opacity-90 shadow-md"
                  >
                    <span>Next: Ch. {nextChapter.chapter}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  onChapterComplete && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsFullscreen(false);
                        onChapterComplete();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accentCyan text-darkBg text-xs font-black cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Back to Chapters List
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Paged reading mode (Left -> Right or Right <- Left)
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <div
          ref={scrollAreaRef}
          onMouseDown={handleMouseDownPan}
          onMouseMove={handleMouseMovePan}
          onMouseUp={handleMouseUpPan}
          onMouseLeave={handleMouseUpPan}
          onClick={handlePagedSurfaceClick}
          className={`relative flex-1 w-full overflow-auto ${
            isFullscreen ? 'h-full' : 'min-h-[420px] max-h-[78vh]'
          } flex items-center justify-center p-2 sm:p-4 select-none ${
            zoom > 100 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
          }`}
          style={{ touchAction: 'pan-x pan-y pinch-zoom' }}
        >
          {pages[currentPage] && (
            <ReaderPageImage
              src={pages[currentPage]}
              alt={`Page ${currentPage + 1} of ${pages.length}`}
              eager
              className="object-contain rounded-md shadow-2xl transition-all duration-150 select-none"
              style={pagedImgStyle}
            />
          )}

          {/* Edge quick-turn overlay buttons (work cleanly even when zoomed > 100%) */}
          <button
            type="button"
            aria-label={readingMode === 'rtl' ? 'Next Page' : 'Previous Page'}
            onClick={(e) => {
              e.stopPropagation();
              if (readingMode === 'rtl') goToNextPage();
              else goToPrevPage();
            }}
            className="fixed sm:absolute left-2 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white/90 hover:text-accentCyan transition cursor-pointer backdrop-blur-sm"
            title={readingMode === 'rtl' ? 'Next Page (←)' : 'Previous Page (←)'}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            aria-label={readingMode === 'rtl' ? 'Previous Page' : 'Next Page'}
            onClick={(e) => {
              e.stopPropagation();
              if (readingMode === 'rtl') goToPrevPage();
              else goToNextPage();
            }}
            className="fixed sm:absolute right-2 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white/90 hover:text-accentCyan transition cursor-pointer backdrop-blur-sm"
            title={readingMode === 'rtl' ? 'Previous Page (→)' : 'Next Page (→)'}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Bottom Paged Controls Bar */}
        {!(isFullscreen && hudHidden) && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-[#0b0f19]/95 border-t border-white/12 text-xs">
            <button
              type="button"
              onClick={readingMode === 'rtl' ? goToNextPage : goToPrevPage}
              disabled={readingMode === 'rtl' ? (currentPage >= pages.length - 1 && !nextChapter) : (currentPage === 0 && !prevChapter)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 font-semibold text-gray-200 disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>
                {readingMode === 'rtl'
                  ? currentPage >= pages.length - 1 && nextChapter
                    ? `Next: Ch. ${nextChapter.chapter}`
                    : 'Next Page'
                  : currentPage === 0 && prevChapter
                    ? `Ch. ${prevChapter.chapter}`
                    : 'Prev Page'}
              </span>
            </button>

            <div className="flex items-center gap-2 text-gray-300 font-semibold">
              <span>
                Page <strong className="text-white">{pages.length > 0 ? currentPage + 1 : 0}</strong> / {pages.length}
              </span>
              <span className="hidden md:inline text-[11px] text-gray-400">
                • Double-click image to zoom ({readingMode === 'rtl' ? 'R ← L' : 'L → R'})
              </span>
            </div>

            <button
              type="button"
              onClick={readingMode === 'rtl' ? goToPrevPage : goToNextPage}
              disabled={readingMode === 'rtl' ? (currentPage === 0 && !prevChapter) : false}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accentCyan/20 hover:bg-accentCyan/30 border border-accentCyan/40 font-bold text-accentCyan disabled:opacity-35 cursor-pointer"
            >
              <span>
                {readingMode === 'rtl'
                  ? currentPage === 0 && prevChapter
                    ? `Ch. ${prevChapter.chapter}`
                    : 'Prev Page'
                  : currentPage >= pages.length - 1
                    ? nextChapter
                      ? `Next: Ch. ${nextChapter.chapter}`
                      : 'Finish'
                    : 'Next Page'}
              </span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const readerShell = (
    <div
      ref={portalRootRef}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      data-reading-mode={readingMode}
      data-zoom={zoom}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] bg-[#06080f] flex flex-col overflow-hidden'
          : 'relative w-full bg-[#070a12] border border-white/12 rounded-2xl flex flex-col overflow-hidden shadow-2xl'
      }
    >
      {renderControlToolbar()}

      {isFullscreen && hudHidden && (
        <button
          type="button"
          onClick={() => setHudHidden(false)}
          className="fixed top-3 right-3 z-[10000] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/75 border border-white/20 text-xs font-bold text-white shadow-lg backdrop-blur-md cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-accentCyan" />
          Show Controls
        </button>
      )}

      {renderReaderBody()}
    </div>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(readerShell, document.body);
  }

  return readerShell;
}
