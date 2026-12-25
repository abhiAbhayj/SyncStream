/**
 * Unit tests for playerShortcuts keyboard mapping, editable-target guards, and embed postMessage relay.
 */
import assert from 'node:assert/strict';
import {
  resolvePlayerKeyAction,
  dispatchEmbedPostMessage,
  isEditableKeyboardTarget
} from '../client/src/utils/playerShortcuts.js';

// Minimal Element stub for isEditableKeyboardTarget
globalThis.Element = class FakeElement {
  constructor(tag, attrs = {}) {
    this.tagName = tag;
    this.attrs = attrs;
  }
  getAttribute(k) { return this.attrs[k] ?? null; }
  closest() { return null; }
};

let passed = 0;
function check(desc, fn) {
  fn();
  console.log(`PASS: ${desc}`);
  passed++;
}

check('Space and K map to toggle_play', () => {
  assert.deepEqual(resolvePlayerKeyAction({ key: ' ', code: 'Space' }), { type: 'toggle_play' });
  assert.deepEqual(resolvePlayerKeyAction({ key: 'k', code: 'KeyK' }), { type: 'toggle_play' });
});

check('ArrowLeft/J map to -10s and ArrowRight/L map to +10s', () => {
  assert.deepEqual(resolvePlayerKeyAction({ key: 'ArrowLeft', code: 'ArrowLeft' }), { type: 'seek_relative', delta: -10 });
  assert.deepEqual(resolvePlayerKeyAction({ key: 'j', code: 'KeyJ' }), { type: 'seek_relative', delta: -10 });
  assert.deepEqual(resolvePlayerKeyAction({ key: 'ArrowRight', code: 'ArrowRight' }), { type: 'seek_relative', delta: 10 });
  assert.deepEqual(resolvePlayerKeyAction({ key: 'l', code: 'KeyL' }), { type: 'seek_relative', delta: 10 });
});

check('ArrowUp/ArrowDown, M, F, digits, and speed keys map cleanly', () => {
  assert.deepEqual(resolvePlayerKeyAction({ key: 'ArrowUp' }), { type: 'volume_delta', delta: 0.05 });
  assert.deepEqual(resolvePlayerKeyAction({ key: 'ArrowDown' }), { type: 'volume_delta', delta: -0.05 });
  assert.deepEqual(resolvePlayerKeyAction({ key: 'm' }), { type: 'toggle_mute' });
  assert.deepEqual(resolvePlayerKeyAction({ key: 'f' }), { type: 'toggle_fullscreen' });
  assert.deepEqual(resolvePlayerKeyAction({ key: '5' }), { type: 'seek_percent', percent: 50 });
  assert.deepEqual(resolvePlayerKeyAction({ key: '>', shiftKey: true }), { type: 'speed_step', delta: 1 });
  assert.deepEqual(resolvePlayerKeyAction({ key: '<', shiftKey: true }), { type: 'speed_step', delta: -1 });
});

check('Modifier combinations do not trigger single-key shortcuts', () => {
  assert.equal(resolvePlayerKeyAction({ key: 'f', ctrlKey: true }), null);
  assert.equal(resolvePlayerKeyAction({ key: 'ArrowRight', metaKey: true }), null);
});

check('Range sliders keep ArrowLeft/ArrowRight but allow Space toggle', () => {
  const slider = new globalThis.Element('INPUT', { type: 'range' });
  assert.equal(isEditableKeyboardTarget(slider), false);
  assert.equal(resolvePlayerKeyAction({ key: 'ArrowRight' }, slider), null);
  assert.deepEqual(resolvePlayerKeyAction({ key: ' ', code: 'Space' }, slider), { type: 'toggle_play' });
});

check('dispatchEmbedPostMessage broadcasts standard play/pause/seek protocols cleanly', () => {
  const posted = [];
  const fakeWin = { postMessage: (msg, origin) => posted.push({ msg, origin }) };
  dispatchEmbedPostMessage(fakeWin, 'seek', { time: 42, delta: 10 });
  assert.ok(posted.length >= 6);
  assert.ok(posted.some(p => p.msg?.type === 'MEDIA_SEEK' && p.msg.time === 42));
  assert.ok(posted.some(p => p.msg?.action === 'seek' && p.msg.delta === 10));
});

console.log(`\n${passed} passed, 0 failed.`);
