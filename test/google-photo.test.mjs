import test from 'node:test';
import assert from 'node:assert/strict';
import { googlePhotoSource, isGoogleMapsPage } from '../public/google-photo.js';

test('copied Google photo thumbnails and image-result links use a display-sized rendition', () => {
  const thumbnail = 'https://lh3.googleusercontent.com/geougc/AF1Qip-test=w408-h306-k-no-rw';
  const expected = 'https://lh3.googleusercontent.com/geougc/AF1Qip-test=w1200-h900-no';
  assert.equal(googlePhotoSource(thumbnail), expected);
  assert.equal(googlePhotoSource('https://www.google.com/imgres?imgurl=' + encodeURIComponent(thumbnail)), expected);
  assert.equal(googlePhotoSource(expected), expected);
  assert.equal(googlePhotoSource('https://lh5.ggpht.com/p/Test'), 'https://lh5.ggpht.com/p/Test=w1200-h900-no');
});

test('Maps pages, unfamiliar domains and credentials are excluded', () => {
  const map = 'https://www.google.com/maps/place/Test';
  assert.equal(isGoogleMapsPage(map), true);
  assert.equal(googlePhotoSource(map), '');
  assert.equal(googlePhotoSource('https://lh3.googleusercontent.com.example.org/p/Test'), '');
  assert.equal(googlePhotoSource('https://name@lh3.googleusercontent.com/p/Test'), '');
});
