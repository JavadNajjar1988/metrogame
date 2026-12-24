import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { isAction, isDataFile, readData, runAction, runWithDataDir } from './backend.mjs';
import {
  handleControlCenterApi,
  handleTenantApi,
  handleCustomerApi,
  handleUnifiedLoginApi,
  getActiveTenantContext,
  getStaffSessionFromRequest,
  getCustomerSessionFromRequest,
  getPublicTenantBySlug,
  verifySameOriginRequest,
} from './control-center-backend.mjs';
import { evaluateControlCenterAccess } from './JS/auth-commerce.mjs';
import {
  isActionAllowedForPlan,
  isDataFileAllowedForPlan,
  getFeatureForAction,
  getFeatureForDataFile,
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

async function readForm(request) {
  const contentType = request.headers['content-type'] ?? '';
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)(?:;|$)/i.test(contentType)) {
    throw Object.assign(new Error('قالب فرم پشتیبانی نمی‌شود.'), { status: 415 });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 64 * 1024) {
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
    if (pathname === '/') {
      file = 'index.html';
    } else if (pathname === '/landing' || pathname === '/landing/') {
      file = 'landing.html';
    } else if (pathname === '/control-center' || pathname === '/control-center/') {
      file = 'control-center.html';
    } else if (pathname === '/checkout' || pathname === '/checkout/') {
      file = 'checkout.html';
    } else if (pathname === '/profile' || pathname === '/profile/' || pathname === '/account' || pathname === '/account/') {
      file = 'profile.html';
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

    if (pathname === '/api/auth/login') {
      return await handleUnifiedLoginApi(request, response);
    }

    if (pathname.startsWith('/api/customer/')) {
      return await handleCustomerApi(request, response, pathname);
    }

    // Strict server-side RBAC guard for the existing Sales Management Dashboard
    if (file === 'control-center.html' && ['GET', 'HEAD'].includes(request.method)) {
      const staffSess = getStaffSessionFromRequest(request);
      const customerSess = getCustomerSessionFromRequest(request);
      const tenantCtx = await getActiveTenantContext(request);
      const decision = evaluateControlCenterAccess({
        isApi: false,
        hasStaffSession: Boolean(staffSess),
        hasCustomerSession: Boolean(customerSess),
        hasTenantSession: Boolean(tenantCtx && !tenantCtx.suspended),
      });
      if (!decision.allow) {
        if (decision.action === 'redirect_support_login') {
          return response.writeHead(302, { Location: '/login.html?tab=support' }).end();
        }
        const deniedHtml = Buffer.from(
          `<!doctype html>
<html lang="fa" dir="rtl" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>عدم دسترسی | مترو گیم</title>
  <link rel="stylesheet" href="assets/css/landing.css">
</head>
<body style="min-height:100vh;display:grid;place-items:center;padding:24px;background:#07090f;color:#eef2ff;font-family:'Vazirmatn',Tahoma,sans-serif;">
  <main style="max-width:480px;width:100%;padding:32px;border-radius:20px;border:1px solid rgba(255,255,255,0.12);background:rgba(15,20,34,0.88);text-align:center;">
    <div style="font-size:13px;font-weight:700;color:#f87171;margin-bottom:8px;">خطای ۴۰۳ · دسترسی غیرمجاز</div>
    <h1 style="font-size:22px;margin:0 0 12px;">شما اجازه دسترسی به داشبورد فروش و پشتیبانی را ندارید</h1>
    <p style="font-size:14px;line-height:1.8;color:#a5b4fc;margin:0 0 24px;">این بخش به‌صورت اختصاصی برای تیم فروش و پشتیبانی مترو گیم در نظر گرفته شده است. حساب کاربری مشتریان فقط به پروفایل، سفارش‌ها و پنل اختصاصی گیم‌نت خود دسترسی دارد.</p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
      <a href="/profile.html" class="gd-btn gd-btn-primary">رفتن به حساب کاربری</a>
      <a href="/landing" class="gd-btn gd-btn-secondary">بازگشت به صفحه اصلی</a>
    </div>
  </main>
</body>
</html>`,
          'utf8'
        );
        return response
          .writeHead(403, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': String(deniedHtml.byteLength),
            'Cache-Control': 'no-store',
          })
          .end(deniedHtml);
      }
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
        return response.writeHead(302, { Location: '/' }).end();
      }
      return response.writeHead(302, { Location: `/login.html?tenant=${encodeURIComponent(slug)}` }).end();
    }

    if (file === 'control-center-data.json' || file.startsWith('tenants/') || pathname.startsWith('/tenants/')) {
      return response.writeHead(404).end();
    }

    if (isAction(file)) {
      if (request.method === 'POST') {
        const isHtmlNav = (request.headers.accept || '').includes('text/html');
        const tenantCtx = await getActiveTenantContext(request);
        if (tenantCtx?.suspended) {
          return json(response, 403, { error: 'اشتراک این پنل اختصاصی غیرفعال یا معلق شده است.' });
        }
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
          const form = await readForm(request);
          if (tenantCtx && !isActionAllowedForPlan(tenantCtx.planId, file, form)) {
            const feature = getFeatureForAction(file, form);
            const needed = getRequiredPlanLabelForFeature(feature);
            return json(response, 403, {
              error: `این قابلیت در ${tenantCtx.planLabel} فعال نیست. برای استفاده به ${needed} ارتقا دهید.`,
            });
          }
          const result = await runWithDataDir(tenantCtx?.dataDir || null, () => runAction(file, form));
          if (result.location) return response.writeHead(303, { Location: result.location }).end();
          if (isHtmlNav) {
            return response.writeHead(303, { Location: 'index.html#tables' }).end();
          }
          return json(response, 200, result);
        } catch (err) {
          if (isHtmlNav) {
            return response.writeHead(303, { Location: 'index.html#tables' }).end();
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
      const tenantCtx = await getActiveTenantContext(request);
      if (tenantCtx?.suspended) {
        return json(response, 403, { error: 'اشتراک این پنل اختصاصی غیرفعال یا معلق شده است.' });
      }
      const bundlePayload = await runWithDataDir(tenantCtx?.dataDir || null, async () => {
        const [
          data,
          reservations,
          products,
          clickTime,
          finishTime,
          buffet_temporary,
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
        const canLoyalty = !tenantCtx || isDataFileAllowedForPlan(tenantCtx.planId, 'customer_data.json');
        const canStudio3d = !tenantCtx || isDataFileAllowedForPlan(tenantCtx.planId, 'gamenet_layout.json');
        const canTournaments = !tenantCtx || isDataFileAllowedForPlan(tenantCtx.planId, 'tournaments.json');
        const canInterCenter =
          !tenantCtx || isDataFileAllowedForPlan(tenantCtx.planId, 'tournament_challenges.json');
        return {
          'data.json': data,
          'reservations.json': reservations,
          'products.json': products,
          'clickTime.json': clickTime,
          'finishTime.json': finishTime,
          'buffet_temporary.json': buffet_temporary,
          'cashPay.json': cashPay,
          'creditpay.json': creditpay,
          'customerPay.json': canLoyalty ? customerPay : [],
          'debtpay.json': debtpay,
          'customer_data.json': canLoyalty ? customer_data : [],
          'gamenet_layout.json': canStudio3d ? gamenet_layout : {},
          'loyalty_config.json': canLoyalty ? loyalty_config : {},
          'tournaments.json': canTournaments ? tournaments : [],
          'tournament_teams.json': canTournaments ? tournament_teams : [],
          'tournament_challenges.json': canInterCenter ? tournament_challenges : [],
          'tournament_direct_challenges.json': canInterCenter ? tournament_direct_challenges : [],
        };
      });
      return await sendCompressedJson(request, response, 200, bundlePayload);
    }

    if (isDataFile(file)) {
      const tenantCtx = await getActiveTenantContext(request);
      if (tenantCtx?.suspended) {
        return json(response, 403, { error: 'اشتراک این پنل اختصاصی غیرفعال یا معلق شده است.' });
      }
      if (tenantCtx && !isDataFileAllowedForPlan(tenantCtx.planId, file)) {
        const feature = getFeatureForDataFile(file);
        const needed = getRequiredPlanLabelForFeature(feature);
        return json(response, 403, {
          error: `این قابلیت در ${tenantCtx.planLabel} فعال نیست. برای استفاده به ${needed} ارتقا دهید.`,
        });
      }
      const fileData = await runWithDataDir(tenantCtx?.dataDir || null, () => readData(file));
      return await sendCompressedJson(request, response, 200, fileData);
    }

    const ext = extname(file);
    const type = types[ext];
    const isPage = /^[\w-]+\.html$/.test(file);
    const isAsset =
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

    const cacheControl = resolveAssetCacheControl(file, ext, search);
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
