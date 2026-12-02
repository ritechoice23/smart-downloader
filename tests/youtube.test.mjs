import assert from 'node:assert/strict';
import { test } from 'node:test';
import { videoIdFromUrl } from '../extension/youtube.js';

test('accepts watch and Shorts URLs and extracts just the video ID', () => {
  assert.equal(videoIdFromUrl('https://www.youtube.com/watch?v=YE7VzlLtp-4&list=ignored'), 'YE7VzlLtp-4');
  assert.equal(videoIdFromUrl('https://www.youtube.com/shorts/_abcd-efghi'), '_abcd-efghi');
});

test('rejects unrelated pages, malformed IDs and lookalike origins', () => {
  for (const url of [undefined, 'bogus', 'https://www.youtube.com/',
    'https://www.youtube.com/watch?v=--bad', 'https://www.youtube.com/shorts/YE7VzlLtp-4/another',
    'https://www.youtube.com.evil.example/watch?v=YE7VzlLtp-4', 'http://www.youtube.com/watch?v=YE7VzlLtp-4']) {
    assert.equal(videoIdFromUrl(url), null, url);
  }
});
