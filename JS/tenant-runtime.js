/**
 * Dedicated Game-Net Tenant Workspace Runtime
 * Applies custom center branding (name, verified logo, city, plan badge),
 * workspace logout control, and plan-based feature gating across all panel pages.
 */

import { canPlanAccessFeature, getRequiredPlanLabelForFeature } from './tenant-provisioning.mjs';

const SAFE_LOGO_REGEX = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]{16,240000}$/;

function isSafeLogo(url) {
  return typeof url === 'string' && SAFE_LOGO_REGEX.test(url.trim());
}

function getCurrentPageFilename() {
  const path = String(window.location.pathname || '/').split('/').pop() || 'index.html';
  return path.toLowerCase();
}

function showPlanUpgradeModal(featureLabel, requiredPlanLabel, currentPlanLabel) {
  let backdrop = document.getElementById('mgPlanUpgradeBackdrop');
  if (backdrop) backdrop.remove();

  backdrop = document.createElement('div');
  backdrop.id = 'mgPlanUpgradeBackdrop';
  backdrop.className = 'mg-plan-upgrade-overlay';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const card = document.createElement('div');
  card.className = 'mg-plan-upgrade-card';

  const kicker = document.createElement('span');
  kicker.className = 'mg-plan-upgrade-kicker';
  kicker.textContent = currentPlanLabel || 'محدودیت پلن فعلی';

  const title = document.createElement('h3');
  title.className = 'mg-plan-upgrade-title';
  title.textContent = `بخش «${featureLabel}» در پلن فعلی شما قفل است`;

  const body = document.createElement('p');
  body.className = 'mg-plan-upgrade-body';
  body.textContent = `برای دسترسی به ${featureLabel}، اشتراک مجموعه خود را به ${requiredPlanLabel} ارتقا دهید. برای ارتقای آنی می‌توانید با پشتیبانی مترو گیم تماس بگیرید.`;

  const actions = document.createElement('div');
  actions.className = 'mg-plan-upgrade-actions';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'mg-btn mg-btn-primary';
  backBtn.textContent = 'بازگشت به پیشخوان';
  backBtn.addEventListener('click', () => {
    backdrop.remove();
    const page = getCurrentPageFilename();
    if (page !== '' && page !== 'index.html') {
      window.location.href = '/#overview';
    } else if (window.location.hash === '#my-gamenet') {
      window.location.hash = '#overview';
    }
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mg-btn mg-btn-secondary';
  closeBtn.textContent = 'بستن';
  closeBtn.addEventListener('click', () => {
    backdrop.remove();
    const page = getCurrentPageFilename();
    if (page === 'tournaments.html' || page === 'acounts.html') {
      window.location.href = '/#overview';
    }
  });

  actions.append(backBtn, closeBtn);
  card.append(kicker, title, body, actions);
  backdrop.appendChild(card);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeBtn.click();
  });

  document.body.appendChild(backdrop);
}

function showSuspendedOverlay(message) {
  let backdrop = document.getElementById('mgTenantSuspendedBackdrop');
  if (backdrop) backdrop.remove();

  backdrop = document.createElement('div');
  backdrop.id = 'mgTenantSuspendedBackdrop';
  backdrop.className = 'mg-plan-upgrade-overlay';
  backdrop.setAttribute('role', 'alertdialog');
  backdrop.setAttribute('aria-modal', 'true');

  const card = document.createElement('div');
  card.className = 'mg-plan-upgrade-card';

  const kicker = document.createElement('span');
  kicker.className = 'mg-plan-upgrade-kicker is-danger';
  kicker.textContent = 'اشتراک غیرفعال';

  const title = document.createElement('h3');
  title.className = 'mg-plan-upgrade-title';
  title.textContent = 'دسترسی به این پنل اختصاصی متوقف شده است';

  const body = document.createElement('p');
  body.className = 'mg-plan-upgrade-body';
  body.textContent = message || 'اشتراک گیم‌نت شما منقضی یا معلق شده است. برای تمدید یا فعال‌سازی مجدد با تیم پشتیبانی تماس بگیرید.';

  const actions = document.createElement('div');
  actions.className = 'mg-plan-upgrade-actions';

  const loginLink = document.createElement('a');
  loginLink.href = '/login.html';
  loginLink.className = 'mg-btn mg-btn-primary';
  loginLink.textContent = 'صفحه ورود پنل';

  const siteLink = document.createElement('a');
  siteLink.href = '/landing';
  siteLink.className = 'mg-btn mg-btn-secondary';
  siteLink.textContent = 'سایت اصلی';

  actions.append(loginLink, siteLink);
  card.append(kicker, title, body, actions);
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);
}

function applyTenantBranding(tenant) {
  if (!tenant) return;
  document.documentElement.dataset.tenantSlug = tenant.slug || '';
  document.documentElement.dataset.tenantPlan = tenant.planId || 'basic';

  const brandTitles = document.querySelectorAll('.mg-brand-title');
  brandTitles.forEach((el) => {
    el.textContent = tenant.centerName || 'پنل اختصاصی گیم‌نت';
  });

  const brandSubtitles = document.querySelectorAll('.mg-brand-subtitle');
  brandSubtitles.forEach((el) => {
    const parts = [tenant.planLabel];
    if (tenant.city) parts.push(tenant.city);
    el.textContent = parts.filter(Boolean).join(' · ');
  });

  const brandLinks = document.querySelectorAll('.mg-brand-link');
  brandLinks.forEach((el) => {
    el.title = `${tenant.centerName} — ${tenant.planLabel}`;
  });

  if (isSafeLogo(tenant.logoDataUrl)) {
    document.querySelectorAll('.mg-brand-logo').forEach((img) => {
      img.src = tenant.logoDataUrl;
      img.alt = `لوگوی ${tenant.centerName}`;
    });
    const iconLink = document.querySelector('link[rel="icon"]');
    if (iconLink) {
      iconLink.href = tenant.logoDataUrl;
    }
  }

  if (tenant.centerName) {
    document.title = `پنل مدیریت ${tenant.centerName}`;
  }

  // Update sidebar footer with dedicated workspace badge + logout button
  const footer = document.querySelector('.mg-sidebar-footer');
  if (footer) {
    footer.textContent = '';

    const box = document.createElement('div');
    box.className = 'mg-tenant-footer-card';

    const metaRow = document.createElement('div');
    metaRow.className = 'mg-tenant-footer-meta';

    const statusWrap = document.createElement('span');
    statusWrap.className = 'mg-tenant-footer-status';
    const dot = document.createElement('span');
    dot.className = 'mg-status-dot';
    statusWrap.append(dot, document.createTextNode(tenant.planLabel || 'پنل اختصاصی'));

    const userTag = document.createElement('span');
    userTag.className = 'mg-tenant-footer-user';
    userTag.dir = 'ltr';
    userTag.textContent = `@${tenant.username}`;

    metaRow.append(statusWrap, userTag);

    const logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.id = 'mgTenantLogoutBtn';
    logoutBtn.className = 'mg-tenant-logout-btn';
    logoutBtn.textContent = 'خروج از پنل اختصاصی';
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      try {
        await fetch('/api/tenant/logout', { method: 'POST', credentials: 'same-origin' });
      } catch {
        // Ignore network errors on logout
      }
      window.location.href = `/login.html?tenant=${encodeURIComponent(tenant.slug)}`;
    });

    box.append(metaRow, logoutBtn);
    footer.appendChild(box);
  }
}

function lockNavAnchor(anchor, featureId, featureLabel, tenant) {
  if (!anchor) return;
  const item = anchor.closest('.mg-nav-item') || anchor;
  item.classList.add('is-plan-locked');

  if (!anchor.querySelector('.mg-plan-lock-badge')) {
    const badge = document.createElement('span');
    badge.className = 'mg-plan-lock-badge';
    badge.textContent = 'ارتقا';
    anchor.appendChild(badge);
  }

  anchor.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      showPlanUpgradeModal(featureLabel, getRequiredPlanLabelForFeature(featureId), tenant.planLabel);
    },
    true
  );
}

function applyTenantPlanGating(tenant) {
  if (!tenant) return;
  const planId = tenant.planId || 'basic';

  const gatedSections = [
    {
      featureId: 'studio3d',
      label: 'طراح سه‌بعدی گیم‌نت من',
      selectors: ['a[data-nav-view="my-gamenet"]', 'a[href*="#my-gamenet"]'],
      blockedHash: '#my-gamenet',
      blockedPage: '',
    },
    {
      featureId: 'tournaments',
      label: 'تورنومنت و شبکه رقابت',
      selectors: ['a[href="tournaments.html"]'],
      blockedHash: '',
      blockedPage: 'tournaments.html',
    },
    {
      featureId: 'loyalty',
      label: 'باشگاه مشتریان و اعتبار',
      selectors: ['a[href="acounts.html"]'],
      blockedHash: '',
      blockedPage: 'acounts.html',
    },
  ];

  const currentPage = getCurrentPageFilename();
  const currentHash = String(window.location.hash || '').toLowerCase();

  for (const sec of gatedSections) {
    if (canPlanAccessFeature(planId, sec.featureId)) continue;

    for (const sel of sec.selectors) {
      document.querySelectorAll(sel).forEach((anchor) => {
        lockNavAnchor(anchor, sec.featureId, sec.label, tenant);
      });
    }

    if (
      (sec.blockedPage && currentPage === sec.blockedPage) ||
      (sec.blockedHash && currentHash === sec.blockedHash)
    ) {
      showPlanUpgradeModal(sec.label, getRequiredPlanLabelForFeature(sec.featureId), tenant.planLabel);
    }
  }
}

export async function initTenantWorkspaceRuntime() {
  const page = getCurrentPageFilename();
  if (page === 'login.html') return null;

  try {
    const res = await fetch('/api/tenant/me', { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.suspended) {
      showSuspendedOverlay(data.error);
      return null;
    }
    if (!data?.authenticated || !data?.tenant) {
      return null;
    }
    window.__MG_ACTIVE_TENANT__ = data.tenant;
    applyTenantBranding(data.tenant);
    applyTenantPlanGating(data.tenant);
    window.dispatchEvent(new CustomEvent('mg:tenant-ready', { detail: data.tenant }));
    return data.tenant;
  } catch {
    return null;
  }
}
