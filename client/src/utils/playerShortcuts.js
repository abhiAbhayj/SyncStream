/**
 * Shared keyboard shortcut & postMessage control utilities for HTML5 VideoPlayer and iframe EmbedPlayer.
 */

export const isEditableKeyboardTarget = (target, containerEl = null) => {
  if (!target || !(target instanceof Element)) return false;
  if (target.closest('[contenteditable="true"], [role="dialog"], [aria-modal="true"]')) return true;

  const tag = target.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') {
    const inputType = (target.getAttribute('type') || 'text').toLowerCase();
    // Allow global playback shortcuts when an input range slider inside the player has focus,
    // except arrow keys which move the slider natively.
    return inputType !== 'range';
  }

  // Do not hijack Space/Enter when focus is explicitly on an interactive control outside the player container
  const interactive = target.closest('button, a, [role="button"], [role="menuitem"]');
  if (interactive && (!containerEl || !containerEl.contains(interactive))) {
    return true;
  }

  return false;
};

/**
 * Resolve standardized player action from a browser KeyboardEvent.
 */
export const resolvePlayerKeyAction = (e, target = e.target) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;

  const code = e.code || '';
  const key = (e.key || '').toLowerCase();
  const isRangeSlider =
    target instanceof Element &&
    target.tagName.toLowerCase() === 'input' &&
    (target.getAttribute('type') || '').toLowerCase() === 'range';

  if (code === 'Space' || key === ' ' || key === 'k') {
    return { type: 'toggle_play' };
  }
  if ((key === 'arrowleft' && !isRangeSlider) || key === 'j') {
    return { type: 'seek_relative', delta: -10 };
  }
  if ((key === 'arrowright' && !isRangeSlider) || key === 'l') {
    return { type: 'seek_relative', delta: 10 };
  }
  if (key === 'arrowup' && !isRangeSlider) {
    return { type: 'volume_delta', delta: 0.05 };
  }
  if (key === 'arrowdown' && !isRangeSlider) {
    return { type: 'volume_delta', delta: -0.05 };
  }
  if (key === 'm') {
    return { type: 'toggle_mute' };
  }
  if (key === 'f') {
    return { type: 'toggle_fullscreen' };
  }
  if (e.key === '<' || (e.shiftKey && key === ',')) {
    return { type: 'speed_step', delta: -1 };
  }
  if (e.key === '>' || (e.shiftKey && key === '.')) {
    return { type: 'speed_step', delta: 1 };
  }
  if (!e.shiftKey && /^[0-9]$/.test(key) && !isRangeSlider) {
    return { type: 'seek_percent', percent: Number(key) * 10 };
  }

  return null;
};

/**
 * Send playback/seek/volume postMessage commands across standard third-party iframe protocols
 * (Playerjs, Plyr, JWPlayer, Artplayer, Vidstack, and MediaEmbed custom handlers).
 */
export const dispatchEmbedPostMessage = (contentWindow, command, value = null) => {
  if (!contentWindow) return;

  const payloads = [];
  if (command === 'play') {
    payloads.push(
      { type: 'MEDIA_PLAY' },
      { type: 'PLAYER_EVENT', data: { event: 'play' } },
      { event: 'play' },
      { method: 'play' },
      { command: 'play' },
      { action: 'play' },
      '{"event":"play"}',
      '{"api":"play"}'
    );
  } else if (command === 'pause') {
    payloads.push(
      { type: 'MEDIA_PAUSE' },
      { type: 'PLAYER_EVENT', data: { event: 'pause' } },
      { event: 'pause' },
      { method: 'pause' },
      { command: 'pause' },
      { action: 'pause' },
      '{"event":"pause"}',
      '{"api":"pause"}'
    );
  } else if (command === 'seek' && value && typeof value.time === 'number') {
    const t = Math.max(0, Math.floor(value.time));
    const delta = Number(value.delta) || 0;
    payloads.push(
      { type: 'MEDIA_SEEK', time: t },
      { type: 'PLAYER_EVENT', data: { event: 'seek', time: t } },
      { event: 'seek', time: t },
      { method: 'seek', value: t },
      { command: 'seek', time: t },
      { action: 'seek', time: t, delta },
      JSON.stringify({ event: 'seek', time: t }),
      JSON.stringify({ api: 'seek', set: t })
    );
  } else if (command === 'mute') {
    const muted = Boolean(value);
    payloads.push(
      { type: 'MEDIA_MUTE', muted },
      { event: muted ? 'mute' : 'unmute' },
      { method: 'muted', value: muted },
      { command: muted ? 'mute' : 'unmute' },
      JSON.stringify({ api: muted ? 'mute' : 'unmute' })
    );
  } else if (command === 'volume' && typeof value === 'number') {
    const clamped = Math.max(0, Math.min(1, value));
    const pct = Math.round(clamped * 100);
    payloads.push(
      { type: 'MEDIA_VOLUME', volume: clamped },
      { method: 'volume', value: clamped },
      { command: 'volume', value: pct },
      JSON.stringify({ api: 'volume', set: pct })
    );
  }

  for (const msg of payloads) {
    try {
      contentWindow.postMessage(msg, '*');
    } catch {
      // Cross-origin frame postMessage failure ignored cleanly
    }
  }
};
