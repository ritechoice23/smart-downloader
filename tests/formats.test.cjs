const assert = require('node:assert/strict');
const { test } = require('node:test');
const { availableResolutions, formatSelector } = require('../helper/formats.cjs');

test('lists distinct landscape and portrait qualities with downloadable audio', () => {
  const qualities = availableResolutions([
    { width: 3840, height: 2160, vcodec: 'av1', acodec: 'none' },
    { width: 1080, height: 1920, vcodec: 'vp9', acodec: 'none' },
    { width: 1920, height: 1080, vcodec: 'h264', acodec: 'none' },
    { width: 640, height: 360, vcodec: 'h264', acodec: 'aac' },
    { width: 7680, height: 4320, vcodec: 'av1', acodec: 'none', has_drm: true },
    { vcodec: 'none', acodec: 'opus' },
  ]);
  assert.deepEqual(qualities, [2160, 1080, 360]);
  assert.deepEqual(availableResolutions([{ width: 1920, height: 1080, vcodec: 'h264', acodec: 'none' }]), []);
});

test('selects the exact requested dimension in both orientations and validates input', () => {
  assert.equal(formatSelector('best'), 'bv*+ba/b');
  assert.equal(formatSelector(720), '(bv*[height=720][width>=720]/bv*[width=720][height>=720])+ba/b[height=720][width>=720]/b[width=720][height>=720]');
  assert.throws(() => formatSelector('720'), /Invalid video quality/);
});
