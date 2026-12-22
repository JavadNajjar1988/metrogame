/**
 * Dedicated Game-Net Tenant Login Controller
 * Loads public center branding for ?tenant=<slug> and authenticates owners against /api/tenant/login.
 */

const SAFE_LOGO_REGEX = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]{16,240000}$/;

function isSafeLogo(url) {
  return typeof url === 'string' && SAFE_LOGO_REGEX.test(url.trim());
}

async function initTenantLoginPage() {
  const params = new URLSearchParams(window.location.search);
  const slug = String(params.get('tenant') || '').trim().toLowerCase();

  const logoEl = document.getElementById('tenantLoginLogo');
  const badgeEl = document.getElementById('tenantPlanBadge');
  const titleEl = document.getElementById('tenantLoginTitle');
  const subtitleEl = document.getElementById('tenantLoginSubtitle');
  const noticeEl = document.getElementById('tenantLoginNotice');
  const formEl = document.getElementById('tenantLoginForm');
  const userEl = document.getElementById('loginUsername');
  const passEl = document.getElementById('loginPassword');
  const errorEl = document.getElementById('tenantLoginError');
  const submitBtn = document.getElementById('tenantLoginSubmitBtn');
  const demoLink = document.getElementById('tenantDemoLink');

  if (slug) {
    if (demoLink) demoLink.hidden = true;
    try {
      const res = await fetch(`/api/tenant/public-info?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.tenant) {
        if (noticeEl) {
          noticeEl.hidden = false;
          noticeEl.className = 'mg-login-notice is-danger';
          noticeEl.textContent = data.error || 'پنل اختصاصی با این نشانی یافت نشد.';
        }
        if (submitBtn) submitBtn.disabled = true;
      } else {
        const t = data.tenant;
        if (titleEl) titleEl.textContent = `ورود به پنل ${t.centerName}`;
        if (subtitleEl) {
          subtitleEl.textContent = t.city
            ? `پنل اختصاصی مدیریت سالن · ${t.city}`
            : 'پنل اختصاصی مدیریت میزها، کنسول‌ها و بوفه';
        }
        document.title = `ورود به پنل ${t.centerName}`;
        if (badgeEl) {
          badgeEl.hidden = false;
          badgeEl.textContent = t.planLabel;
        }
        if (logoEl && isSafeLogo(t.logoDataUrl)) {
          logoEl.src = t.logoDataUrl;
          logoEl.alt = `لوگوی ${t.centerName}`;
        }
        if (!t.isActive) {
          if (noticeEl) {
            noticeEl.hidden = false;
            noticeEl.className = 'mg-login-notice is-danger';
            noticeEl.textContent = 'اشتراک این پنل اختصاصی در حال حاضر غیرفعال یا معلق است.';
          }
          if (submitBtn) submitBtn.disabled = true;
        }
      }
    } catch {
      if (noticeEl) {
        noticeEl.hidden = false;
        noticeEl.className = 'mg-login-notice is-danger';
        noticeEl.textContent = 'امکان دریافت اطلاعات پنل اختصاصی وجود ندارد.';
      }
    }
  }

  formEl?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (errorEl) errorEl.textContent = '';

    const username = String(userEl?.value || '').trim();
    const password = String(passEl?.value || '').trim();
    if (!username || !password) {
      if (errorEl) errorEl.textContent = 'نام کاربری و رمز عبور را وارد کنید.';
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'در حال بررسی اطلاعات ورود...';
    }

    try {
      const res = await fetch('/api/tenant/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username, password, slug }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || 'ورود ناموفق بود. اطلاعات را بررسی کنید.');
      }
      try { sessionStorage.removeItem('floor8'); localStorage.setItem('metroAccountChange',String(Date.now())); } catch {}
      window.location.href = payload.tenant?.role==='accountant'?'/income.html':'/dashboard#overview';
    } catch (err) {
      if (errorEl) errorEl.textContent = err.message || 'خطا در ورود به پنل اختصاصی.';
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'ورود به پیشخوان مدیریت';
      }
    }
  });
}

document.addEventListener('DOMContentLoaded', initTenantLoginPage);
