import axios from 'axios';
import CryptoJS from 'crypto-js';
import { db } from '../config/db.js';
import {
  parseDurationSecondsInput,
  extractArtistList,
  cleanLyricsTitle,
  scoreLyricsCandidate,
  pickBestLyricsCandidate,
  parseSyncedLyrics
} from '../utils/lyricsMatcher.js';

const JIOSAAVN_BASE = 'https://www.jiosaavn.com/api.php';
const DES_KEY = '38346591';

// Helper to clean HTML entities
const decodeHtml = (str) => {
  if (!str) return '';
  return str
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&copy;/g, '©');
};

// ── Transliteration / Romanization Engine (Converts Hangul, Indic, Kana scripts to English Latin text) ──
const KANA_MAP = {
  'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
  'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
  'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
  'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
  'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
  'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
  'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
  'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
  'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
  'わ': 'wa', 'を': 'wo', 'ん': 'n',
  'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
  'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
  'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
  'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
  'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
  'ア': 'a', 'イ': 'i', 'ウ': 'u', 'エ': 'e', 'オ': 'o',
  'カ': 'ka', '키': 'ki', 'ク': 'ku', 'ケ': 'ke', 'コ': 'ko',
  'サ': 'sa', 'シ': 'shi', 'ス': 'su', 'セ': 'se', 'ソ': 'so',
  'タ': 'ta', 'チ': 'chi', 'ツ': 'tsu', 'テ': 'te', 'ト': 'to',
  'ナ': 'na', 'ニ': 'ni', 'ヌ': 'nu', 'ネ': 'ne', 'ノ': 'no',
  'ハ': 'ha', 'ヒ': 'hi', 'フ': 'fu', 'ヘ': 'he', 'ホ': 'ho',
  'マ': 'ma', 'ミ': 'mi', 'ム': 'mu', 'メ': 'me', 'モ': 'mo',
  'ヤ': 'ya', 'ユ': 'yu', 'ヨ': 'yo',
  'ラ': 'ra', 'リ': 'ri', 'ル': 'ru', 'レ': 're', 'ロ': 'ro',
  'ワ': 'wa', 'ヲ': 'wo', 'ン': 'n'
};

const HANGUL_CHO = ['g','kk','n','d','tt','r','m','b','pp','s','ss','','j','jj','ch','k','t','p','h'];
const HANGUL_JUNG = ['a','ae','ya','yae','eo','e','yeo','ye','o','wa','wae','oe','yo','u','wo','we','wi','yu','eu','ui','i'];
const HANGUL_JONG = ['','k','k','ks','n','nj','nh','d','l','lg','lm','lb','ls','lt','lp','lh','m','p','ps','s','ss','ng','j','ch','k','t','p','h'];

const INDIC_OFFSETS = {
  devanagari: 0x0900,
  bengali: 0x0980,
  gurmukhi: 0x0A00,
  gujarati: 0x0A80,
  oriya: 0x0B00,
  tamil: 0x0B80,
  telugu: 0x0C00,
  kannada: 0x0C80,
  malayalam: 0x0D00
};

const INDIC_MAP = {
  0x01: 'n', 0x02: 'm', 0x03: 'h',
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0A: 'oo', 0x0B: 'ri', 0x0C: 'li',
  0x0E: 'e', 0x0F: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'au', 0x14: 'au',
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng',
  0x1A: 'ch', 0x1B: 'chh', 0x1C: 'j', 0x1D: 'jh', 0x1E: 'ny',
  0x1F: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n',
  0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'nn',
  0x2A: 'p', 0x2B: 'ph', 0x2C: 'b', 0x2D: 'bh', 0x2E: 'm',
  0x2F: 'y', 0x30: 'r', 0x31: 'rr', 0x32: 'l', 0x33: 'l', 0x34: 'll', 0x35: 'v',
  0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
  0x3E: 'aa', 0x3F: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri', 0x44: 'rri',
  0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x4A: 'o', 0x4B: 'o', 0x4C: 'au',
  0x4D: ''
};

export const toEnglishText = (text) => {
  if (!text) return '';
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const code = text.charCodeAt(i);

    // 1. Hangul (Korean) -> Revised Romanization English
    if (code >= 0xAC00 && code <= 0xD7A3) {
      const idx = code - 0xAC00;
      const cho = Math.floor(idx / 588);
      const jung = Math.floor((idx % 588) / 28);
      const jong = idx % 28;
      out += HANGUL_CHO[cho] + HANGUL_JUNG[jung] + HANGUL_JONG[jong];
      continue;
    }

    // 2. Japanese Kana -> Romaji
    if (KANA_MAP[char]) {
      out += KANA_MAP[char];
      continue;
    }

    // 3. Indic Scripts (Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi)
    let isIndic = false;
    for (const [, base] of Object.entries(INDIC_OFFSETS)) {
      if (code >= base && code <= base + 0x7F) {
        const offset = code - base;
        const nextCode = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
        const nextOffset = nextCode >= base && nextCode <= base + 0x7F ? nextCode - base : -1;
        const isConsonant = (offset >= 0x15 && offset <= 0x39);
        const charStr = INDIC_MAP[offset] !== undefined ? INDIC_MAP[offset] : '';

        if (isConsonant) {
          out += charStr;
          if (nextOffset === 0x4D) {
            // Halant (virama), omit implicit 'a'
          } else if (nextOffset >= 0x3E && nextOffset <= 0x4C) {
            // Followed by vowel sign, omit implicit 'a'
          } else {
            out += 'a';
          }
        } else {
          out += charStr;
        }
        isIndic = true;
        break;
      }
    }
    if (isIndic) continue;

    out += char;
  }
  return out;
};

// Filter spam karaoke/tribute practice tracks, AI generated music, and commentary/reaction videos
export const isSpamTrack = (song) => {
  if (!song) return true;
  const text = `${song.title || ''} ${song.album || ''} ${song.artist || ''} ${song.subtitle || ''} ${song.copyright || ''}`.toLowerCase();

  // 1. Filter out AI generated music / spam bots / meme soundboard tracks
  if (/\b(minns|ai cover|ai music|suno|udio|song generator|ai generated|bot music|bongo cat|meme version)\b/i.test(text)) {
    return true;
  }
  if (/©\s*(202\d\s*)?minns/i.test(text)) {
    return true;
  }
  if (/\b(k-pop 2026|2026 hit new kpop|k-pop hits 2026|summer holiday vibes 2026|frühlings hits 2026|arbeitsmusik 2026)\b/i.test(song.album || '')) {
    return true;
  }

  // 2. Filter out Karaoke, backing track, amateur covers, practice, ringtone spam
  // Note: Do NOT reject "lyric", "lyrics", "lyrical", "full audio", or "full video" — many official Anime/OST/Movie uploads use these!
  if (/\b(zzang karaoke|melody karaoke version|piano tutorial practice|ringtone download|karaoke version|party tyme karaoke|made popular by|originally performed by|in the style of|tribute band|tribute version|backing tracks?|\d+-?bit\b.*\bemulation|biography\s*\(ai\)|\(cover\)|\[cover\]|audio jukebox)\b/i.test(text)) {
    return true;
  }

  // 3. Filter out non-music / commentary / reaction / gameplay tracks
  if (/\b(reaction|reacting|tier list|behind the scenes|making of|parody|gameplay|walkthrough)\b/i.test(song.title || '')) {
    return true;
  }

  // 4. Must have a valid duration (reject <15s sound effects or >15-minute compilations)
  if (song.duration && (song.duration < 15 || song.duration > 900)) {
    return true;
  }

  return false;
};

// Strict language isolation helper to prevent cross-language contamination
export const isLanguageMatch = (song, targetLanguage) => {
  if (!targetLanguage || targetLanguage === 'all') return true;
  const target = targetLanguage.toLowerCase().trim();
  const songLang = (song.language || '').toLowerCase().trim();
  const text = `${song.title || ''} ${song.artist || ''} ${song.album || ''}`.toLowerCase();

  if (target === 'kpop') {
    // If song is marked as an Indian regional language, STRICTLY reject
    if (['kannada', 'hindi', 'telugu', 'tamil', 'malayalam', 'marathi', 'bhojpuri', 'punjabi', 'bengali', 'gujarati', 'urdu'].includes(songLang)) {
      return false;
    }
    // Reject if title/artist explicitly contains Kannada or Indian regional keywords
    if (/\b(kannada|sandalwood|rajkumar|sanjith hegde|ravi basrur|hamsalekha|gurukiran|kantara|tollywood|kollywood|mollywood|bollywood)\b/i.test(text)) {
      return false;
    }
    return true;
  }

  if (target === 'korean') {
    if (['kannada', 'hindi', 'telugu', 'tamil', 'malayalam', 'marathi', 'bhojpuri', 'punjabi', 'bengali', 'gujarati'].includes(songLang)) {
      return false;
    }
    if (/\b(kannada|telugu|tamil|malayalam|hindi|marathi|sandalwood|kollywood|tollywood)\b/i.test(text)) {
      return false;
    }
    return true;
  }

  if (target === 'kannada') {
    if (['korean', 'japanese', 'chinese', 'hindi', 'tamil', 'telugu', 'malayalam'].includes(songLang)) return false;
    return songLang === 'kannada' || /\b(kannada|kantara|sandalwood|sanjith hegde|hamsalekha)\b/i.test(text);
  }

  if (target === 'tamil') {
    if (['korean', 'japanese', 'chinese', 'hindi', 'kannada', 'telugu', 'malayalam'].includes(songLang)) return false;
    return songLang === 'tamil' || /\b(tamil|kollywood|anirudh|ar rahman|ilayaraja|yuvan|sai abhyankkar|jailer|leo)\b/i.test(text);
  }

  if (target === 'telugu') {
    if (['korean', 'japanese', 'chinese', 'hindi', 'tamil', 'kannada', 'malayalam'].includes(songLang)) return false;
    return songLang === 'telugu' || /\b(telugu|tollywood|thaman|devi sri prasad|rrr|devara|pushpa)\b/i.test(text);
  }

  if (target === 'malayalam') {
    if (['korean', 'japanese', 'chinese', 'hindi', 'tamil', 'telugu', 'kannada'].includes(songLang)) return false;
    return songLang === 'malayalam' || /\b(malayalam|mollywood|sushin shyam|aavesham|manjummel)\b/i.test(text);
  }

  if (target === 'hindi' || target === 'bollywood') {
    if (['korean', 'japanese', 'chinese', 'kannada', 'tamil', 'telugu', 'malayalam'].includes(songLang)) return false;
    return songLang === 'hindi' || /\b(hindi|bollywood|arijit|pritam|shreya ghoshal|badshah)\b/i.test(text);
  }

  if (target === 'marathi') {
    if (['korean', 'japanese', 'chinese', 'hindi', 'tamil', 'telugu', 'kannada'].includes(songLang)) return false;
    return songLang === 'marathi' || /\b(marathi|ajay atul|sairat)\b/i.test(text);
  }

  if (target === 'anime') {
    if (['kannada', 'telugu', 'tamil', 'malayalam', 'marathi', 'hindi'].includes(songLang)) return false;
    return true;
  }

  return true;
};

// Decrypt DES-ECB encrypted media URL to direct 320kbps stream
const decryptMediaUrl = (encryptedMediaUrl) => {
  if (!encryptedMediaUrl) return null;
  try {
    const key = CryptoJS.enc.Utf8.parse(DES_KEY);
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(encryptedMediaUrl) },
      key,
      {
        mode: CryptoJS.mode.ECB,
        padding: CryptoJS.pad.Pkcs7
      }
    ).toString(CryptoJS.enc.Utf8);

    if (!decrypted) return null;

    // Enhance audio stream to 320kbps if available
    const highQuality = decrypted.replace(
      /_96\.mp4|_160\.mp4|_96\.m4a|_160\.m4a/,
      '_320.mp4'
    );
    return highQuality;
  } catch (err) {
    console.error('Audio decryption error:', err.message);
    return null;
  }
};

// High-res album image helper (500x500)
const formatImage = (imgUrl) => {
  if (!imgUrl || typeof imgUrl !== 'string') return null;
  if (imgUrl.includes('default-album') || imgUrl.includes('saavn_default') || imgUrl.includes('default_album') || imgUrl.includes('album-art/default')) {
    return null;
  }
  return imgUrl
    .replace('150x150', '500x500')
    .replace('50x50', '500x500')
    .replace('http:', 'https:');
};

// Map raw JioSaavn song object to clean unified schema
const formatSong = (song) => {
  if (!song) return null;
  const moreInfo = song.more_info || {};
  const encryptedUrl = moreInfo.encrypted_media_url || song.encrypted_media_url;
  const audioUrl = decryptMediaUrl(encryptedUrl);

  // Extract artist string with comprehensive fallbacks across all JioSaavn fields
  let artistName = '';
  if (moreInfo.primary_artists && typeof moreInfo.primary_artists === 'string') {
    artistName = moreInfo.primary_artists;
  } else if (song.primary_artists && typeof song.primary_artists === 'string') {
    artistName = song.primary_artists;
  } else if (moreInfo.artistMap?.primary_artists?.length) {
    artistName = moreInfo.artistMap.primary_artists.map(a => a.name || a).join(', ');
  } else if (moreInfo.singers && typeof moreInfo.singers === 'string') {
    artistName = moreInfo.singers;
  } else if (song.singers && typeof song.singers === 'string') {
    artistName = song.singers;
  } else if (moreInfo.artistMap?.singers?.length) {
    artistName = moreInfo.artistMap.singers.map(a => a.name || a).join(', ');
  } else if (moreInfo.artistMap?.artists?.length) {
    artistName = moreInfo.artistMap.artists.map(a => a.name || a).join(', ');
  } else if (moreInfo.music || song.music) {
    artistName = moreInfo.music || song.music;
  } else if (song.subtitle || moreInfo.subtitle) {
    artistName = song.subtitle || moreInfo.subtitle;
  }

  const durationSec = parseInt(moreInfo.duration || song.duration || '0', 10);

  return {
    id: song.id || song.song_id,
    title: decodeHtml(song.title || song.song || 'Unknown Track'),
    artist: decodeHtml(artistName || song.subtitle || 'Unknown Artist'),
    album: decodeHtml(moreInfo.album || song.album || 'Single'),
    album_id: moreInfo.album_id || song.album_id || null,
    duration: durationSec,
    image: formatImage(song.image || moreInfo.image),
    audio_url: audioUrl,
    language: song.language || moreInfo.language || 'Global',
    year: song.year || moreInfo.year || '',
    play_count: song.play_count || moreInfo.play_count || '0',
    has_lyrics: moreInfo.has_lyrics === 'true',
    copyright: decodeHtml(moreInfo.copyright_text || ''),
    source: 'jiosaavn',
    media_type: 'music'
  };
};

// Parse duration "MM:SS" or "HH:MM:SS" to seconds
export const parseDurationToSeconds = (durStr) => {
  if (!durStr) return 0;
  const parts = durStr.split(':').map(p => parseInt(p, 10));
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parseInt(durStr, 10) || 0;
};

// Recursively collect videoRenderer objects from YouTube's ytInitialData search tree
const extractYouTubeVideoRenderers = (node, out = [], visited = new Set()) => {
  if (!node || typeof node !== 'object' || visited.has(node)) return out;
  visited.add(node);

  if (Array.isArray(node)) {
    for (const item of node) extractYouTubeVideoRenderers(item, out, visited);
    return out;
  }

  if (node.videoRenderer && node.videoRenderer.videoId) {
    out.push(node.videoRenderer);
    return out;
  }

  for (const key of Object.keys(node)) {
    if (key === 'relatedChipCloudRenderer' || key === 'horizontalCardListRenderer') continue;
    const val = node[key];
    if (val && typeof val === 'object') {
      extractYouTubeVideoRenderers(val, out, visited);
    }
  }
  return out;
};

// YouTube Music Scraper for Universal Music, OST, Character Themes, Unreleased & Indie tracks
export const fetchYouTubeTracks = async (query, limit = 12) => {
  if (!query || !query.trim()) return [];
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cookie': 'SOCS=CAI;'
      },
      timeout: 8000
    });
    const html = response.data;
    const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/) || html.match(/ytInitialData\s*=\s*(\{.+?\});/);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const primaryContents = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const renderers = extractYouTubeVideoRenderers(primaryContents);
    const tracks = [];
    const seenIds = new Set();

    for (const v of renderers) {
      const videoId = v.videoId;
      if (!videoId || seenIds.has(videoId)) continue;
      seenIds.add(videoId);

      const title = v.title?.runs?.map(r => r.text).join('') || v.title?.simpleText || 'Unknown Title';
      const channelName = v.ownerText?.runs?.map(r => r.text).join('') || v.longBylineText?.runs?.map(r => r.text).join('') || 'YouTube Artist';
      const durationStr = v.lengthText?.simpleText || '0:00';
      const durationSec = parseDurationToSeconds(durationStr);

      // Filter out long compilation / playlist / jukebox / reaction / meme videos
      const isMultiSongCompilation = /\b(playlist|jukebox|full album|top \d+|all songs|non stop|hour loop|\d+\s*hours?|compilation|reaction|reacting|reacts|tier list|interview|behind the scenes|making of|whatsapp status|status video|parody|gameplay|walkthrough|tutorial|how to)\b/i.test(title);
      if (isMultiSongCompilation || durationSec > 660 || (durationSec > 0 && durationSec < 15)) {
        if (!query.toLowerCase().includes('jukebox') && !query.toLowerCase().includes('compilation')) {
          continue;
        }
      }

      const thumbs = v.thumbnail?.thumbnails || [];
      let thumbnail = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      if (thumbnail.startsWith('//')) thumbnail = `https:${thumbnail}`;

      tracks.push({
        id: `yt_${videoId}`,
        youtube_id: videoId,
        title: decodeHtml(title),
        artist: decodeHtml(channelName),
        album: 'YouTube Music Track',
        duration: durationSec,
        image: thumbnail,
        audio_url: `https://www.youtube.com/watch?v=${videoId}`,
        source: 'youtube',
        language: 'Global',
        media_type: 'music'
      });
      if (tracks.length >= limit) break;
    }
    return tracks;
  } catch (err) {
    console.warn('[YouTube Scraper Warning]:', err.message);
    return [];
  }
};

// iTunes Global Music & OST Search Engine (Official Soundtracks, Anime Openings, TV Series Themes)
export const fetchITunesTracks = async (query, limit = 12) => {
  if (!query || !query.trim()) return [];
  try {
    const url = `https://itunes.apple.com/search?media=music&entity=song&limit=${limit}&term=${encodeURIComponent(query.trim())}`;
    const response = await axios.get(url, { timeout: 6000 });
    const results = response.data?.results || [];
    return results
      .filter(r => r.trackId && r.trackName && r.previewUrl)
      .map(r => {
        const artwork = (r.artworkUrl100 || r.artworkUrl60 || '').replace(/100x100bb|60x60bb/, '600x600bb');
        return {
          id: `it_${r.trackId}`,
          title: decodeHtml(r.trackName),
          artist: decodeHtml(r.artistName || 'Unknown Artist'),
          album: decodeHtml(r.collectionName || 'Single'),
          duration: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 30,
          image: artwork,
          audio_url: r.previewUrl,
          source: 'itunes',
          language: 'Global',
          media_type: 'music'
        };
      });
  } catch (err) {
    console.warn('[iTunes Search Warning]:', err.message);
    return [];
  }
};

// In-memory cache with 5-minute TTL for lightning-fast loads + regular background refreshes
const trendingCache = new Map();
let chartsCache = { data: null, timestamp: 0 };
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// Detect generic compilation albums to avoid misleading posters on classic tracks
export const isCompilationAlbum = (albumName) => {
  if (!albumName) return false;
  return /\b(hits|romantic|classics|best of|special|dance|hot|valentines?|trending|world music|compilation|jukebox|mix|vol\.?|volume|party|forever|heartbeats|soulful|vibes?|playlist|wedding|anniversary|mashup|through the years|next on repeat|road trip|love songs|top \d+|all time|collection|superhit|cafe|workout|gym|party tyme|karaoke|practice|tribute|greatest hits|popular hit songs)\b/i.test(albumName);
};

// Sort original movie / single studio releases ahead of generic third-party compilation albums
export const sortOriginalAlbumsFirst = (songs) => {
  if (!songs || !Array.isArray(songs)) return [];
  return [...songs].sort((a, b) => {
    const aComp = isCompilationAlbum(a.album);
    const bComp = isCompilationAlbum(b.album);
    if (!aComp && bComp) return -1;
    if (aComp && !bComp) return 1;
    return 0;
  });
};

// Multi-language & genre trending search queries continuously updated with verified authentic hit titles
const TRENDING_QUERIES = {
  all: ['Trending Songs 2026', 'Billboard Hot 100', 'Top Hits Global', 'Viral Hits'],
  blues_rap: ['Blues Rap Hits', 'Best of Blues', 'Top Blues Rap Songs', 'Trending Blues', 'Blues Classics', 'Rap and Blues', 'Blues Rock Hits'],
  rap: ['Top Rap Hits', 'Rap Caviar', 'Trending Hip Hop', 'Global Rap Songs', 'Best Rap 2026', 'Viral Rap', 'Hip Hop Hits', 'Underground Rap'],
  rock: ['Top Rock Hits', 'Trending Rock', 'Rock Classics', 'Best Rock Songs 2026', 'Viral Rock', 'Global Rock Hits', 'Alternative Rock', 'Hard Rock'],
  kpop: ['K-Pop Top Hits', 'Trending K-Pop 2026', 'Best K-Pop Songs', 'Viral K-Pop', 'K-Pop Girl Groups', 'K-Pop Boy Groups', 'K-Pop Global', 'Korean Pop Hits'],
  korean: ['Korean OST Hits', 'Trending Korean Drama Songs', 'Best K-Drama OST', 'Korean Hits 2026', 'Korean Pop', 'K-Drama Soundtrack', 'Viral Korean', 'Korean Acoustic'],
  hindi: ['Latest Hindi Hits', 'Trending Bollywood 2026', 'Top Hindi Songs', 'Bollywood Hits', 'Viral Hindi', 'Best of Bollywood', 'Hindi Romantic Hits', 'Hindi Party Songs'],
  anime: ['Anime Openings', 'Top Anime OST', 'Trending Anime Songs', 'Best Anime Endings', 'Viral Anime Music', 'Japanese Anime Hits', 'J-Pop Anime', 'Epic Anime Soundtracks'],
  english: ['Top English Hits', 'Global Pop Songs', 'Trending English 2026', 'Billboard Top 50', 'Viral English Songs', 'Best Pop Music', 'English Acoustic', 'English Dance Hits'],
  kannada: ['Kannada Top Hits', 'Trending Kannada Songs 2026', 'Best of Kannada', 'Sandalwood Hits', 'Viral Kannada', 'Kannada Romantic', 'Kannada Mass Songs', 'Kannada Melody'],
  malayalam: ['Malayalam Top Hits', 'Trending Malayalam 2026', 'Mollywood Hits', 'Best Malayalam Songs', 'Viral Malayalam', 'Malayalam Melody', 'Malayalam Romantic', 'Malayalam Party'],
  telugu: ['Telugu Top Hits', 'Trending Tollywood 2026', 'Best Telugu Songs', 'Tollywood Hits', 'Viral Telugu', 'Telugu Mass Songs', 'Telugu Romantic', 'Telugu Melody'],
  tamil: ['Tamil Top Hits', 'Trending Kollywood 2026', 'Best Tamil Songs', 'Kollywood Hits', 'Viral Tamil', 'Tamil Mass Songs', 'Tamil Romantic', 'Tamil Melody'],
  marathi: ['Marathi Top Hits', 'Trending Marathi 2026', 'Best Marathi Songs', 'Marathi Hits', 'Viral Marathi', 'Marathi Party Songs', 'Marathi Romantic', 'Marathi Melody']
};

// Helper: fetch songs from JioSaavn by query and prioritize original soundtrack albums
export const fetchSaavnSongs = async (query, n = 8) => {
  const fetchCount = Math.max(n * 2, 20);
  const url = `${JIOSAAVN_BASE}?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=${fetchCount}&p=1&q=${encodeURIComponent(query)}`;
  const response = await axios.get(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    timeout: 10000
  });
  const rawResults = (response.data.results || [])
    .map(formatSong)
    .filter(s => s && s.audio_url && !isSpamTrack(s));

  // Prioritize original movie / studio soundtrack albums ahead of generic compilation albums
  rawResults.sort((a, b) => {
    const aComp = isCompilationAlbum(a.album);
    const bComp = isCompilationAlbum(b.album);
    if (!aComp && bComp) return -1;
    if (aComp && !bComp) return 1;
    return 0;
  });

  return rawResults.slice(0, n);
};

// Aggressive normalization to prevent remixes/duplicate songs from flooding feeds
const getBaseTitle = (title) => {
  if (!title) return '';
  return title.toLowerCase()
    .replace(/\s*\(.*?\)\s*/g, '')
    .replace(/\s*\[.*?\]\s*/g, '')
    .replace(/\s*-.*$/g, '')
    .replace(/\s*\|.*$/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
};

const getBaseArtist = (artist) => {
  if (!artist) return '';
  return artist.toLowerCase().split(',')[0].replace(/[^a-z0-9]/g, '').substring(0, 5);
};

// Direct helper for Home page live trending music feed (Dual-Engine + Live Charts)
export const getTrendingMusicDirect = async (limit = 12) => {
  const seen = new Set();
  const seenAlbums = new Set();
  const songs = [];

  // 1. Fetch live JioSaavn 'Trending Today' chart (listid 110858205)
  try {
    const chartUrl = `${JIOSAAVN_BASE}?__call=playlist.getDetails&listid=110858205&api_version=4&_format=json`;
    const chartRes = await axios.get(chartUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      timeout: 8000
    });
    const chartList = chartRes.data?.list || [];
    for (const item of chartList) {
      const formatted = formatSong(item);
      if (formatted && formatted.audio_url && !isSpamTrack(formatted)) {
        if (isCompilationAlbum(formatted.album)) {
          const albumKey = (formatted.album || '').toLowerCase().trim();
          if (seenAlbums.has(albumKey)) continue;
          seenAlbums.add(albumKey);
        }
        const baseTitle = getBaseTitle(formatted.title);
        const key = baseTitle.length > 5 ? baseTitle : `${baseTitle}_${getBaseArtist(formatted.artist)}`;
        if (!seen.has(key) && !seen.has(formatted.id)) {
          seen.add(key);
          seen.add(formatted.id);
          songs.push({ ...formatted, poster_path: formatted.image, media_type: 'music' });
        }
      }
      if (songs.length >= limit) break;
    }
  } catch (err) {
    console.warn('[Trending Music Direct JioSaavn Chart Warning]:', err.message);
  }

  // 2. Fetch fresh live YouTube trending tracks if more are needed
  if (songs.length < limit) {
    try {
      const ytSongs = await fetchYouTubeTracks('Trending Songs 2026 Top Hits', 6);
      for (const s of ytSongs) {
        const key = `${getBaseTitle(s.title)}_${getBaseArtist(s.artist)}`;
        if (!seen.has(key) && !seen.has(s.id)) {
          seen.add(key);
          seen.add(s.id);
          songs.push({ ...s, poster_path: s.image, media_type: 'music' });
        }
        if (songs.length >= limit) break;
      }
    } catch (e) {}
  }

  return songs.slice(0, limit);
};

// Delay helper to avoid JioSaavn rate limiting
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 1. Get Trending / Featured Songs by Language / Genre (Dual-Engine + Live Refreshed)
export const getTrendingMusic = async (req, res) => {
  const language = (req.query.language || 'all').toLowerCase();
  const page = parseInt(req.query.page || '1', 10);
  const limit = parseInt(req.query.limit || '24', 10);
  const forceRefresh = req.query.refresh === 'true';

  const cacheKey = `${language}_${page}_${limit}`;
  const cached = trendingCache.get(cacheKey);
  const now = Date.now();

  if (!forceRefresh && cached && (now - cached.timestamp < CACHE_TTL_MS)) {
    return res.json({
      language,
      page,
      total: cached.data.length,
      songs: cached.data,
      cached: true
    });
  }

  try {
    const seen = new Set();
    const seenAlbums = new Set();
    const collected = [];

    // ── CASE A: 'ALL HITS' — Powered by Live Official Trending Charts ──
    if (language === 'all') {
      // 1. Fetch live JioSaavn 'Trending Today' chart (contains 600 live songs)
      try {
        const chartUrl = `${JIOSAAVN_BASE}?__call=playlist.getDetails&listid=110858205&api_version=4&_format=json`;
        const chartRes = await axios.get(chartUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          timeout: 8000
        });
        const chartList = chartRes.data?.list || [];
        
        // Paginate directly through the 600-song live chart
        const offset = (page - 1) * limit;
        const pageItems = chartList.slice(offset, offset + limit + 10);

        for (const item of pageItems) {
          const formatted = formatSong(item);
          if (formatted && formatted.audio_url && !isSpamTrack(formatted)) {
            if (isCompilationAlbum(formatted.album)) {
              const albumKey = (formatted.album || '').toLowerCase().trim();
              if (seenAlbums.has(albumKey)) continue;
              seenAlbums.add(albumKey);
            }
            const baseTitle = getBaseTitle(formatted.title);
            const key = baseTitle.length > 5 ? baseTitle : `${baseTitle}_${getBaseArtist(formatted.artist)}`;
            if (!seen.has(key) && !seen.has(formatted.id)) {
              seen.add(key);
              seen.add(formatted.id);
              collected.push(formatted);
            }
          }
        }
      } catch (err) {
        console.warn('[JioSaavn Live Trending Chart Error]:', err.message);
      }

      // 2. Fetch fresh live YouTube trending tracks to augment
      if (collected.length < limit) {
        try {
          const ytSongs = await fetchYouTubeTracks(`Top Hits 2026 Viral Songs page ${page}`, 8);
          for (const s of (ytSongs || [])) {
            const key = `${getBaseTitle(s.title)}_${getBaseArtist(s.artist)}`;
            if (!seen.has(key) && !seen.has(s.id)) {
              seen.add(key);
              seen.add(s.id);
              collected.push(s);
            }
          }
        } catch (e) {}
      }
    } else {
      // ── CASE B: Specific Language/Genre Filter ──
      const queryList = TRENDING_QUERIES[language] || [`Trending ${language} Songs 2026`, `${language} Top Hits 2026`];

      // Dual-Engine: 1. Concurrently fetch JioSaavn tracks (Studio lossless masters with official album covers)
      const saavnPromises = queryList.slice(0, 8).map(async (q) => {
        try {
          const url = `${JIOSAAVN_BASE}?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=10&p=${page}&q=${encodeURIComponent(q)}`;
          const response = await axios.get(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
            timeout: 8000
          });
          const rawResults = (response.data.results || [])
            .map(formatSong)
            .filter(s => s && s.audio_url && !isSpamTrack(s) && isLanguageMatch(s, language));
          return sortOriginalAlbumsFirst(rawResults);
        } catch (err) {
          return [];
        }
      });

      // Dual-Engine: 2. Concurrently fetch official YouTube tracks
      const ytPrimaryQuery = queryList[0] || `${language} Top Hits`;
      const ytSecondaryQuery = queryList[1] || `${language} Songs`;
      const ytPromise = Promise.all([
        fetchYouTubeTracks(ytPrimaryQuery, 8),
        fetchYouTubeTracks(ytSecondaryQuery, 6)
      ]).then(arr => arr.flat().filter(s => !isSpamTrack(s) && isLanguageMatch(s, language))).catch(() => []);

      const [saavnResults, ytSongs] = await Promise.all([
        Promise.all(saavnPromises),
        ytPromise
      ]);

      // Primary: Add JioSaavn studio masters first so user gets authentic 500x500 official album covers
      for (const list of saavnResults) {
        for (const s of (list || [])) {
          if (isCompilationAlbum(s.album)) {
            const albumKey = (s.album || '').toLowerCase().trim();
            if (seenAlbums.has(albumKey)) continue;
            seenAlbums.add(albumKey);
          }
          const baseTitle = getBaseTitle(s.title);
        const key = baseTitle.length > 5 ? baseTitle : `${baseTitle}_${getBaseArtist(s.artist)}`;
          if (!seen.has(key) && !seen.has(s.id)) {
            seen.add(key);
            seen.add(s.id);
            collected.push(s);
          }
        }
      }

      // Secondary: Supplement with official YouTube tracks for tracks not in JioSaavn
      for (const s of (ytSongs || [])) {
        const baseTitle = getBaseTitle(s.title);
        const key = baseTitle.length > 5 ? baseTitle : `${baseTitle}_${getBaseArtist(s.artist)}`;
        if (!seen.has(key) && !seen.has(s.id)) {
          seen.add(key);
          seen.add(s.id);
          collected.push(s);
        }
      }
    }

    const finalSongs = collected.slice(0, limit);
    trendingCache.set(cacheKey, { data: finalSongs, timestamp: now });

    res.json({
      language,
      page,
      total: collected.length,
      songs: finalSongs
    });
  } catch (error) {
    console.error('[Music Controller Trending Error]:', error.message);
    res.status(500).json({ error: 'Failed to fetch trending music', songs: [] });
  }
};

// 2. Multi-Faceted Universal Search (Artists, Movies, Series, Anime, Songs, OSTs, Soundtracks — Zero Limits)
export const searchMusic = async (req, res) => {
  const { query, category } = req.query;
  const page = parseInt(req.query.page || '1', 10);
  const limit = parseInt(req.query.limit || '30', 10);
  const searchCat = (category || 'all').toLowerCase();

  if (!query || query.trim() === '') {
    return getTrendingMusic(req, res);
  }

  // Normalize common spelling/spacing quirks while keeping original query intact
  const rawQuery = query.trim();
  const normalizedQuery = rawQuery
    .replace(/\bevil\s+dead\s+arise\b/gi, 'Evil Dead Rise')
    .replace(/\bclassroom\s+of\s+elite\b/gi, 'Classroom of the Elite')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip natural-language filler words to extract core subject & keywords
  const cleaned = normalizedQuery
    .replace(/\b(a|an|the|song|songs|music|from|of|in|by|for|track|tracks|audio|mp3|video|official|full|listen|play|search|find)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const coreSubject = cleaned
    .replace(/\b(anime|series|tv|show|movie|film|ost|soundtrack|bgm|theme|opening|ending)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const candidateQueries = [rawQuery];
  if (normalizedQuery.toLowerCase() !== rawQuery.toLowerCase()) {
    candidateQueries.push(normalizedQuery);
  }
  if (cleaned && !candidateQueries.includes(cleaned)) {
    candidateQueries.push(cleaned);
  }
  if (coreSubject && coreSubject.length >= 3 && !candidateQueries.includes(coreSubject)) {
    candidateQueries.push(coreSubject);
  }

  // Category-driven expansions
  if (searchCat === 'artist') {
    candidateQueries.push(`${coreSubject || rawQuery} Hits`);
  } else if (searchCat === 'movie') {
    candidateQueries.push(`${coreSubject || rawQuery} Soundtrack`);
    candidateQueries.push(`${coreSubject || rawQuery} Songs`);
  } else if (searchCat === 'series') {
    candidateQueries.push(`${coreSubject || rawQuery} Soundtrack`);
    candidateQueries.push(`${coreSubject || rawQuery} Theme Song`);
    candidateQueries.push(`${coreSubject || rawQuery} OST`);
  } else if (searchCat === 'anime') {
    candidateQueries.push(`${coreSubject || rawQuery} Anime Opening`);
    candidateQueries.push(`${coreSubject || rawQuery} OST`);
  }

  // Split compound titles with colons, dashes, pipes, parentheses
  const subParts = normalizedQuery.split(/[:\-\–\|\(\)]+/).map(p => p.trim()).filter(p => p.length >= 3);
  for (const part of subParts) {
    if (!candidateQueries.includes(part)) {
      candidateQueries.push(part);
    }
  }

  // Smart YouTube queries (Primary: exact/normalized query; Secondary: OST/Soundtrack expansion if needed)
  let ytPrimaryQuery = normalizedQuery;
  if (searchCat === 'series' && !/soundtrack|ost|theme|song/i.test(normalizedQuery)) {
    ytPrimaryQuery = `${normalizedQuery} soundtrack theme song`;
  } else if (searchCat === 'anime' && !/opening|ending|ost|theme|song/i.test(normalizedQuery)) {
    ytPrimaryQuery = `${normalizedQuery} anime opening ost`;
  } else if (searchCat === 'movie' && !/soundtrack|ost|theme|song/i.test(normalizedQuery)) {
    ytPrimaryQuery = `${normalizedQuery} movie songs soundtrack`;
  }

  const ytSecondaryQuery =
    normalizedQuery.toLowerCase() !== rawQuery.toLowerCase()
      ? `${coreSubject || cleaned} soundtrack`
      : cleaned && cleaned.toLowerCase() !== ytPrimaryQuery.toLowerCase()
      ? `${cleaned} soundtrack`
      : `${ytPrimaryQuery} theme song`;

  try {
    const seen = new Set();
    const collectedSongs = [];
    let totalCount = 0;

    // Triple-Engine Concurrent Search (YouTube Full Tracks + JioSaavn 320kbps + iTunes Global Catalog)
    // Note: Do NOT apply regional language filters during explicit text search so users can find any Anime/Series/Movie/Global song!
    const ytPrimaryPromise = fetchYouTubeTracks(ytPrimaryQuery, 15).then(list =>
      (list || []).filter(s => !isSpamTrack(s))
    );
    const ytSecondaryPromise = fetchYouTubeTracks(ytSecondaryQuery, 10).then(list =>
      (list || []).filter(s => !isSpamTrack(s))
    );
    const itunesPromise = fetchITunesTracks(coreSubject || cleaned || normalizedQuery, 12).then(list =>
      (list || []).filter(s => !isSpamTrack(s))
    );

    const saavnPromises = candidateQueries.slice(0, 3).map(async (q) => {
      const url = `${JIOSAAVN_BASE}?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=${limit}&p=${page}&q=${encodeURIComponent(q)}`;
      try {
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
          },
          timeout: 8000
        });
        const rawResults = response.data.results || [];
        const cleanSongs = rawResults
          .map(formatSong)
          .filter(s => s && s.audio_url && !isSpamTrack(s));
        return {
          total: response.data.total || 0,
          songs: sortOriginalAlbumsFirst(cleanSongs)
        };
      } catch (err) {
        return { total: 0, songs: [] };
      }
    });

    const [ytPrimaryResults, ytSecondaryResults, itunesResults, ...saavnResults] = await Promise.all([
      ytPrimaryPromise,
      ytSecondaryPromise,
      itunesPromise,
      ...saavnPromises
    ]);

    const addUnique = (s) => {
      if (!s) return;
      const baseTitle = getBaseTitle(s.title);
      const key = baseTitle.length > 5 ? `${baseTitle}_${getBaseArtist(s.artist)}` : `${baseTitle}_${s.id}`;
      if (!seen.has(key) && !seen.has(s.id)) {
        seen.add(key);
        seen.add(s.id);
        collectedSongs.push(s);
      }
    };

    // Merge all 3 engines
    for (const resItem of saavnResults) {
      if (resItem && resItem.songs) {
        totalCount = Math.max(totalCount, resItem.total);
        for (const s of resItem.songs) addUnique(s);
      }
    }
    for (const s of (ytPrimaryResults || [])) addUnique(s);
    for (const s of (ytSecondaryResults || [])) addUnique(s);
    for (const s of (itunesResults || [])) addUnique(s);

    // Relevance scoring: ensure authentic tracks & official artists outrank knockoffs/covers/low-play spam
    const queryTokens = (cleaned || normalizedQuery)
      .toLowerCase()
      .split(/\s+/)
      .filter(t => t.length >= 2);
    const corePhrase = (coreSubject || cleaned || normalizedQuery).toLowerCase();
    const userWantsDerivative = /\b(cover|lofi|lo-?fi|piano|remix|masala|karaoke|instrumental|8d|16-?bit|8-?bit|slowed|reverb|mashup|tribute)\b/i.test(rawQuery);

    const scoreTrack = (song) => {
      const titleLower = (song.title || '').toLowerCase();
      const artistLower = (song.artist || '').toLowerCase();
      const hay = `${titleLower} ${artistLower} ${(song.album || '').toLowerCase()}`;
      let score = 0;

      if (corePhrase && (titleLower.includes(corePhrase) || artistLower.includes(corePhrase))) {
        score += 22;
      } else if (corePhrase && hay.includes(corePhrase)) {
        score += 14;
      }

      for (const tok of queryTokens) {
        if (hay.includes(tok)) score += 5;
      }

      // Demote knockoffs, covers, 8-bit emulations, piano versions, and ultra-low-play uploads unless explicitly queried
      if (!userWantsDerivative) {
        if (/\b(cover|emulation|piano\s*version|lofi|lo-?fi|karaoke|masala|not a .* song|tribute|instrumental|remix)\b/i.test(titleLower)) {
          score -= 28;
        }
        if (song.source === 'jiosaavn') {
          const plays = parseInt(song.play_count || '0', 10) || 0;
          if (plays >= 500000) score += 10;
          else if (plays >= 50000) score += 6;
          else if (plays > 0 && plays < 100) score -= 12;
        }
      }

      if (song.source === 'youtube') {
        score += 4;
        if (/\bofficial\b|\bmusic\s*video\b|\blyric/i.test(titleLower)) score += 4;
      } else if (song.source === 'jiosaavn') {
        score += 2;
      }
      return score;
    };

    collectedSongs.sort((a, b) => scoreTrack(b) - scoreTrack(a));

    res.json({
      query: rawQuery,
      category: searchCat,
      page,
      total: Math.max(totalCount, collectedSongs.length),
      songs: collectedSongs.slice(0, limit)
    });
  } catch (error) {
    console.error('[Music Controller Search Error]:', error.message);
    res.status(500).json({ error: 'Failed to search music catalog', songs: [] });
  }
};

// 3. Get Curated Regional Playlists / Charts (Dual-Engine + Cached & Live Refreshed)
export const getMusicCharts = async (req, res) => {
  const forceRefresh = req.query.refresh === 'true';
  const now = Date.now();

  if (!forceRefresh && chartsCache.data && (now - chartsCache.timestamp < CACHE_TTL_MS)) {
    return res.json(chartsCache.data);
  }

  const CHART_CATEGORIES = [
    {
      id: 'trending_global',
      title: 'Trending Globally 2026',
      subtitle: 'Top viral songs across all languages & platforms',
      ytQuery: 'Top Hits Global Official MV',
      saavnQuery: 'Trending Songs 2026'
    },
    {
      id: 'blues_rap',
      title: 'Blues Rap Anthems',
      subtitle: 'Lee Richardson, blues riffs & heavy swagger beats',
      ytQuery: 'Blues Rap Hits Official MV',
      saavnQuery: 'Best of Blues Rap'
    },
    {
      id: 'rap',
      title: 'Rap & Hip-Hop',
      subtitle: 'Heavy basslines, bars and global rap chart toppers',
      ytQuery: 'Top Hip Hop Hits 2026',
      saavnQuery: 'Trending Rap Songs'
    },
    {
      id: 'rock',
      title: 'Rock & Themes',
      subtitle: 'Greatest rock anthems, cinematic themes & guitar riffs',
      ytQuery: 'Trending Rock Hits Official MV',
      saavnQuery: 'Best Rock Songs 2026'
    },
    {
      id: 'kpop',
      title: 'K-Pop Worldwide',
      subtitle: 'Global K-Pop chart toppers & viral choreography',
      ytQuery: 'Top K-Pop Hits 2026 Official MV',
      saavnQuery: 'Trending K-Pop'
    },
    {
      id: 'korean',
      title: 'Korean Drama & OSTs',
      subtitle: 'Iconic Korean film & K-Drama soundtracks',
      ytQuery: 'Best Korean OST 2026',
      saavnQuery: 'Trending K-Drama Songs'
    },
    {
      id: 'bollywood',
      title: 'Hindi Bollywood 2026',
      subtitle: "Hindi cinema's biggest fresh tracks & mass anthems",
      ytQuery: 'Latest Hindi Hits Official Video',
      saavnQuery: 'Top Hindi Songs'
    },
    {
      id: 'anime',
      title: 'Anime & J-Pop',
      subtitle: 'Viral anime openings, battle themes & J-Rock',
      ytQuery: 'Trending Anime Openings',
      saavnQuery: 'Best Anime OST'
    },
    {
      id: 'global_pop',
      title: 'Global English Pop',
      subtitle: 'International English hits & Billboard toppers',
      ytQuery: 'Trending Global Pop Official Video',
      saavnQuery: 'Top English Hits'
    },
    {
      id: 'kannada',
      title: 'Kannada Sandalwood',
      subtitle: 'Hottest Kannada movie songs & BGM scores',
      ytQuery: 'Latest Kannada Hits Official Video',
      saavnQuery: 'Trending Kannada Songs'
    },
    {
      id: 'malayalam',
      title: 'Malayalam Mollywood',
      subtitle: 'Soulful Malayalam tracks & viral Mollywood hits',
      ytQuery: 'Trending Malayalam Songs 2026',
      saavnQuery: 'Top Malayalam Hits'
    },
    {
      id: 'telugu',
      title: 'Telugu Tollywood',
      subtitle: 'Trending Telugu cinema songs & mass themes',
      ytQuery: 'Latest Telugu Hits Official Video',
      saavnQuery: 'Top Telugu Songs'
    },
    {
      id: 'tamil',
      title: 'Tamil Kollywood',
      subtitle: 'Chart-toppers from Tamil cinema & Sai Abhyankkar themes',
      ytQuery: 'Trending Tamil Hits Official',
      saavnQuery: 'Top Tamil Songs'
    },
    {
      id: 'marathi',
      title: 'Marathi Cinema',
      subtitle: 'Energetic & soulful Marathi theatrical tracks',
      ytQuery: 'Latest Marathi Hits Official Video',
      saavnQuery: 'Top Marathi Songs'
    }
  ];

  // Fetch all regional charts concurrently for maximum speed and freshness
  const chartPromises = CHART_CATEGORIES.map(async (cat) => {
    try {
      const seen = new Set();
      const seenAlbums = new Set();
      const catSongs = [];

      // Concurrently fetch JioSaavn lossless masters and fresh live YouTube tracks
      const [saavnSongs, ytSongs] = await Promise.all([
        fetchSaavnSongs(cat.saavnQuery, 12).catch(() => []),
        fetchYouTubeTracks(cat.ytQuery, 6).catch(() => [])
      ]);

      // Prioritize studio masters with official album artwork
      for (const s of (saavnSongs || [])) {
        if (!isLanguageMatch(s, cat.id) || isSpamTrack(s)) continue;
        if (isCompilationAlbum(s.album)) {
          const albumKey = (s.album || '').toLowerCase().trim();
          if (seenAlbums.has(albumKey)) continue;
          seenAlbums.add(albumKey);
        }
        const baseTitle = getBaseTitle(s.title);
        const key = baseTitle.length > 5 ? baseTitle : `${baseTitle}_${getBaseArtist(s.artist)}`;
        if (!seen.has(key) && !seen.has(s.id)) {
          seen.add(key);
          seen.add(s.id);
          catSongs.push(s);
        }
      }

      for (const yt of (ytSongs || [])) {
        if (!isLanguageMatch(yt, cat.id) || isSpamTrack(yt)) continue;
        const baseTitle = getBaseTitle(yt.title);
        const key = baseTitle.length > 5 ? baseTitle : `${baseTitle}_${getBaseArtist(yt.artist)}`;
        if (!seen.has(key) && !seen.has(yt.id)) {
          seen.add(key);
          seen.add(yt.id);
          catSongs.push(yt);
        }
      }

      return {
        id: cat.id,
        title: cat.title,
        subtitle: cat.subtitle,
        songs: catSongs.slice(0, 10),
        isLive: true,
        updatedAt: now
      };
    } catch (e) {
      console.warn(`[Charts] Failed to fetch ${cat.id}:`, e.message);
      return { id: cat.id, title: cat.title, subtitle: cat.subtitle, songs: [], isLive: true };
    }
  });

  const charts = await Promise.all(chartPromises);
  chartsCache = { data: charts, timestamp: now };
  res.json(charts);
};

// 4. Get Song Details by ID
export const getSongDetails = async (req, res) => {
  const { id } = req.params;

  // Handle YouTube Track Details
  if (id && (id.startsWith('yt_') || id.length === 11)) {
    const videoId = id.startsWith('yt_') ? id.replace('yt_', '') : id;
    try {
      const url = `https://www.youtube.com/watch?v=${videoId}`;
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        timeout: 8000
      });
      const html = response.data;
      let title = 'YouTube Track';
      let artist = 'YouTube Artist';
      let duration = 0;
      const image = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      const titleMatch = html.match(/<title>(.*?)<\/title>/);
      if (titleMatch) {
        title = decodeHtml(titleMatch[1].replace(' - YouTube', '').trim());
      }
      const lenMatch = html.match(/"approxDurationMs":"(\d+)"/);
      if (lenMatch) {
        duration = Math.floor(parseInt(lenMatch[1], 10) / 1000);
      }
      const ownerMatch = html.match(/"ownerChannelName":"(.*?)"/);
      if (ownerMatch) {
        artist = decodeHtml(ownerMatch[1]);
      }

      const songData = {
        id: `yt_${videoId}`,
        youtube_id: videoId,
        title,
        artist,
        album: 'YouTube Music Track',
        duration,
        image,
        audio_url: `https://www.youtube.com/watch?v=${videoId}`,
        source: 'youtube',
        language: 'Global',
        media_type: 'music'
      };

      let recommendations = [];
      try {
        const cleanRecQuery = artist ? `${artist} songs` : title;
        recommendations = await fetchYouTubeTracks(cleanRecQuery, 6);
        recommendations = recommendations.filter(r => r.id !== songData.id);
      } catch (e) {}

      return res.json({
        ...songData,
        recommendations
      });
    } catch (err) {
      return res.json({
        id: `yt_${videoId}`,
        youtube_id: videoId,
        title: 'YouTube Track',
        artist: 'YouTube Artist',
        album: 'YouTube Music Track',
        duration: 0,
        image: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        audio_url: `https://www.youtube.com/watch?v=${videoId}`,
        source: 'youtube',
        language: 'Global',
        media_type: 'music',
        recommendations: []
      });
    }
  }

  // JioSaavn Track Details
  try {
    const url = `${JIOSAAVN_BASE}?__call=song.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&pids=${id}`;
    const response = await axios.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      timeout: 10000
    });

    const songData = response.data[id] || Object.values(response.data || {})[0];
    if (!songData) {
      return res.status(404).json({ error: 'Song not found' });
    }

    const formatted = formatSong(songData);

    let recommendations = [];
    try {
      const recQuery = formatted.artist ? `${formatted.artist} hits` : formatted.title;
      const recUrl = `${JIOSAAVN_BASE}?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=8&p=1&q=${encodeURIComponent(recQuery)}`;
      const recRes = await axios.get(recUrl, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 6000 });
      recommendations = (recRes.data.results || [])
        .map(formatSong)
        .filter(s => s && s.audio_url && s.id !== formatted.id && !isSpamTrack(s))
        .slice(0, 6);
    } catch (e) {
      // Recommendations non-blocking
    }

    res.json({
      ...formatted,
      recommendations
    });
  } catch (error) {
    console.error('[Music Controller Song Detail Error]:', error.message);
    res.status(500).json({ error: 'Failed to fetch song details' });
  }
};

// ── Lyrics Lookup Cache & Multi-Provider Synced Fetchers ──────────────────────
const LRCLIB_HEADERS = {
  'User-Agent': 'SyncStream/1.0 (https://github.com/abhiAbhayj/SyncStream)'
};
const NETEASE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Referer: 'https://music.163.com/'
};

const lyricsCache = new Map(); // key -> { payload, expiresAt }
const LYRICS_CACHE_HIT_TTL_MS = 30 * 60 * 1000;
const LYRICS_CACHE_MISS_TTL_MS = 2 * 60 * 1000;

const setLyricsCache = (key, payload, isHit) => {
  if (lyricsCache.size >= 500) {
    const oldestKey = lyricsCache.keys().next().value;
    if (oldestKey) lyricsCache.delete(oldestKey);
  }
  lyricsCache.set(key, {
    payload,
    expiresAt: Date.now() + (isHit ? LYRICS_CACHE_HIT_TTL_MS : LYRICS_CACHE_MISS_TTL_MS)
  });
};

const stripLrcTagsToPlain = (lrcStr) => {
  if (!lrcStr || typeof lrcStr !== 'string') return '';
  return lrcStr
    .replace(/\[[^\]]*\]/g, '')
    .replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => !/^(?:作词|作曲|编曲|制作人|混音|母带|录音|吉他|贝斯|鼓|和声|词曲|统筹|监制|出品|发行|OP|SP)\s*[:：]/i.test(l))
    .join('\n')
    .trim();
};

const fetchNetEaseLyricsCandidates = async (cleanTitle, targetArtists, targetDurationSec, rawArtistForQuery) => {
  try {
    const searchArtist = targetArtists[0] || rawArtistForQuery || '';
    const q = searchArtist ? `${cleanTitle} ${searchArtist}` : cleanTitle;
    const searchUrl = `https://music.163.com/api/search/get?s=${encodeURIComponent(q)}&type=1&limit=5`;
    const searchRes = await axios.get(searchUrl, { headers: NETEASE_HEADERS, timeout: 3000 });
    const songs = searchRes.data?.result?.songs || [];
    if (!songs.length) return [];

    // Pre-score track metadata strictly BEFORE downloading lyrics payloads
    const qualified = [];
    for (const s of songs) {
      const candArtist = (s.artists || []).map((a) => a.name).filter(Boolean).join(', ');
      const preCand = {
        trackName: s.name || '',
        artistName: candArtist,
        duration: Math.round((Number(s.duration) || 0) / 1000)
      };
      const preScore = scoreLyricsCandidate(preCand, cleanTitle, targetArtists, targetDurationSec, toEnglishText);
      if (preScore >= 0.36) {
        qualified.push({ id: s.id, preCand, preScore });
      }
    }

    qualified.sort((a, b) => b.preScore - a.preScore);
    const topTargets = qualified.slice(0, 2);
    if (!topTargets.length) return [];

    const lyricResults = await Promise.allSettled(
      topTargets.map(async ({ id, preCand }) => {
        const lyrUrl = `https://music.163.com/api/song/lyric?id=${id}&lv=1&tv=-1&kv=-1`;
        const lRes = await axios.get(lyrUrl, { headers: NETEASE_HEADERS, timeout: 2800 });
        const mainLrc = lRes.data?.lrc?.lyric || '';
        const romaLrc = lRes.data?.romalrc?.lyric || '';

        // Prefer romanized synced timestamps when primary LRC is mostly CJK Hanzi
        const cjkCount = (mainLrc.match(/[\u4E00-\u9FFF]/g) || []).length;
        const alphaNumCount = Math.max(1, mainLrc.replace(/\[[^\]]*\]|\s/g, '').length);
        const preferRoma = cjkCount / alphaNumCount > 0.3 && /\[\d+:\d+/.test(romaLrc);
        const chosenLrc = preferRoma ? romaLrc : mainLrc;
        if (!chosenLrc) return null;

        const hasSyncedTag = /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(chosenLrc);
        return {
          ...preCand,
          syncedLyrics: hasSyncedTag ? chosenLrc : null,
          plainLyrics: stripLrcTagsToPlain(chosenLrc),
          _source: 'NetEase',
          _providerBonus: 0
        };
      })
    );

    return lyricResults
      .filter((r) => r.status === 'fulfilled' && r.value)
      .map((r) => r.value);
  } catch {
    return [];
  }
};

// 5. Get Lyrics (Synced & Plain) Transliterated into English Latin Text
export const getLyrics = async (req, res) => {
  const { title, artist, duration, songId, refresh } = req.query;

  if (!title) {
    return res.status(400).json({ error: 'Title is required for lyrics lookup' });
  }

  const targetDurationSec = parseDurationSecondsInput(duration);
  const artistInfo = extractArtistList(artist || '');
  const { cleanTitle, altTitle, embeddedArtists } = cleanLyricsTitle(title, artistInfo.allArtists);

  // Use credited singers first; if raw artist was missing or a label channel (Sony/T-Series), use extracted artist from title
  const effectiveTargetArtists =
    !artistInfo.isLabelOnly && artistInfo.allArtists.length > 0
      ? artistInfo.allArtists
      : embeddedArtists;
  const searchArtist = effectiveTargetArtists[0] || '';

  const cacheKey = `${cleanTitle.toLowerCase()}|${effectiveTargetArtists.join(',').toLowerCase()}|${targetDurationSec}|${songId || ''}`;
  if (refresh !== '1') {
    const cached = lyricsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json(cached.payload);
    }
  }

  const buildLyricsResponse = (candidate) => {
    const parsedLines = candidate._parsedSynced || parseSyncedLyrics(candidate.syncedLyrics, toEnglishText);
    const nonEmptyCount = parsedLines.filter((l) => Boolean(l.text)).length;
    return {
      has_lyrics: true,
      synced: nonEmptyCount >= 2,
      syncedLyrics: nonEmptyCount >= 2 ? parsedLines : [],
      plainLyrics: toEnglishText(candidate.plainLyrics || ''),
      source: candidate._source || 'LRCLIB'
    };
  };

  try {
    const plainFallbackPool = [];

    // ── Stage 1: Fast LRCLIB exact /api/get lookup ───────────────────────────
    if (searchArtist) {
      try {
        let lrcUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(searchArtist)}`;
        if (targetDurationSec > 0) lrcUrl += `&duration=${targetDurationSec}`;

        const lrcRes = await axios.get(lrcUrl, { headers: LRCLIB_HEADERS, timeout: 3000 });
        if (lrcRes.data && (lrcRes.data.syncedLyrics || lrcRes.data.plainLyrics)) {
          const cand = { ...lrcRes.data, _source: 'LRCLIB', _providerBonus: 0.04 };
          const score = scoreLyricsCandidate(cand, cleanTitle, effectiveTargetArtists, targetDurationSec, toEnglishText);
          if (score >= 0) {
            const parsed = cand.syncedLyrics ? parseSyncedLyrics(cand.syncedLyrics, toEnglishText) : [];
            if (parsed.filter((l) => Boolean(l.text)).length >= 2) {
              const payload = buildLyricsResponse({ ...cand, _parsedSynced: parsed });
              setLyricsCache(cacheKey, payload, true);
              return res.json(payload);
            }
            if (cand.plainLyrics) plainFallbackPool.push(cand);
          }
        }
      } catch {}
    }

    // ── Stage 2: Parallel Multi-Query LRCLIB + Verified NetEase Synced Search ──
    const lrcSearchUrls = [];
    if (searchArtist) {
      lrcSearchUrls.push(
        `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(searchArtist)}`
      );
    }
    if (effectiveTargetArtists.length > 1) {
      // Catches Bollywood/OST tracks where lyricist or composer is listed 1st and lead singer 2nd
      lrcSearchUrls.push(
        `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${effectiveTargetArtists[1]}`)}`
      );
    }
    lrcSearchUrls.push(
      `https://lrclib.net/api/search?q=${encodeURIComponent(altTitle || cleanTitle)}`
    );

    const uniqueLrcUrls = [...new Set(lrcSearchUrls)];

    const [netEaseSettled, ...lrcSettled] = await Promise.allSettled([
      fetchNetEaseLyricsCandidates(cleanTitle, effectiveTargetArtists, targetDurationSec, searchArtist),
      ...uniqueLrcUrls.map((u) => axios.get(u, { headers: LRCLIB_HEADERS, timeout: 3800 }))
    ]);

    const lrclibCandidates = [];
    for (const item of lrcSettled) {
      if (item.status === 'fulfilled' && Array.isArray(item.value?.data)) {
        for (const cand of item.value.data) {
          lrclibCandidates.push({ ...cand, _source: 'LRCLIB', _providerBonus: 0.04 });
        }
      }
    }

    const netEaseCandidates =
      netEaseSettled.status === 'fulfilled' && Array.isArray(netEaseSettled.value)
        ? netEaseSettled.value
        : [];

    const bestMatch = pickBestLyricsCandidate(
      [...lrclibCandidates, ...netEaseCandidates, ...plainFallbackPool],
      cleanTitle,
      effectiveTargetArtists,
      targetDurationSec,
      toEnglishText
    );

    if (bestMatch) {
      const payload = buildLyricsResponse(bestMatch);
      if (payload.synced) {
        setLyricsCache(cacheKey, payload, true);
        return res.json(payload);
      }
      // Keep verified plain match in case JioSaavn / LyricsOVH also lack synced timestamps
      plainFallbackPool.push(bestMatch);
    }

    // ── Stage 3: Verified Plain Lyrics Fallbacks (only when no synced LRC exists) ─
    if (plainFallbackPool.length > 0) {
      const bestPlain = pickBestLyricsCandidate(
        plainFallbackPool,
        cleanTitle,
        effectiveTargetArtists,
        targetDurationSec,
        toEnglishText
      );
      if (bestPlain && bestPlain.plainLyrics) {
        const payload = {
          has_lyrics: true,
          synced: false,
          syncedLyrics: [],
          plainLyrics: toEnglishText(bestPlain.plainLyrics),
          source: bestPlain._source || 'LRCLIB'
        };
        setLyricsCache(cacheKey, payload, true);
        return res.json(payload);
      }
    }

    // Parallel fallback to JioSaavn native plain lyrics and Lyrics.ovh
    const isJioSaavnId = songId && !String(songId).startsWith('yt_') && !String(songId).startsWith('it_');
    const [jioSettled, ovhSettled] = await Promise.allSettled([
      isJioSaavnId
        ? axios.get(
            `${JIOSAAVN_BASE}?__call=lyrics.getLyrics&_format=json&_marker=0&api_version=4&ctx=web6dot0&lyrics_id=${songId}`,
            { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 3500 }
          )
        : Promise.resolve(null),
      searchArtist
        ? axios.get(
            `https://api.lyrics.ovh/v1/${encodeURIComponent(searchArtist)}/${encodeURIComponent(cleanTitle)}`,
            { timeout: 3000 }
          )
        : Promise.resolve(null)
    ]);

    if (jioSettled.status === 'fulfilled' && jioSettled.value?.data?.lyrics) {
      const rawPlain = jioSettled.value.data.lyrics.replace(/<br\s*[\/]?>/gi, '\n').trim();
      if (rawPlain) {
        const payload = {
          has_lyrics: true,
          synced: false,
          syncedLyrics: [],
          plainLyrics: toEnglishText(rawPlain),
          source: 'JioSaavn'
        };
        setLyricsCache(cacheKey, payload, true);
        return res.json(payload);
      }
    }

    if (ovhSettled.status === 'fulfilled' && ovhSettled.value?.data?.lyrics) {
      const rawOvh = String(ovhSettled.value.data.lyrics).trim();
      if (rawOvh.length > 20) {
        const payload = {
          has_lyrics: true,
          synced: false,
          syncedLyrics: [],
          plainLyrics: toEnglishText(rawOvh),
          source: 'Lyrics.ovh'
        };
        setLyricsCache(cacheKey, payload, true);
        return res.json(payload);
      }
    }

    // ── No confident match found — return empty rather than wrong lyrics ───────
    const missPayload = {
      has_lyrics: false,
      synced: false,
      syncedLyrics: [],
      plainLyrics: 'No synchronized or plain lyrics were found for this track. Enjoy the music!',
      source: null
    };
    setLyricsCache(cacheKey, missPayload, false);
    res.json(missPayload);
  } catch (err) {
    console.error('[Music Controller Lyrics Error]:', err.message);
    res.status(500).json({ error: 'Failed to retrieve lyrics' });
  }
};

// ── Playlists & Favorite Library Controller Methods ────────────────────────

const getUserId = (req) => {
  return req.user?.id || req.headers['x-user-id'] || null;
};

// 1. Get all playlists for current user
export const getUserPlaylists = async (req, res) => {
  const userId = getUserId(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to view your playlists.' });
  }

  try {
    const [rows] = await db.query(
      `SELECT p.id, p.user_id, p.name, p.description, p.created_at,
              COUNT(s.id) as track_count,
              (SELECT image FROM playlist_songs WHERE playlist_id = p.id ORDER BY added_at DESC LIMIT 1) as cover_image
       FROM user_playlists p
       LEFT JOIN playlist_songs s ON p.id = s.playlist_id
       WHERE p.user_id = ?
       GROUP BY p.id
       ORDER BY p.created_at DESC`,
      [userId]
    );
    res.json(rows);
  } catch (err) {
    console.error('[Music Controller Get Playlists Error]:', err.message);
    res.status(500).json({ error: 'Failed to fetch playlists.' });
  }
};

// 2. Create a new playlist
export const createPlaylist = async (req, res) => {
  const userId = getUserId(req);
  const { name, description } = req.body;

  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to create playlists.' });
  }
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Playlist name is required.' });
  }

  try {
    const [result] = await db.query(
      'INSERT INTO user_playlists (user_id, name, description) VALUES (?, ?, ?)',
      [userId, name.trim(), (description || '').trim()]
    );
    res.status(201).json({
      id: result.insertId,
      user_id: userId,
      name: name.trim(),
      description: (description || '').trim(),
      track_count: 0,
      cover_image: null,
      created_at: new Date()
    });
  } catch (err) {
    console.error('[Music Controller Create Playlist Error]:', err.message);
    res.status(500).json({ error: 'Failed to create playlist.' });
  }
};

// 3. Delete a playlist
export const deletePlaylist = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;

  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to manage playlists.' });
  }

  try {
    await db.query('DELETE FROM user_playlists WHERE id = ? AND user_id = ?', [id, userId]);
    res.json({ success: true, message: 'Playlist deleted.' });
  } catch (err) {
    console.error('[Music Controller Delete Playlist Error]:', err.message);
    res.status(500).json({ error: 'Failed to delete playlist.' });
  }
};

// 3b. Update a playlist name & description
export const updatePlaylist = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { name, description } = req.body;

  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to manage playlists.' });
  }
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Playlist name is required.' });
  }

  try {
    const [result] = await db.query(
      'UPDATE user_playlists SET name = ?, description = ? WHERE id = ? AND user_id = ?',
      [name.trim(), (description || '').trim(), id, userId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Playlist not found or unauthorized.' });
    }
    res.json({
      success: true,
      message: 'Playlist updated successfully.',
      playlist: {
        id: isNaN(parseInt(id, 10)) ? id : parseInt(id, 10),
        name: name.trim(),
        description: (description || '').trim()
      }
    });
  } catch (err) {
    console.error('[Music Controller Update Playlist Error]:', err.message);
    res.status(500).json({ error: 'Failed to update playlist.' });
  }
};

// 4. Get songs inside a playlist
export const getPlaylistSongs = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;

  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to view playlist tracks.' });
  }

  try {
    const [playlists] = await db.query('SELECT * FROM user_playlists WHERE id = ? AND user_id = ?', [id, userId]);
    if (!playlists.length) {
      return res.status(404).json({ error: 'Playlist not found.' });
    }

    const [songs] = await db.query(
      'SELECT song_id as id, title, artist, album, duration, image, audio_url, added_at FROM playlist_songs WHERE playlist_id = ? ORDER BY added_at DESC',
      [id]
    );

    res.json({
      playlist: playlists[0],
      songs: songs.map(s => ({ ...s, media_type: 'music' }))
    });
  } catch (err) {
    console.error('[Music Controller Get Playlist Songs Error]:', err.message);
    res.status(500).json({ error: 'Failed to fetch playlist songs.' });
  }
};

// 5. Add song to playlist
export const addSongToPlaylist = async (req, res) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { song } = req.body;

  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to add songs.' });
  }
  if (!song || !song.id || !song.audio_url) {
    return res.status(400).json({ error: 'Valid song payload is required.' });
  }

  try {
    const [playlists] = await db.query('SELECT id FROM user_playlists WHERE id = ? AND user_id = ?', [id, userId]);
    if (!playlists.length) {
      return res.status(404).json({ error: 'Playlist not found.' });
    }

    await db.query(
      `INSERT INTO playlist_songs (playlist_id, song_id, title, artist, album, duration, image, audio_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         title = VALUES(title),
         artist = VALUES(artist),
         album = VALUES(album),
         duration = VALUES(duration),
         image = VALUES(image),
         audio_url = VALUES(audio_url)`,
      [
        id,
        song.id,
        song.title || 'Unknown Title',
        song.artist || 'Unknown Artist',
        song.album || 'Single',
        parseInt(song.duration || '0', 10),
        song.image || song.poster_path || '',
        song.audio_url
      ]
    );

    res.json({ success: true, message: 'Song added to playlist.' });
  } catch (err) {
    console.error('[Music Controller Add Playlist Song Error]:', err.message);
    res.status(500).json({ error: 'Failed to add song to playlist.' });
  }
};

// 6. Remove song from playlist
export const removeSongFromPlaylist = async (req, res) => {
  const userId = getUserId(req);
  const { id, songId } = req.params;

  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to manage playlist songs.' });
  }

  try {
    await db.query(
      `DELETE s FROM playlist_songs s
       JOIN user_playlists p ON s.playlist_id = p.id
       WHERE s.playlist_id = ? AND s.song_id = ? AND p.user_id = ?`,
      [id, songId, userId]
    );
    res.json({ success: true, message: 'Song removed from playlist.' });
  } catch (err) {
    console.error('[Music Controller Remove Playlist Song Error]:', err.message);
    res.status(500).json({ error: 'Failed to remove song from playlist.' });
  }
};

// 7. Get user's Favorite Songs / Liked Library
export const getUserFavorites = async (req, res) => {
  const userId = getUserId(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to view favorite songs.' });
  }

  try {
    const [songs] = await db.query(
      'SELECT song_id as id, title, artist, album, duration, image, audio_url, saved_at FROM user_favorite_songs WHERE user_id = ? ORDER BY saved_at DESC',
      [userId]
    );
    res.json(songs.map(s => ({ ...s, media_type: 'music' })));
  } catch (err) {
    console.error('[Music Controller Get Favorites Error]:', err.message);
    res.status(500).json({ error: 'Failed to fetch favorite songs.' });
  }
};

// 8. Add song to user's favorites
export const addFavoriteSong = async (req, res) => {
  const userId = getUserId(req);
  const { song } = req.body;

  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to save favorites.' });
  }
  if (!song || !song.id || !song.audio_url) {
    return res.status(400).json({ error: 'Valid song payload is required.' });
  }

  try {
    await db.query(
      `INSERT INTO user_favorite_songs (user_id, song_id, title, artist, album, duration, image, audio_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         title = VALUES(title),
         artist = VALUES(artist),
         album = VALUES(album),
         duration = VALUES(duration),
         image = VALUES(image),
         audio_url = VALUES(audio_url)`,
      [
        userId,
        song.id,
        song.title || 'Unknown Title',
        song.artist || 'Unknown Artist',
        song.album || 'Single',
        parseInt(song.duration || '0', 10),
        song.image || song.poster_path || '',
        song.audio_url
      ]
    );
    res.json({ success: true, message: 'Added to favorites.' });
  } catch (err) {
    console.error('[Music Controller Add Favorite Error]:', err.message);
    res.status(500).json({ error: 'Failed to save favorite song.' });
  }
};

// 9. Remove song from user's favorites
export const removeFavoriteSong = async (req, res) => {
  const userId = getUserId(req);
  const { songId } = req.params;

  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to remove favorite.' });
  }

  try {
    await db.query('DELETE FROM user_favorite_songs WHERE user_id = ? AND song_id = ?', [userId, songId]);
    res.json({ success: true, message: 'Removed from favorites.' });
  } catch (err) {
    console.error('[Music Controller Remove Favorite Error]:', err.message);
    res.status(500).json({ error: 'Failed to remove favorite song.' });
  }
};
