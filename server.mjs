import { allowed } from './access.mjs';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { floorSnapshot, isAction, isDataFile, readData, readSnapshot, runAction, runWithDataDir } from './backend.mjs';
import {
  handleControlCenterApi,
  handleTenantApi,
  getActiveTenantContext,
  getPublicTenantBySlug,
  verifySameOriginRequest,
} from './control-center-backend.mjs';
import {
  isActionAllowedForPlan,
  getFeatureForAction,
  getRequiredPlanLabelForFeature,
  isValidTenantSlug,
} from './JS/tenant-provisioning.mjs';
import {
  isCompressibleExt,
  selectContentEncoding,
  isImmutableVendorFile,
  resolveAssetCacheControl,
  computeWeakEtag,
  etagMatches,
  compressPayload,
} from './server-assets.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.mp3': 'audio/mpeg',
};

const assetCache = new Map();
function limitCache(){
  let bytes=0;
  for (const [name,entry] of [...assetCache].reverse()) {
    bytes+=entry.raw.length;
    for(const encoded of entry.encoded.values()) bytes+=encoded.body.length;
    if(bytes>24*1024*1024) assetCache.delete(name);
  }
}
setInterval(limitCache,15000).unref();

async function sendCompressedJson(request, response, status, body) {
  const raw = Buffer.from(JSON.stringify(body), 'utf8');
  const preferred = selectContentEncoding(request?.headers?.['accept-encoding']);
  const { body: payload, encoding } = await compressPayload(raw, preferred);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(payload.byteLength),
    'Cache-Control': 'no-store',
    Vary: 'Accept-Encoding',
  };
  if (encoding !== 'identity') {
    headers['Content-Encoding'] = encoding;
  }
  response.writeHead(status, headers).end(payload);
}

function json(response, status, body) {
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(payload.byteLength),
    'Cache-Control': 'no-store',
  }).end(payload);
}

async function readForm(request, maxBytes = 65536) {
  const contentType = request.headers['content-type'] ?? '';
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)(?:;|$)/i.test(contentType)) {
    throw Object.assign(new Error('قالب فرم پشتیبانی نمی‌شود.'), { status: 415 });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) {
      request.resume();
      throw Object.assign(new Error('حجم درخواست بیش از حد مجاز است.'), { status: 413 });
    }
    chunks.push(chunk);
  }
  try {
    return await new Response(Buffer.concat(chunks), {
      headers: { 'Content-Type': contentType },
    }).formData();
  } catch {
    throw Object.assign(new Error('فرم قابل خواندن نیست.'), { status: 400 });
  }
}

const server = createServer(async (request, response) => {
  let file;
  let pathname = '';
  let search = '';
  try {
    const parsedUrl = new URL(request.url, 'http://localhost');
    search = parsedUrl.search || '';
    pathname = decodeURIComponent(parsedUrl.pathname).replace(/^\/+/, '/');
    const canonical = new Map([
      ['/landing', '/'], ['/landing/', '/'], ['/landing.html', '/'],
      ['/login.html', '/login'], ['/login/', '/login'],
      ['/control-center.html', '/control-center'], ['/control-center/', '/control-center'],
      ['/admin', '/control-center'], ['/admin/', '/control-center'],
      ['/index.html', '/dashboard'], ['/dashboard/', '/dashboard'],
    ]);
    if (canonical.has(pathname) && ['GET', 'HEAD'].includes(request.method)) {
      return response.writeHead(308, { Location: canonical.get(pathname) + search }).end();
    }
    if (pathname === '/') {
      file = 'landing.html';
    } else if (pathname === '/dashboard') {
      file = 'index.html';
    } else if (pathname === '/login') {
      file = 'login.html';
    } else if (pathname === '/control-center') {
      file = 'control-center.html';
    } else {
      file = pathname.slice(1);
    }
  } catch {
    return json(response, 400, { error: 'نشانی معتبر نیست.' });
  }

  try {
    if (pathname.startsWith('/api/control-center/')) {
      return await handleControlCenterApi(request, response, pathname);
    }

    if (pathname.startsWith('/api/tenant/')) {
      return await handleTenantApi(request, response, pathname);
    }

    // Dedicated tenant panel entry URL: /p/<slug>
    const tenantEntryMatch = pathname.match(/^\/p\/([a-zA-Z0-9-]+)\/?$/);
    if (tenantEntryMatch && ['GET', 'HEAD'].includes(request.method)) {
      const slug = tenantEntryMatch[1].toLowerCase();
      if (!isValidTenantSlug(slug)) {
        return response.writeHead(404).end();
      }
      const pub = await getPublicTenantBySlug(slug);
      if (!pub) {
        return response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('پنل اختصاصی مورد نظر یافت نشد.');
      }
      const activeCtx = await getActiveTenantContext(request);
      if (activeCtx && !activeCtx.suspended && activeCtx.slug === slug) {
        return response.writeHead(302, { Location: activeCtx.role === 'accountant' ? '/income.html' : '/dashboard', 'Cache-Control': 'no-store' }).end();
      }
      return response.writeHead(302, { Location: `/login?tenant=${encodeURIComponent(slug)}` }).end();
    }

    if (file === 'control-center-data.json' || file.startsWith('tenants/') || pathname.startsWith('/tenants/')) {
      return response.writeHead(404).end();
    }

    const workspacePage = /^[\w-]+\.html$/.test(file) &&
      !['landing.html', 'control-center.html', 'login.html'].includes(file);
    const workspaceRequest = file==='floor.json' || workspacePage || isAction(file) || isDataFile(file) || file === 'bundle.json';
    const tenantCtx = workspaceRequest ? await getActiveTenantContext(request) : null;
    if (workspaceRequest && !tenantCtx) {
      if (workspacePage) return response.writeHead(303, { Location: '/login', 'Cache-Control': 'no-store' }).end();
      return json(response, 401, { error: 'برای دسترسی به مجموعه وارد شوید.' });
    }
    if (tenantCtx?.suspended) {
      return json(response, 403, { error: 'اشتراک این مجموعه غیرفعال است.' });
    }

    const readable = name => allowed(tenantCtx.role,name) &&
      (!name.startsWith('tournament') || tenantCtx.entitlements.includes('tournaments')) &&
      (name!=='acounts.html' || tenantCtx.entitlements.includes('loyalty'));
    if (workspaceRequest && !readable(file)) {
      return json(response, 403, {error:'این بخش برای نقش شما مجاز نیست.'});
    }
    if(file==='floor.json' && request.method==='GET'){
      return json(response,200,await runWithDataDir(tenantCtx.dataDir,()=>readSnapshot(()=>floorSnapshot(tenantCtx.syncKey))));
    }
    if (isAction(file)) {
      if (request.method === 'POST') {
        const isHtmlNav = (request.headers.accept || '').includes('text/html');
        if (tenantCtx) {
          if (!verifySameOriginRequest(request)) {
            return json(response, 403, { error: 'درخواست از مبدا غیرمجاز مسدود شد.' });
          }
          if (!isActionAllowedForPlan(tenantCtx.planId, file)) {
            const feature = getFeatureForAction(file);
            const needed = getRequiredPlanLabelForFeature(feature);
            return json(response, 403, {
              error: `این قابلیت در ${tenantCtx.planLabel} فعال نیست. برای استفاده به ${needed} ارتقا دهید.`,
            });
          }
        }
        try {
          const form = await readForm(request, file === 'save_layout.php' ? 768 * 1024 : undefined);
          const result = await runWithDataDir(tenantCtx.dataDir, () => runAction(file, form, {syncKey:tenantCtx.syncKey,username:tenantCtx.username,role:tenantCtx.role,holders:tenantCtx.holders}));
          if (result.location) return response.writeHead(303, { Location: result.location }).end();
          if (isHtmlNav) {
            return response.writeHead(303, { Location: '/dashboard#tables-section' }).end();
          }
          return json(response, 200, result);
        } catch (err) {
          if (isHtmlNav) {
            return response.writeHead(303, { Location: '/dashboard#tables-section' }).end();
          }
          throw err;
        }
      }
      if (file === 'console_costs.php' && request.method === 'GET') return json(response, 200, {});
      response.setHeader('Allow', 'POST');
      return json(response, 405, { error: 'روش درخواست مجاز نیست.' });
    }

    if (!['GET', 'HEAD'].includes(request.method)) {
      response.setHeader('Allow', 'GET, HEAD');
      return json(response, 405, { error: 'روش درخواست مجاز نیست.' });
    }

    if (file === 'bundle.json') {
      const bundlePayload = await runWithDataDir(tenantCtx.dataDir, () => readSnapshot(async () => {
        const [
          data,
          reservations,
          products,
          clickTime,
          finishTime,
          buffet_temporary,
          game_temporary,
          cashPay,
          creditpay,
          customerPay,
          debtpay,
          customer_data,
          gamenet_layout,
          loyalty_config,
          tournaments,
          tournament_teams,
          tournament_challenges,
          tournament_direct_challenges,
        ] = await Promise.all([
          readData('data.json'),
          readData('reservations.json'),
          readData('products.json'),
          readData('clickTime.json'),
          readData('finishTime.json'),
          readData('buffet_temporary.json'),
          readData('game_temporary.json'),
          readData('cashPay.json'),
          readData('creditpay.json'),
          readData('customerPay.json'),
          readData('debtpay.json'),
          readData('customer_data.json'),
          readData('gamenet_layout.json'),
          readData('loyalty_config.json'),
          readData('tournaments.json'),
          readData('tournament_teams.json'),
          readData('tournament_challenges.json'),
          readData('tournament_direct_challenges.json'),
        ]);
        return {
          'data.json': data,
          'reservations.json': reservations,
          'products.json': products,
          'clickTime.json': clickTime,
          'finishTime.json': finishTime,
          'buffet_temporary.json': buffet_temporary,
          'game_temporary.json': game_temporary,
          'cashPay.json': cashPay,
          'creditpay.json': creditpay,
          'customerPay.json': customerPay,
          'debtpay.json': debtpay,
          'customer_data.json': customer_data,
          'gamenet_layout.json': gamenet_layout,
          'loyalty_config.json': loyalty_config,
          'tournaments.json': tournaments,
          'tournament_teams.json': tournament_teams,
          'tournament_challenges.json': tournament_challenges,
          'tournament_direct_challenges.json': tournament_direct_challenges,
        };
      }));
      for (const key of Object.keys(bundlePayload)) {
        if (!readable(key)) delete bundlePayload[key];
      }
      return await sendCompressedJson(request, response, 200, bundlePayload);
    }

    if (isDataFile(file)) {
      const fileData = await runWithDataDir(tenantCtx.dataDir, () => readSnapshot(() => readData(file)));
      return await sendCompressedJson(request, response, 200, fileData);
    }

    const ext = extname(file);
    const type = types[ext];
    const isPage = /^[\w-]+\.html$/.test(file);
    const isAsset = file==='floor-worker.js' ||
      /^(?:assets|build|fontello|JS|src|vendors)\/[\w./@ -]+$/.test(file) ||
      /^node_modules\/three\/(?:build|examples\/jsm)\/[\w./-]+$/.test(file);
    if (!type || (!isPage && !isAsset) || file.split('/').some(part => part.startsWith('.'))) {
      return response.writeHead(404).end();
    }

    const fileUrl = new URL(file, import.meta.url);
    const isVendor = isImmutableVendorFile(file);
    const compressible = isCompressibleExt(ext);
    let entry = assetCache.get(file);

    if (!entry) {
      const [fileStat, raw] = await Promise.all([stat(fileUrl), readFile(fileUrl)]);
      entry = {
        mtimeMs: fileStat.mtimeMs,
        raw,
        etag: computeWeakEtag(raw),
        encoded: new Map(),
      };
      assetCache.set(file, entry);
    } else if (!isVendor) {
      const fileStat = await stat(fileUrl);
      if (fileStat.mtimeMs !== entry.mtimeMs) {
        const raw = await readFile(fileUrl);
        entry = {
          mtimeMs: fileStat.mtimeMs,
          raw,
          etag: computeWeakEtag(raw),
          encoded: new Map(),
        };
        assetCache.set(file, entry);
      }
    }

    const cacheControl = workspacePage ? "private, no-store" : resolveAssetCacheControl(file, ext, search);
    if (etagMatches(request.headers['if-none-match'], entry.etag)) {
      response.writeHead(304, {
        ETag: entry.etag,
        'Cache-Control': cacheControl,
        Vary: 'Accept-Encoding',
      }).end();
      return;
    }

    const preferredEncoding = compressible ? selectContentEncoding(request.headers['accept-encoding']) : 'identity';
    let payload = entry.raw;
    let usedEncoding = 'identity';

    if (compressible && preferredEncoding !== 'identity') {
      let cachedBuf = entry.encoded.get(preferredEncoding);
      if (!cachedBuf) {
        const compressed = await compressPayload(entry.raw, preferredEncoding, { isVendor });
        cachedBuf = compressed.encoding !== 'identity' ? compressed.body : entry.raw;
        entry.encoded.set(preferredEncoding, {
          body: cachedBuf,
          encoding: compressed.encoding,
        });
      }
      const encodedItem = entry.encoded.get(preferredEncoding);
      payload = encodedItem.body;
      usedEncoding = encodedItem.encoding;
    }

    const headers = {
      'Content-Type': type,
      'Content-Length': String(payload.byteLength),
      'Cache-Control': cacheControl,
      ETag: entry.etag,
      Vary: 'Accept-Encoding',
    };
    if (usedEncoding !== 'identity') {
      headers['Content-Encoding'] = usedEncoding;
    }

    response.writeHead(200, headers);
    if (request.method === 'HEAD') {
      response.end();
    } else {
      response.end(payload);
    }
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') return response.writeHead(404).end();
    if (error.status) return json(response, error.status, { error: error.message });
    console.error(error);
    return json(response, 500, { error: 'خطا در پردازش درخواست.' });
  }
});

const PREWARM_ASSETS = [
  'node_modules/three/build/three.core.js',
  'node_modules/three/build/three.module.js',
  'node_modules/three/examples/jsm/controls/OrbitControls.js',
  'node_modules/three/examples/jsm/environments/RoomEnvironment.js',
  'JS/gamenet-3d.js',
  'JS/gamenet-3d-models.js',
  'JS/gamenet-3d-engine.mjs',
  'assets/css/gaming-dashboard.css',
];

async function prewarmCompressedAssets() {
  for (const file of PREWARM_ASSETS) {
    try {
      const fileUrl = new URL(file, import.meta.url);
      const isVendor = isImmutableVendorFile(file);
      const [fileStat, raw] = await Promise.all([stat(fileUrl), readFile(fileUrl)]);
      const [brRes, gzRes] = await Promise.all([
        compressPayload(raw, 'br', { isVendor }),
        compressPayload(raw, 'gzip', { isVendor }),
      ]);
      const encoded = new Map();
      encoded.set('br', { body: brRes.body, encoding: brRes.encoding });
      encoded.set('gzip', { body: gzRes.body, encoding: gzRes.encoding });
      assetCache.set(file, {
        mtimeMs: fileStat.mtimeMs,
        raw,
        etag: computeWeakEtag(raw),
        encoded,
      });
    } catch {
      // Ignore optional missing files during warm-up
    }
  }
}

const port = Number(process.env.PORT ?? 3000);
server.listen(port, process.env.HOST ?? '0.0.0.0', () => {
  console.log('Metrogame listening on port ' + server.address().port);
  setTimeout(() => {
    prewarmCompressedAssets().catch(() => {});
  }, 50);
});
