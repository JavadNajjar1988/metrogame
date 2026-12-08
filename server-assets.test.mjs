import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isCompressibleExt,
  selectContentEncoding,
  isImmutableVendorFile,
  resolveAssetCacheControl,
  computeWeakEtag,
  etagMatches,
  compressPayload,
} from './server-assets.mjs';

test('selectContentEncoding prioritizes brotli, then gzip, then identity', () => {
  assert.equal(selectContentEncoding('gzip, deflate, br, zstd'), 'br');
  assert.equal(selectContentEncoding('gzip, deflate'), 'gzip');
  assert.equal(selectContentEncoding(''), 'identity');
  assert.equal(selectContentEncoding(undefined), 'identity');
});

test('isImmutableVendorFile and resolveAssetCacheControl classify Three.js and app assets accurately', () => {
  assert.equal(isImmutableVendorFile('node_modules/three/build/three.core.js'), true);
  assert.equal(isImmutableVendorFile('node_modules/three/build/three.module.js'), true);
  assert.equal(isImmutableVendorFile('JS/gamenet-3d.js'), false);

  assert.equal(
    resolveAssetCacheControl('node_modules/three/build/three.core.js', '.js', ''),
    'public, max-age=31536000, immutable'
  );
  assert.equal(
    resolveAssetCacheControl('JS/gamenet-3d.js', '.js', '?v=20261208-1'),
    'public, max-age=86400'
  );
  assert.equal(
    resolveAssetCacheControl('JS/gamenet-3d.js', '.js', ''),
    'no-cache'
  );
  assert.equal(resolveAssetCacheControl('index.html', '.html', ''), 'no-cache');
});

test('computeWeakEtag and etagMatches validate weak and strong If-None-Match values', () => {
  const buf = Buffer.from('console.log("hello metrogame");');
  const tag = computeWeakEtag(buf);
  assert.match(tag, /^W\/"[0-9a-f]+-[A-Za-z0-9_-]+"$/);
  assert.equal(etagMatches(tag, tag), true);
  assert.equal(etagMatches(tag.replace(/^W\//, ''), tag), true);
  assert.equal(etagMatches(`"other", ${tag}`, tag), true);
  assert.equal(etagMatches('"mismatch"', tag), false);
});

test('compressPayload significantly shrinks large JS buffers with br and gzip while skipping tiny payloads', async () => {
  assert.equal(isCompressibleExt('.js'), true);
  assert.equal(isCompressibleExt('.mjs'), true);
  assert.equal(isCompressibleExt('.woff2'), false);

  const tiny = Buffer.from('const x = 1;');
  const tinyRes = await compressPayload(tiny, 'br');
  assert.equal(tinyRes.encoding, 'identity');
  assert.equal(tinyRes.body.byteLength, tiny.byteLength);

  const large = Buffer.from('export const station = { name: "PS5", active: true };\n'.repeat(200));
  const brRes = await compressPayload(large, 'br', { isVendor: true });
  const gzRes = await compressPayload(large, 'gzip', { isVendor: true });

  assert.equal(brRes.encoding, 'br');
  assert.equal(gzRes.encoding, 'gzip');
  assert.ok(brRes.body.byteLength < large.byteLength * 0.2);
  assert.ok(gzRes.body.byteLength < large.byteLength * 0.2);
});
