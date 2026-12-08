import { createHash } from 'node:crypto';
import { brotliCompress, gzip, constants as zlibConstants } from 'node:zlib';
import { promisify } from 'node:util';

const brotliCompressAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json']);
const MIN_COMPRESS_BYTES = 1024;

export function isCompressibleExt(ext) {
  return COMPRESSIBLE_EXTS.has(String(ext || '').toLowerCase());
}

export function selectContentEncoding(acceptEncodingHeader = '') {
  const header = String(acceptEncodingHeader || '').toLowerCase();
  if (!header) return 'identity';
  if (/\bbr\b/.test(header)) return 'br';
  if (/\bgzip\b/.test(header)) return 'gzip';
  return 'identity';
}

export function isImmutableVendorFile(file) {
  const normalized = String(file || '');
  return (
    normalized.startsWith('node_modules/three/') ||
    normalized.startsWith('vendors/') ||
    normalized.startsWith('fontello/') ||
    normalized.startsWith('assets/fonts/') ||
    normalized.startsWith('assets/bootstrap/')
  );
}

export function resolveAssetCacheControl(file, ext, search = '') {
  if (isImmutableVendorFile(file)) {
    return 'public, max-age=31536000, immutable';
  }
  const hasVersionParam = /[?&]v=[^&]+/.test(String(search || ''));
  const isCodeAsset = ext === '.js' || ext === '.mjs' || ext === '.css';
  if (isCodeAsset) {
    return hasVersionParam ? 'public, max-age=86400' : 'no-cache';
  }
  if (ext === '.html') {
    return 'no-cache';
  }
  return 'public, max-age=86400';
}

export function computeWeakEtag(buffer) {
  const digest = createHash('sha1').update(buffer).digest('base64url').slice(0, 16);
  return `W/"${buffer.byteLength.toString(16)}-${digest}"`;
}

export function etagMatches(ifNoneMatchHeader, etag) {
  if (!ifNoneMatchHeader || !etag) return false;
  const raw = String(ifNoneMatchHeader).trim();
  if (raw === '*') return true;
  const stripWeak = (v) => v.trim().replace(/^W\//i, '');
  const target = stripWeak(etag);
  return raw.split(',').some((candidate) => stripWeak(candidate) === target);
}

export async function compressPayload(buffer, encoding, { isVendor = false } = {}) {
  if (!buffer || buffer.byteLength < MIN_COMPRESS_BYTES || encoding === 'identity') {
    return { body: buffer, encoding: 'identity' };
  }
  if (encoding === 'br') {
    const quality = isVendor ? 6 : 4;
    const body = await brotliCompressAsync(buffer, {
      params: {
        [zlibConstants.BROTLI_PARAM_QUALITY]: quality,
        [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT,
      },
    });
    return { body, encoding: 'br' };
  }
  if (encoding === 'gzip') {
    const level = isVendor ? 7 : 5;
    const body = await gzipAsync(buffer, { level });
    return { body, encoding: 'gzip' };
  }
  return { body: buffer, encoding: 'identity' };
}
