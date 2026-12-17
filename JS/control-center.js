import {picker,attachment,download} from './support-files.mjs?v=support7';
import {salesSummary,monthOf} from './central-report.mjs';
/**
 * Metro Game Control Center — Interactive Frontend Controller
 * Strict zero-XSS escaping, in-memory Bearer token auth, and full CRM / Pipeline / Support workflows.
 */

import {
  NAVIGATION_SECTIONS,
  INTERNAL_ROLES,
  SALES_STATUSES,
  PIPELINE_STAGES,
  CALL_OUTCOMES,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_STATUSES,
  PAYMENT_STATUSES,
  SUPPORT_STATUSES,
  SUPPORT_PRIORITIES,
  REQUEST_SOURCES,
  getSalesStatusMeta,
  getPipelineStageMeta,
  getCallOutcomeMeta,
  getPlanMeta,
  getSubscriptionStatusMeta,
  getPaymentStatusMeta,
  getSupportStatusMeta,
  getSupportPriorityMeta,
  getRequestSourceLabel,
  getRoleMeta,
  hasRolePermission,
  normalizeUsername,
  isValidUsername,
  isSafeLogoDataUrl,
  sanitizePhoneForDialer,
  doesTicketNeedSupportAttention,
  categorizeFollowUp,
  filterAndSortRequests,
  buildCustomerTimeline,
  computeDashboardKpis,
  formatPersianDateTime,
  formatPersianDate,
} from './control-center-logic.mjs?v=support7';
import {
  runThemeRippleTransition,
  syncElasticPill,
  animateNumberElement,
  runZelvoSectionChoreography,
} from './control-center-motion.mjs?v=20261202-3';

const THEME_KEY = 'mg_theme_v1';

// In-memory session token ONLY (never stored in localStorage or sessionStorage)
let authToken = null;
let authMode = 'login';
let lastRenderedViewKey = '';
let modalCloseTimer = null;
let spotlightCloseTimer = null;
let liveSyncTimer = null;
let isSyncingState = false;

const ui = {
  section: 'overview',
  overviewScope: 'all', // 'all' | 'new' | 'awaiting'
  requestsView: 'table', // 'table' | 'pipeline'
  requestFilters: { search: '', status: 'all', planId: 'all', assignedTo: 'all', sortBy: 'newest' },
  customerSearch: '',
  selectedCustomerId: null,
  customerTab: 'overview', // 'overview' | 'calls' | 'opportunities' | 'subscriptions' | 'tickets' | 'notes'
  showInlineCallForm: false,
  followUpBucket: 'overdue', // 'overdue' | 'today' | 'upcoming' | 'completed'
  subscriptionFilter: 'all',
  ticketStatusFilter: 'all',
  ticketSearch: '',
  selectedTicketId: null,
  ticketComposerKind: 'reply', // 'reply' | 'internal_note'
  spotlightQuery: '',
  data: null,
};

const dom = {
  authGate: document.getElementById('ccAuthGate'),
  authNotice: document.getElementById('ccAuthNotice'),
  authForm: document.getElementById('ccAuthForm'),
  authUsername: document.getElementById('ccAuthUsername'),
  authUsernameLabel: document.getElementById('ccAuthUsernameLabel'),
  authUsernameHint: document.getElementById('ccAuthUsernameHint'),
  authPasscode: document.getElementById('ccAuthPasscode'),
  authPasscodeLabel: document.getElementById('ccAuthPasscodeLabel'),
  authConfirmWrap: document.getElementById('ccAuthConfirmWrap'),
  authPasscodeConfirm: document.getElementById('ccAuthPasscodeConfirm'),
  authError: document.getElementById('ccAuthError'),
  authSubmitBtn: document.getElementById('ccAuthSubmitBtn'),

  appShell: document.getElementById('ccAppShell'),
  sidebar: document.getElementById('ccSidebar'),
  sidebarBackdrop: document.getElementById('ccSidebarBackdrop'),
  openSidebarBtn: document.getElementById('ccOpenSidebarBtn'),
  closeSidebarBtn: document.getElementById('ccCloseSidebarBtn'),
  navList: document.getElementById('ccNavList'),
  mobileNavList: document.getElementById('ccMobileNavList'),

  profileMenuWrap: document.getElementById('ccProfileMenuWrap'),
  profileMenuBtn: document.getElementById('ccProfileMenuBtn'),
  profilePopover: document.getElementById('ccProfilePopover'),
  teamSwitchSection: document.getElementById('ccTeamSwitchSection'),
  teamSwitchList: document.getElementById('ccTeamSwitchList'),
  userAvatar: document.getElementById('ccUserAvatar'),
  userGreeting: document.getElementById('ccUserGreeting'),
  userName: document.getElementById('ccUserName'),
  userRole: document.getElementById('ccUserRole'),
  logoutBtn: document.getElementById('ccLogoutBtn'),

  sectionHeader: document.getElementById('ccSectionHeader'),
  pageTitle: document.getElementById('ccPageTitle'),
  pageSubtitle: document.getElementById('ccPageSubtitle'),
  quickNewRequestBtn: document.getElementById('ccQuickNewRequestBtn'),
  refreshBtn: document.getElementById('ccRefreshBtn'),
  alertsBellBtn: document.getElementById('ccAlertsBellBtn'),
  alertsCount: document.getElementById('ccAlertsCount'),
  bellDot: document.getElementById('ccBellDot'),
  openSpotlightBtn: document.getElementById('ccOpenSpotlightBtn'),
  spotlightBackdrop: document.getElementById('ccSpotlightBackdrop'),
  spotlightInput: document.getElementById('ccSpotlightInput'),
  spotlightResults: document.getElementById('ccSpotlightResults'),
  spotlightCloseBtn: document.getElementById('ccSpotlightCloseBtn'),

  demoStrip: document.getElementById('ccDemoStrip'),
  activeRoleSummary: document.getElementById('ccActiveRoleSummary'),
  mainContent: document.getElementById('ccMainContent'),

  modalBackdrop: document.getElementById('ccModalBackdrop'),
  modalTitle: document.getElementById('ccModalTitle'),
  modalSubtitle: document.getElementById('ccModalSubtitle'),
  modalBody: document.getElementById('ccModalBody'),
  modalCloseBtn: document.getElementById('ccModalCloseBtn'),
  toastHost: document.getElementById('ccToastHost'),
};

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MG';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return parts[0][0] + parts[1][0];
}

function toLocalInputDateTime(iso = new Date().toISOString()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getStaffName(staffId) {
  if (!staffId) return 'بدون کارشناس';
  const m = ui.data?.team?.find((t) => t.id === staffId);
  return m ? m.name : 'نامشخص';
}

function can(permission) {
  return hasRolePermission(ui.data?.currentUser?.role, permission);
}

function showToast(message, tone = 'success') {
  const el = document.createElement('div');
  el.className = `cc-toast is-${tone}`;
  el.textContent = message;
  dom.toastHost.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 230);
  }, 3200);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && authToken) {
      authToken = null;
      showAuthGate();
    }
    throw new Error(payload.error || 'خطا در ارتباط با سرور مرکز کنترل.');
  }
  return payload;
}

/* ==========================================================================
   MODAL HELPERS
   ========================================================================== */
function openModal(title, subtitle, bodyHtml) {
  if (modalCloseTimer) {
    clearTimeout(modalCloseTimer);
    modalCloseTimer = null;
  }
  dom.modalBackdrop.classList.remove('is-closing');
  dom.modalTitle.textContent = title;
  dom.modalSubtitle.textContent = subtitle || '';
  dom.modalBody.innerHTML = bodyHtml;
  dom.modalBackdrop.hidden = false;
  const firstInput = dom.modalBody.querySelector('input, select, textarea, button');
  firstInput?.focus();
}

function closeModal() {
  if (!dom.modalBackdrop || dom.modalBackdrop.hidden) return;
  if (modalCloseTimer) clearTimeout(modalCloseTimer);
  dom.modalBackdrop.classList.add('is-closing');
  modalCloseTimer = setTimeout(() => {
    dom.modalBackdrop.hidden = true;
    dom.modalBackdrop.classList.remove('is-closing');
    dom.modalBody.innerHTML = '';
    modalCloseTimer = null;
  }, 180);
}

/* ==========================================================================
   AUTH GATE FLOW
   ========================================================================== */
function showAuthGate() {
  dom.appShell.hidden = true;
  dom.authGate.hidden = false;
  dom.authError.textContent = '';
  dom.authPasscode.value = '';
  dom.authPasscodeConfirm.value = '';
  dom.authUsername?.focus();
}

async function initAuthGate() {
  try {
    const status = await api('/api/control-center/auth/status');
    authMode = status.authMode;

    if (authMode === 'needs_claim') {
      dom.authNotice.textContent =
        'اولین راه‌اندازی: نام کاربری مدیر و رمز عبور پنل (حداقل ۸ کاراکتر) را تعیین کنید تا دسترسی فعال شود.';
      if (dom.authUsernameLabel) dom.authUsernameLabel.textContent = 'نام کاربری مدیر';
      if (dom.authUsernameHint) dom.authUsernameHint.textContent = 'حروف انگلیسی، عدد، نقطه یا زیرخط (پیش‌فرض: admin)';
      if (dom.authUsername && !dom.authUsername.value.trim()) dom.authUsername.value = 'admin';
      dom.authPasscodeLabel.textContent = 'تعیین رمز عبور مدیریت';
      dom.authConfirmWrap.hidden = false;
      dom.authPasscodeConfirm.required = true;
      dom.authSubmitBtn.textContent = 'ثبت حساب مدیر و ورود به پنل';
    } else if (authMode === 'env_configured') {
      dom.authNotice.textContent =
        'ورود فقط برای کاربرانی مجاز است که مدیر برای آن‌ها نام کاربری تعریف کرده است. نام کاربری و رمز عبور خود را وارد کنید.';
      if (dom.authUsernameLabel) dom.authUsernameLabel.textContent = 'نام کاربری';
      if (dom.authUsernameHint) dom.authUsernameHint.textContent = 'نام کاربری تعریف‌شده توسط مدیر را وارد کنید.';
      dom.authPasscodeLabel.textContent = 'رمز عبور';
      dom.authConfirmWrap.hidden = true;
      dom.authPasscodeConfirm.required = false;
      dom.authSubmitBtn.textContent = 'ورود به مرکز کنترل';
    } else {
      dom.authNotice.textContent =
        'ورود فقط برای کاربرانی مجاز است که مدیر در بخش تنظیمات برای آن‌ها نام کاربری تعریف کرده است.';
      if (dom.authUsernameLabel) dom.authUsernameLabel.textContent = 'نام کاربری';
      if (dom.authUsernameHint) dom.authUsernameHint.textContent = 'نام کاربری تعریف‌شده توسط مدیر را وارد کنید.';
      dom.authPasscodeLabel.textContent = 'رمز عبور';
      dom.authConfirmWrap.hidden = true;
      dom.authPasscodeConfirm.required = false;
      dom.authSubmitBtn.textContent = 'ورود به مرکز کنترل';
    }
  } catch (err) {
    dom.authNotice.textContent = err.message;
  }
}

dom.authForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  dom.authError.textContent = '';
  const username = normalizeUsername(dom.authUsername?.value || '');
  const passcode = dom.authPasscode.value.trim();

  if (!username) {
    dom.authError.textContent = 'نام کاربری خود را وارد کنید.';
    dom.authUsername?.focus();
    return;
  }
  if (authMode === 'needs_claim' && !isValidUsername(username)) {
    dom.authError.textContent = 'نام کاربری مدیر باید ۳ تا ۳۲ کاراکتر و با حروف انگلیسی یا عدد باشد.';
    dom.authUsername?.focus();
    return;
  }
  if (passcode.length < 8) {
    dom.authError.textContent = 'رمز عبور باید حداقل ۸ کاراکتر باشد.';
    dom.authPasscode.focus();
    return;
  }
  if (authMode === 'needs_claim') {
    if (passcode !== dom.authPasscodeConfirm.value.trim()) {
      dom.authError.textContent = 'رمز عبور و تکرار آن یکسان نیستند.';
      dom.authPasscodeConfirm.focus();
      return;
    }
  }

  dom.authSubmitBtn.disabled = true;
  try {
    const endpoint = authMode === 'needs_claim' ? '/api/control-center/auth/claim' : '/api/control-center/auth/login';
    const code=document.getElementById('otpCode');
    const res = await api(endpoint, { method:'POST', body:{username,passcode,code:code.value.trim()} });
    code.value='';
    document.getElementById('otpArea').hidden=!res.requiresOtp;
    document.getElementById('otpKey').textContent=res.setupKey || '';
    if (res.requiresOtp) {
      authMode='login';
      document.getElementById('otpHint').textContent=res.setupKey ?
        'در برنامه رمزساز یک حساب زمان‌دار بسازید، کلید زیر را وارد کنید و کد شش‌رقمی را بنویسید.' :
        'کد شش‌رقمی برنامه رمزساز یا یک کد بازیابی را وارد کنید.';
      code.focus();
      return;
    }
    dom.authPasscode.value='';
    dom.authPasscodeConfirm.value='';
    if (res.recoveryCodes) alert(['کدهای بازیابی یک‌بارمصرف را در جای امن ذخیره کنید. این فهرست فقط یک بار نمایش داده می‌شود.',...res.recoveryCodes].join('\n'));
    authToken = res.token;
    ui.data = res.state;
    dom.authGate.hidden = true;
    dom.appShell.hidden = false;
    startLiveSync();
    renderAll();
    showToast('ورود به مرکز کنترل با موفقیت انجام شد.');
  } catch (err) {
    dom.authError.textContent = err.message;
  } finally {
    dom.authSubmitBtn.disabled = false;
  }
});

/* ==========================================================================
   SIDEBAR, TOPBAR & GLOBAL SEARCH
   ========================================================================== */
function navIconSvg(id) {
  const icons = {
    overview: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/></svg>',
    requests: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 5h12M4 10h12M4 15h8"/><circle cx="15" cy="15" r="2"/></svg>',
    customers: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="6.5" r="3"/><path d="M4 16.5c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5"/></svg>',
    followups: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 3.5h3l1.3 3.2-1.8 1.3a9 9 0 0 0 4.5 4.5l1.3-1.8 3.2 1.3v3a1.5 1.5 0 0 1-1.6 1.5C8.5 16.2 3.8 11.5 3.5 5.1A1.5 1.5 0 0 1 5 3.5Z"/></svg>',
    subscriptions: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4.5" width="14" height="11" rx="2"/><path d="M3 8.5h14M6.5 12.5h3"/></svg>',
    support: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 10a6 6 0 1 1 12 0v3.5a2 2 0 0 1-2 2h-1.5v-4.5H16M4 10v4a1.5 1.5 0 0 0 1.5 1.5H7V11H4"/></svg>',
    analytics: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 16V10M8.5 16V6M13 16V9M17 16V4"/></svg>',
    settings: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="2.7"/><path d="M10 3v2M10 15v2M3 10h2M15 10h2M5 5l1.5 1.5M13.5 13.5 15 15M15 5l-1.5 1.5M6.5 13.5 5 15"/></svg>',
  };
  return icons[id] || '';
}

const COMPACT_NAV_LABELS = {
  overview: 'پیشخوان',
  requests: 'درخواست‌ها',
  customers: 'مشتریان',
  followups: 'پیگیری‌ها',
  subscriptions: 'اشتراک‌ها',
  support: 'پشتیبانی',
  analytics: 'گزارش‌ها',
  settings: 'تنظیمات',
};

function renderChrome() {
  if (!ui.data) return;
  const kpis = computeDashboardKpis(ui.data);
  const currentUser = ui.data.currentUser;
  const roleMeta = getRoleMeta(currentUser.role);
  const firstName = String(currentUser.name || '').trim().split(/\s+/)[0] || currentUser.name;

  const formattedHandle = currentUser.username ? `\u2066@${currentUser.username}\u2069` : '';
  dom.userAvatar.textContent = initials(currentUser.name);
  dom.userGreeting.textContent = `سلام، ${firstName}`;
  dom.userName.textContent = currentUser.name;
  dom.userRole.textContent = formattedHandle ? `${roleMeta.label} · ${formattedHandle}` : roleMeta.label;
  dom.activeRoleSummary.textContent = [roleMeta.label, formattedHandle, currentUser.title || '']
    .filter(Boolean)
    .join(' · ');

  const canSwitchStaff = false;
  if (dom.teamSwitchSection) {
    dom.teamSwitchSection.hidden = !canSwitchStaff;
  }
  dom.teamSwitchList.innerHTML = canSwitchStaff
    ? ui.data.team
        .filter((m) => m.active !== false)
        .map((m) => {
          const isCurrent = m.id === currentUser.id;
          return `
            <button type="button" class="cc-popover-item ${isCurrent ? 'is-active' : ''}" data-switch-staff="${esc(m.id)}">
              <span class="cc-popover-item-meta">
                <span>${esc(m.name)}</span>
                <small>${esc(getRoleMeta(m.role).label)}${m.username ? ` · @${esc(m.username)}` : ''}</small>
              </span>
              ${isCurrent ? '<span class="cc-status is-accent">فعال</span>' : ''}
            </button>
          `;
        })
        .join('')
    : '';

  if (dom.quickNewRequestBtn) {
    dom.quickNewRequestBtn.hidden = !can('manage_requests');
  }

  dom.demoStrip.hidden = !ui.data.meta?.seededWithDemoData;

  const urgentTotal =
    kpis.overdueFollowUps +
    kpis.unassignedRequests +
    kpis.escalatedTickets +
    kpis.newTickets;
  if (dom.alertsCount) dom.alertsCount.textContent = String(urgentTotal);
  if (dom.bellDot) dom.bellDot.hidden = urgentTotal === 0;
  if (dom.alertsBellBtn) {
    if (currentUser.role === 'support_rep') {
      dom.alertsBellBtn.dataset.goSection = 'support';
      delete dom.alertsBellBtn.dataset.goBucket;
      dom.alertsBellBtn.title = 'تیکت‌های جدید و نیازمند بررسی پشتیبانی';
    } else {
      dom.alertsBellBtn.dataset.goSection = 'followups';
      dom.alertsBellBtn.dataset.goBucket = 'overdue';
      dom.alertsBellBtn.title = 'پیگیری‌ها و اعلان‌های فوری';
    }
  }

  const navBadges = {
    requests: { count: kpis.newRequests + kpis.unassignedRequests, alert: kpis.unassignedRequests > 0 },
    followups: { count: kpis.overdueFollowUps + kpis.todayFollowUps, alert: kpis.overdueFollowUps > 0 },
    subscriptions: { count: kpis.expiringSubscriptions + kpis.awaitingPaymentSubscriptions, alert: false },
    support: {
      count: kpis.openTickets,
      alert: kpis.escalatedTickets > 0 || kpis.needsSupportReplyCount > 0,
    },
  };

  // Persistent Horizontal Zelvo Top Pill Navigation (preserves DOM so elastic pill glides smoothly)
  const navBuilt = dom.navList.querySelectorAll('.cc-topnav-item').length === NAVIGATION_SECTIONS.length;
  if (!navBuilt) {
    dom.navList.innerHTML = NAVIGATION_SECTIONS.map((sec) => {
      return `
        <button type="button" class="cc-topnav-item" data-nav-section="${esc(sec.id)}" title="${esc(sec.label)}">
          <span>${esc(COMPACT_NAV_LABELS[sec.id] || sec.label)}</span>
          <span class="cc-nav-pill-badge" hidden></span>
        </button>
      `;
    }).join('');
  }
  dom.navList.classList.add('has-elastic-pill');
  dom.navList.querySelectorAll('.cc-topnav-item').forEach((btn) => {
    const id = btn.dataset.navSection;
    const isActive = ui.section === id;
    btn.classList.toggle('is-active', isActive);
    const badgeEl = btn.querySelector('.cc-nav-pill-badge');
    const badge = navBadges[id];
    if (badgeEl) {
      if (badge && badge.count > 0) {
        badgeEl.textContent = String(badge.count);
        badgeEl.classList.toggle('is-alert', Boolean(badge.alert));
        badgeEl.hidden = false;
      } else {
        badgeEl.hidden = true;
      }
    }
  });
  requestAnimationFrame(() => syncElasticPill(dom.navList, '.cc-topnav-item.is-active', { immediate: !navBuilt }));

  // Mobile Drawer Navigation
  if (dom.mobileNavList) {
    dom.mobileNavList.innerHTML = NAVIGATION_SECTIONS.map((sec) => {
      const active = ui.section === sec.id;
      const badge = navBadges[sec.id];
      const badgeHtml =
        badge && badge.count > 0
          ? `<span class="cc-nav-pill-badge ${badge.alert ? 'is-alert' : ''}">${badge.count}</span>`
          : '';
      return `
        <button type="button" class="cc-drawer-nav-item ${active ? 'is-active' : ''}" data-nav-section="${esc(sec.id)}">
          <span class="cc-drawer-nav-item-main">
            ${navIconSvg(sec.id)}
            <span>${esc(sec.label)}</span>
          </span>
          ${badgeHtml}
        </button>
      `;
    }).join('');
  }

  const activeMeta = NAVIGATION_SECTIONS.find((s) => s.id === ui.section) || NAVIGATION_SECTIONS[0];
  dom.pageTitle.textContent = activeMeta.label;
  dom.pageSubtitle.textContent = activeMeta.subtitle;
  if (dom.sectionHeader) {
    dom.sectionHeader.hidden = ui.section === 'overview';
  }
}

function setSidebarOpen(open) {
  dom.sidebar.classList.toggle('is-open', open);
  dom.sidebarBackdrop.hidden = !open;
}

function setProfileMenuOpen(open) {
  if (!dom.profilePopover || !dom.profileMenuBtn) return;
  dom.profilePopover.hidden = !open;
  dom.profileMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function navigateTo(sectionId, opts = {}) {
  ui.section = sectionId;
  if (opts.customerId) {
    ui.selectedCustomerId = opts.customerId;
    ui.customerTab = opts.customerTab || 'overview';
    ui.showInlineCallForm = Boolean(opts.openCallForm);
  }
  if (opts.requestsView) ui.requestsView = opts.requestsView;
  if (opts.followUpBucket) ui.followUpBucket = opts.followUpBucket;
  if (opts.ticketId) ui.selectedTicketId = opts.ticketId;
  if (opts.requestStatus) ui.requestFilters.status = opts.requestStatus;
  if (opts.assignedTo) ui.requestFilters.assignedTo = opts.assignedTo;
  setSidebarOpen(false);
  setProfileMenuOpen(false);
  renderAll();
}

/* ==========================================================================
   SECTION 1: ZELVO-INSPIRED BENTO OVERVIEW DASHBOARD (پیشخوان)
   ========================================================================== */
const PLAN_CHART_COLORS = {
  ultimate: 'var(--cc-chart-2)',
  gold: 'var(--cc-chart-1)',
  silver: 'var(--cc-chart-3)',
  normal: 'var(--cc-chart-4)',
};

function getPlanChartColor(planId, fallbackIdx) {
  const palette = ['var(--cc-chart-4)', 'var(--cc-chart-3)', 'var(--cc-chart-1)', 'var(--cc-chart-2)'];
  return PLAN_CHART_COLORS[planId] || palette[fallbackIdx % palette.length];
}

function buildDonutSegmentsSvg(planDist) {
  const total = planDist.reduce((sum, p) => sum + p.requestCount, 0);
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const activeItems = planDist.filter((p) => p.requestCount > 0);

  if (total === 0) {
    return `<circle cx="88" cy="88" r="${radius}" fill="none" stroke="var(--cc-bar-track)" stroke-width="17" />`;
  }

  const gap = activeItems.length > 1 ? 14 : 0;
  let offset = 0;

  return planDist
    .map((p, idx) => {
      if (p.requestCount <= 0) return '';
      const rawLen = (p.requestCount / total) * circumference;
      const segLen = Math.max(6, rawLen - gap);
      const dashArray = `${segLen.toFixed(1)} ${(circumference - segLen).toFixed(1)}`;
      const endOffset = -offset;
      const startOffset = endOffset + segLen + 26;
      const pct = Math.round((p.requestCount / total) * 100);
      offset += rawLen;
      return `
        <circle
          class="cc-donut-seg"
          data-donut-plan="${esc(p.id)}"
          data-plan-label="پلن ${esc(p.label)}"
          data-plan-count="${p.requestCount}"
          data-plan-pct="${pct}"
          cx="88"
          cy="88"
          r="${radius}"
          fill="none"
          stroke="${getPlanChartColor(p.id, idx)}"
          stroke-width="17"
          stroke-linecap="round"
          stroke-dasharray="${dashArray}"
          stroke-dashoffset="${endOffset.toFixed(1)}"
          style="--cc-seg-start:${startOffset.toFixed(1)}; --cc-seg-end:${endOffset.toFixed(1)};"
        />
      `;
    })
    .join('');
}

function renderOverview() {
  const kpis = computeDashboardKpis(ui.data);
  const overdueList = ui.data.followUps
    .filter((f) => categorizeFollowUp(f) === 'overdue')
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
  const todayList = ui.data.followUps
    .filter((f) => categorizeFollowUp(f) === 'today')
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
  const pendingPaymentReq = ui.data.requests.find(
    (r) => r.salesStatus === 'awaiting_payment' && !r.paymentVerified
  );
  const unassignedList = ui.data.requests.filter(
    (r) => !r.assignedTo && r.salesStatus !== 'won' && r.salesStatus !== 'lost'
  );
  const recentRequests = ui.data.requests.slice(0, 5);

  // Hero Scope Calculation (mirrors Zelvo top-left segmented pills)
  const openCount = ui.data.requests.filter((r) => r.salesStatus !== 'won' && r.salesStatus !== 'lost').length;
  const scopeConfig = {
    all: {
      label: 'درخواست‌های فعال در مراحل فروش',
      value: openCount,
      unit: 'پرونده باز',
      sub: `${kpis.totalRequests} کل درخواست · ${kpis.activeSubscriptions} اشتراک فعال`,
    },
    new: {
      label: 'درخواست‌های خرید جدید ثبت‌شده',
      value: kpis.newRequests,
      unit: 'درخواست جدید',
      sub: `${kpis.unassignedRequests} مورد بدون کارشناس مسئول`,
    },
    awaiting: {
      label: 'مشتریان در انتظار اولین تماس',
      value: kpis.awaitingFirstContact,
      unit: 'مشتری منتظر',
      sub: `${kpis.todayFollowUps} تماس زمان‌بندی‌شده برای امروز`,
    },
  };
  const activeScope = scopeConfig[ui.overviewScope] || scopeConfig.all;

  // Plan Donut Chart Data
  const planTotal = kpis.planDistribution.reduce((s, p) => s + p.requestCount, 0);
  const topPlan = [...kpis.planDistribution].sort((a, b) => b.requestCount - a.requestCount)[0];
  const topPlanPct = planTotal > 0 && topPlan ? Math.round((topPlan.requestCount / planTotal) * 100) : 0;

  // Pipeline Horizontal Bars (top 4 non-zero or key stages for clean Zelvo proportions)
  const pipelineSorted = [...kpis.pipelineCounts].sort((a, b) => b.count - a.count);
  const displayStages = pipelineSorted.slice(0, 4);
  const maxStageVal = Math.max(1, ...displayStages.map((s) => s.count));
  const dominantStageId = displayStages[0]?.id;

  // Urgent Top Peach Card: Pending Payment Confirmation OR Top Overdue Follow-up
  const featuredOverdue = overdueList[0] || null;
  const featuredOverdueCust = featuredOverdue
    ? ui.data.customers.find((c) => c.id === featuredOverdue.customerId)
    : null;

  const secondaryRows = [
    ...overdueList.slice(pendingPaymentReq ? 0 : 1, 3).map((fu) => {
      const cust = ui.data.customers.find((c) => c.id === fu.customerId);
      return {
        title: cust?.centerName || 'مشتری',
        subtitle: `پیگیری معوق · ${formatPersianDateTime(fu.scheduledAt)}`,
        badge: 'معوق',
        tone: 'danger',
        customerId: fu.customerId,
      };
    }),
    ...unassignedList.slice(0, 2).map((req) => ({
      title: req.centerName,
      subtitle: `${req.customerName} · پلن ${getPlanMeta(req.planId).label}`,
      badge: 'بدون مسئول',
      tone: 'warning',
      customerId: req.customerId,
    })),
    ...todayList.slice(0, 2).map((fu) => {
      const cust = ui.data.customers.find((c) => c.id === fu.customerId);
      return {
        title: cust?.centerName || 'مشتری',
        subtitle: `تماس امروز · ${formatPersianDateTime(fu.scheduledAt)}`,
        badge: 'امروز',
        tone: 'accent',
        customerId: fu.customerId,
      };
    }),
  ].slice(0, 3);

  return `
    <!-- ROW 1: ZELVO ASYMMETRIC HERO ROW -->
    <section class="cc-bento-hero" aria-label="خلاصه کلیدی فروش و اولویت‌های امروز">
      <!-- Right Card (Zelvo Active Balance Equivalent) -->
      <article class="cc-card cc-hero-balance-card">
        <div class="cc-hero-top">
          <div class="cc-scope-pills" role="tablist" aria-label="فیلتر نمای اصلی">
            <button type="button" class="cc-scope-pill ${ui.overviewScope === 'all' ? 'is-active' : ''}" data-overview-scope="all">
              <span class="cc-scope-dot"></span>
              <span>همه پرونده‌ها</span>
            </button>
            <button type="button" class="cc-scope-pill ${ui.overviewScope === 'new' ? 'is-active' : ''}" data-overview-scope="new">
              <span class="cc-scope-dot is-forest"></span>
              <span>درخواست جدید</span>
            </button>
            <button type="button" class="cc-scope-pill ${ui.overviewScope === 'awaiting' ? 'is-active' : ''}" data-overview-scope="awaiting">
              <span class="cc-scope-dot is-warm"></span>
              <span>در انتظار تماس</span>
            </button>
          </div>

          <div class="cc-hero-code">
            <span>تاریخ امروز</span>
            <strong class="cc-tabular">${esc(formatPersianDate(new Date().toISOString()))}</strong>
          </div>
        </div>

        <div class="cc-hero-metric-block">
          <span class="cc-hero-metric-label" id="ccHeroMetricLabel">${esc(activeScope.label)}</span>
          <div class="cc-hero-metric-row">
            <span class="cc-hero-number cc-tabular" id="ccHeroMetricNumber" data-count-to="${activeScope.value}">${activeScope.value}</span>
            <span class="cc-hero-unit" id="ccHeroMetricUnit">${esc(activeScope.unit)}</span>
            <span class="cc-hero-subchip" id="ccHeroMetricSub">${esc(activeScope.sub)}</span>
          </div>
        </div>

        <div class="cc-hero-actions">
          <div class="cc-hero-btn-group">
            ${
              can('manage_requests')
                ? `<button type="button" class="cc-btn cc-btn-primary" data-action="open-new-request">+ ثبت درخواست خرید جدید</button>`
                : `<button type="button" class="cc-btn cc-btn-primary" data-go-section="requests">مشاهده درخواست‌های خرید</button>`
            }
            <button type="button" class="cc-btn cc-btn-outline" data-go-section="requests" data-go-view="pipeline">
              مشاهده مراحل فروش
            </button>
          </div>

          <button type="button" class="cc-circle-btn is-lime" data-go-section="followups" aria-label="رفتن به تماس‌ها و پیگیری‌ها" title="تماس‌ها و پیگیری‌ها">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M6 14 14 6M8 6h6v6"/>
            </svg>
          </button>
        </div>
      </article>

      <!-- Left Card (Zelvo Priority Bright Lime Card) -->
      <article class="cc-priority-card">
        <svg class="cc-priority-star" viewBox="0 0 200 200" fill="currentColor" aria-hidden="true">
          <path d="M100 0C106 58 142 94 200 100C142 106 106 142 100 200C94 142 58 106 0 100C58 94 94 58 100 0Z"/>
        </svg>

        <div class="cc-priority-top">
          <span class="cc-priority-badge">
            <span class="cc-priority-badge-dot" aria-hidden="true">✦</span>
            <span>اولویت روزانه</span>
          </span>
          <button type="button" class="cc-circle-btn is-sm is-translucent" data-go-section="followups" aria-label="مدیریت پیگیری‌ها">
            <svg viewBox="0 0 20 20" fill="currentColor"><circle cx="5" cy="10" r="1.5"/><circle cx="10" cy="10" r="1.5"/><circle cx="15" cy="10" r="1.5"/></svg>
          </button>
        </div>

        <div class="cc-priority-mid">
          <div class="cc-priority-label">تماس‌ها و پیگیری‌های فوری تیم</div>
          <div class="cc-priority-figure-row">
            <span class="cc-priority-number cc-tabular" data-count-to="${kpis.overdueFollowUps + kpis.todayFollowUps}">${kpis.overdueFollowUps + kpis.todayFollowUps}</span>
            <span class="cc-priority-pill">
              ${
                kpis.overdueFollowUps > 0
                  ? `${kpis.overdueFollowUps} پیگیری معوق`
                  : `${kpis.todayFollowUps} تماس امروز`
              }
            </span>
          </div>
        </div>

        <div class="cc-priority-tiles">
          <button type="button" class="cc-priority-tile" data-go-section="followups" data-go-bucket="overdue">
            <span>پیگیری‌های معوق</span>
            <strong class="cc-tabular">${kpis.overdueFollowUps} مورد</strong>
          </button>
          <button type="button" class="cc-priority-tile" data-go-section="requests" data-go-assigned="unassigned">
            <span>درخواست بدون مسئول</span>
            <strong class="cc-tabular">${kpis.unassignedRequests} مورد</strong>
          </button>
        </div>
      </article>
    </section>

    <!-- ROW 2: ZELVO 3-COLUMN ANALYTICS & ACTION BENTO -->
    <section class="cc-bento-mid" aria-label="تحلیل پلن‌ها، مراحل فروش و اقدامات فوری">
      <!-- Card A: Plan Distribution Donut (Zelvo Spending Card) -->
      <article class="cc-card cc-card-pad cc-donut-card" data-donut-total="${planTotal}">
        <div class="cc-bento-head">
          <div class="cc-bento-title-wrap">
            <span class="cc-bento-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="6.5"/><path d="M10 3.5V10l4.5 3"/></svg>
            </span>
            <h3 class="cc-bento-title">توزیع پلن‌های اشتراک</h3>
          </div>
          <button type="button" class="cc-bento-pill" data-go-section="subscriptions">همه پلن‌ها</button>
        </div>

        <div class="cc-donut-wrap">
          <svg class="cc-donut-svg" viewBox="0 0 176 176" aria-hidden="true">
            ${buildDonutSegmentsSvg(kpis.planDistribution)}
          </svg>
          <div class="cc-donut-center">
            <strong class="cc-tabular" data-donut-center-val data-count-to="${planTotal}">${planTotal}</strong>
            <span data-donut-center-label>درخواست ثبت‌شده</span>
          </div>
        </div>

        <div class="cc-insight-pill">
          <span aria-hidden="true">✦</span>
          <span>بیشترین تقاضا: پلن ${esc(topPlan?.label || '—')}</span>
          <strong class="cc-tabular">${topPlanPct}٪</strong>
        </div>

        <div class="cc-donut-legend">
          ${kpis.planDistribution
            .map((p, i) => {
              const pct = planTotal > 0 ? Math.round((p.requestCount / planTotal) * 100) : 0;
              return `
              <div class="cc-legend-item" data-donut-plan="${esc(p.id)}" data-plan-label="پلن ${esc(p.label)}" data-plan-count="${p.requestCount}" data-plan-pct="${pct}">
                <span class="cc-legend-label">
                  <span class="cc-legend-dot" style="background:${getPlanChartColor(p.id, i)}"></span>
                  <span>پلن ${esc(p.label)}</span>
                </span>
                <strong class="cc-tabular">${p.requestCount}</strong>
              </div>`;
            })
            .join('')}
        </div>
      </article>

      <!-- Card B: Sales Pipeline Bars (Zelvo Earning Card) -->
      <article class="cc-card cc-card-pad">
        <div class="cc-bento-head">
          <div class="cc-bento-title-wrap">
            <span class="cc-bento-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 15V9M8.5 15V5M13 15V8M16.5 15V3.5"/></svg>
            </span>
            <h3 class="cc-bento-title">مراحل فروش</h3>
          </div>
          <button type="button" class="cc-bento-pill" data-go-section="requests" data-go-view="pipeline">تابلو فروش</button>
        </div>

        <div class="cc-progress-hero">
          <strong class="cc-tabular">${kpis.totalRequests} پرونده فروش</strong>
          <span><span class="is-positive cc-tabular">${kpis.monthlyWonCount} خرید موفق</span> · ${kpis.activeSubscriptions} اشتراک فعال</span>
        </div>

        <div class="cc-zbars">
          ${displayStages
            .map((stage) => {
              const sharePct = kpis.totalRequests > 0 ? Math.round((stage.count / kpis.totalRequests) * 100) : 0;
              const barPct = Math.max(12, Math.round((stage.count / maxStageVal) * 100));
              const isDom = stage.id === dominantStageId && stage.count > 0;
              return `
                <div class="cc-zbar-row">
                  <div class="cc-zbar-head">
                    <span>${esc(stage.label)}</span>
                    <strong class="cc-tabular">${stage.count} مورد</strong>
                  </div>
                  <div class="cc-zbar-track">
                    <div class="cc-zbar-fill ${isDom ? 'is-dominant' : ''}" style="width:${barPct}%">
                      ${isDom ? `<span class="cc-zbar-capsule cc-tabular">${sharePct}٪</span>` : ''}
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </article>

      <!-- Card C: Urgent Queue & Payment Confirmation (Zelvo Transactions Card) -->
      <article class="cc-card cc-card-pad">
        <div class="cc-bento-head">
          <div class="cc-bento-title-wrap">
            <span class="cc-bento-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4.5 5.5h11M4.5 10h11M4.5 14.5h7"/></svg>
            </span>
            <h3 class="cc-bento-title">صف اقدامات فوری</h3>
          </div>
          <button type="button" class="cc-circle-btn is-sm" data-go-section="followups" aria-label="مشاهده همه پیگیری‌ها">
            <svg viewBox="0 0 20 20" fill="currentColor"><circle cx="5" cy="10" r="1.5"/><circle cx="10" cy="10" r="1.5"/><circle cx="15" cy="10" r="1.5"/></svg>
          </button>
        </div>

        ${
          pendingPaymentReq
            ? `
            <div class="cc-peach-action">
              <div class="cc-peach-main">
                <span class="cc-peach-icon" aria-hidden="true">
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 14 15 6M9 6h6v6"/></svg>
                </span>
                <div class="cc-peach-copy">
                  <strong>${esc(pendingPaymentReq.centerName)}</strong>
                  <span>تایید پرداخت پلن ${esc(getPlanMeta(pendingPaymentReq.planId).label)}</span>
                </div>
              </div>
              <div class="cc-peach-btns">
                ${
                  can('verify_payment')
                    ? `<button type="button" class="cc-action-check" data-verify-payment="${esc(pendingPaymentReq.id)}" title="تایید رسمی پرداخت" aria-label="تایید رسمی پرداخت">✓</button>`
                    : ''
                }
                <button type="button" class="cc-action-open" data-open-customer="${esc(pendingPaymentReq.customerId)}" title="باز کردن پرونده" aria-label="باز کردن پرونده">↗</button>
              </div>
            </div>`
            : featuredOverdue
              ? `
              <div class="cc-peach-action">
                <div class="cc-peach-main">
                  <span class="cc-peach-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M10 6v4.5l3 1.5"/><circle cx="10" cy="10" r="6.5"/></svg>
                  </span>
                  <div class="cc-peach-copy">
                    <strong>${esc(featuredOverdueCust?.centerName || 'مشتری')}</strong>
                    <span>پیگیری معوق · ${esc(formatPersianDateTime(featuredOverdue.scheduledAt))}</span>
                  </div>
                </div>
                <div class="cc-peach-btns">
                  <button type="button" class="cc-action-check" data-complete-fu="${esc(featuredOverdue.id)}" title="تکمیل پیگیری" aria-label="تکمیل پیگیری">✓</button>
                  <button type="button" class="cc-action-open" data-open-customer="${esc(featuredOverdue.customerId)}" data-open-call="1" title="ثبت تماس" aria-label="ثبت تماس">↗</button>
                </div>
              </div>`
              : ''
        }

        <div class="cc-activity-list">
          ${
            secondaryRows.length === 0
              ? `<div class="cc-empty-state" style="padding:20px 8px;"><strong>همه پیگیری‌های فوری رسیدگی شده‌اند</strong><span>مورد فوری در صف انتظار نیست.</span></div>`
              : secondaryRows
                  .map(
                    (row) => `
                    <div class="cc-activity-row">
                      <div class="cc-activity-left">
                        <span class="cc-bento-icon" aria-hidden="true">
                          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="7" r="3"/><path d="M4.5 16c.8-2.8 3-4.2 5.5-4.2s4.7 1.4 5.5 4.2"/></svg>
                        </span>
                        <div class="cc-activity-copy">
                          <strong>${esc(row.title)}</strong>
                          <span>${esc(row.subtitle)}</span>
                        </div>
                      </div>
                      <button type="button" class="cc-status is-${esc(row.tone)}" style="border:0; cursor:pointer;" data-open-customer="${esc(row.customerId)}">
                        ${esc(row.badge)}
                      </button>
                    </div>`
                  )
                  .join('')
          }
        </div>
      </article>
    </section>

    <!-- ROW 3: RECENT PURCHASE REQUESTS + TEAM & OPERATIONS SUMMARY -->
    <section class="cc-bento-lower" aria-label="آخرین درخواست‌های خرید و وضعیت تیم">
      <article class="cc-panel">
        <div class="cc-panel-head">
          <div class="cc-bento-title-wrap">
            <span class="cc-bento-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3.5" y="4.5" width="13" height="11" rx="2"/><path d="M3.5 8.5h13"/></svg>
            </span>
            <div>
              <h3>آخرین درخواست‌های خرید و مشاوره</h3>
              <p>دسترسی سریع به پرونده مشتری و ثبت اولین نتیجه تماس</p>
            </div>
          </div>
          <button type="button" class="cc-btn cc-btn-xs" data-go-section="requests">مشاهده همه</button>
        </div>

        <div class="cc-table-wrap">
          <table class="cc-table" style="min-width: 620px;">
            <thead>
              <tr>
                <th>مشتری و گیم‌نت</th>
                <th>پلن</th>
                <th>وضعیت فروش</th>
                <th>مسئول</th>
                <th>عملیات</th>
              </tr>
            </thead>
            <tbody>
              ${recentRequests
                .map((req) => {
                  const st = getSalesStatusMeta(req.salesStatus);
                  return `
                    <tr>
                      <td>
                        <span class="cc-cell-title">${esc(req.centerName)}</span>
                        <span class="cc-cell-sub">${esc(req.customerName)} · <span class="cc-mono cc-ltr">${esc(req.phone)}</span></span>
                      </td>
                      <td>${esc(getPlanMeta(req.planId).label)}</td>
                      <td><span class="cc-status is-${esc(st.tone)}">${esc(st.label)}</span></td>
                      <td>${esc(getStaffName(req.assignedTo))}</td>
                      <td>
                        <div class="cc-row-actions">
                          <button type="button" class="cc-btn cc-btn-xs" data-open-customer="${esc(req.customerId)}">پرونده</button>
                          <button type="button" class="cc-btn cc-btn-xs cc-btn-primary" data-open-customer="${esc(req.customerId)}" data-open-call="1">تماس</button>
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </article>

      <article class="cc-card cc-card-pad">
        <div class="cc-bento-head">
          <div class="cc-bento-title-wrap">
            <span class="cc-bento-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 10.5 16 4l-3.5 12-2.8-4.2L4 10.5Z"/></svg>
            </span>
            <h3 class="cc-bento-title">کارشناسان و وضعیت اشتراک‌ها</h3>
          </div>
          <button type="button" class="cc-bento-pill" data-go-section="analytics">گزارش‌ها</button>
        </div>

        <div class="cc-team-chips">
          ${ui.data.team
            .slice(0, 4)
            .map((m) => {
              const owned = ui.data.requests.filter((r) => r.assignedTo === m.id && r.salesStatus !== 'won' && r.salesStatus !== 'lost').length;
              return `
                <div class="cc-team-chip">
                  <span class="cc-team-avatar">${esc(initials(m.name))}</span>
                  <div class="cc-team-chip-meta">
                    <strong>${esc(m.name)}</strong>
                    <span>${esc(getRoleMeta(m.role).label)} · ${owned} پرونده فعال</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="cc-mini-kpi-pair">
          <button type="button" class="cc-mini-kpi-btn" data-go-section="subscriptions">
            <span>اشتراک فعال / انقضا</span>
            <strong class="cc-tabular">${kpis.activeSubscriptions} <small>/ ${kpis.expiringSubscriptions} تمدید</small></strong>
            <small>مدیریت پلن‌ها و پرداخت</small>
          </button>
          <button type="button" class="cc-mini-kpi-btn" data-go-section="support">
            <span>تیکت‌های باز پشتیبانی</span>
            <strong class="cc-tabular">${kpis.openTickets} <small>/ ${kpis.escalatedTickets} فوری</small></strong>
            <small>پاسخ‌گویی پس از فروش</small>
          </button>
        </div>
      </article>
    </section>
  `;
}

/* ==========================================================================
   SECTION 2 & 6: PURCHASE REQUESTS TABLE + INTERACTIVE KANBAN SALES PIPELINE
   ========================================================================== */
function renderRequestsSection() {
  const filtered = filterAndSortRequests(ui.data.requests, ui.requestFilters);
  const unassignedCount = ui.data.requests.filter(
    (r) => !r.assignedTo && r.salesStatus !== 'won' && r.salesStatus !== 'lost'
  ).length;

  return `
    <div class="cc-panel">
      <div class="cc-panel-head">
        <div>
          <h3>درخواست‌های خرید و مراحل فروش</h3>
          <p>${filtered.length} درخواست نمایش داده می‌شود · ${unassignedCount} مورد بدون کارشناس مسئول</p>
        </div>
        <div class="cc-filters">
          <div class="cc-seg" role="tablist" aria-label="نحوه نمایش درخواست‌ها">
            <button type="button" class="cc-seg-btn ${ui.requestsView === 'table' ? 'is-active' : ''}" data-req-view="table">نمای جدول</button>
            <button type="button" class="cc-seg-btn ${ui.requestsView === 'pipeline' ? 'is-active' : ''}" data-req-view="pipeline">نمای ستونی مراحل</button>
          </div>
          ${
            can('manage_requests')
              ? `<button type="button" class="cc-btn cc-btn-primary cc-btn-sm" data-action="open-new-request">+ ثبت درخواست خرید</button>`
              : ''
          }
        </div>
      </div>

      <div class="cc-toolbar">
        <div class="cc-filters">
          <input
            type="search"
            class="cc-input"
            style="width: 220px;"
            placeholder="جستجو در نام، گیم‌نت، تلفن..."
            value="${esc(ui.requestFilters.search)}"
            data-req-filter="search"
          >
          <select class="cc-select" style="width: 175px;" data-req-filter="status" aria-label="فیلتر وضعیت فروش">
            <option value="all">همه وضعیت‌های فروش</option>
            ${SALES_STATUSES.map(
              (st) => `<option value="${esc(st.id)}" ${ui.requestFilters.status === st.id ? 'selected' : ''}>${esc(st.label)}</option>`
            ).join('')}
          </select>
          <select class="cc-select" style="width: 140px;" data-req-filter="planId" aria-label="فیلتر پلن">
            <option value="all">همه پلن‌ها</option>
            ${Object.values(SUBSCRIPTION_PLANS)
              .map(
                (p) => `<option value="${esc(p.id)}" ${ui.requestFilters.planId === p.id ? 'selected' : ''}>پلن ${esc(p.label)}</option>`
              )
              .join('')}
          </select>
          <select class="cc-select" style="width: 165px;" data-req-filter="assignedTo" aria-label="فیلتر مسئول">
            <option value="all">همه کارشناسان</option>
            <option value="unassigned" ${ui.requestFilters.assignedTo === 'unassigned' ? 'selected' : ''}>بدون مسئول (${unassignedCount})</option>
            ${ui.data.team
              .map(
                (m) => `<option value="${esc(m.id)}" ${ui.requestFilters.assignedTo === m.id ? 'selected' : ''}>${esc(m.name)}</option>`
              )
              .join('')}
          </select>
        </div>

        <select class="cc-select" style="width: 165px;" data-req-filter="sortBy" aria-label="مرتب‌سازی">
          <option value="newest" ${ui.requestFilters.sortBy === 'newest' ? 'selected' : ''}>جدیدترین درخواست</option>
          <option value="oldest" ${ui.requestFilters.sortBy === 'oldest' ? 'selected' : ''}>قدیمی‌ترین درخواست</option>
          <option value="followup" ${ui.requestFilters.sortBy === 'followup' ? 'selected' : ''}>نزدیک‌ترین پیگیری</option>
          <option value="center" ${ui.requestFilters.sortBy === 'center' ? 'selected' : ''}>نام گیم‌نت</option>
        </select>
      </div>

      ${ui.requestsView === 'table' ? renderRequestsTable(filtered) : renderPipelineKanban(filtered)}
    </div>
  `;
}

function renderRequestsTable(rows) {
  if (rows.length === 0) {
    return `
      <div class="cc-empty-state">
        <strong>هیچ درخواست خریدی با این فیلترها یافت نشد</strong>
        <span>فیلترها را تغییر دهید یا یک درخواست خرید جدید ثبت کنید.</span>
      </div>
    `;
  }
  const canAssign = can('assign_owner');

  return `
    <div class="cc-table-wrap">
      <table class="cc-table">
        <thead>
          <tr>
            <th>گیم‌نت و مشتری</th>
            <th>تماس و ایمیل</th>
            <th>پلن و منبع</th>
            <th>وضعیت فروش</th>
            <th>کارشناس مسئول</th>
            <th>پیگیری بعدی</th>
            <th>تاریخ ثبت</th>
            <th>عملیات</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map((req) => {
              const st = getSalesStatusMeta(req.salesStatus);
              return `
                <tr>
                  <td>
                    <span class="cc-cell-title">${esc(req.centerName)}</span>
                    <span class="cc-cell-sub">${esc(req.customerName)} · ${esc(req.id)}</span>
                  </td>
                  <td>
                    <span class="cc-cell-title cc-mono cc-ltr">${esc(req.phone)}</span>
                    <span class="cc-cell-sub">${esc(req.email || 'ایمیل ثبت نشده')}</span>
                  </td>
                  <td>
                    <span class="cc-cell-title">پلن ${esc(getPlanMeta(req.planId).label)}</span>
                    <span class="cc-cell-sub">${esc(getRequestSourceLabel(req.source))}</span>
                  </td>
                  <td>
                    <span class="cc-status is-${esc(st.tone)}">${esc(st.label)}</span>
                    ${
                      req.salesStatus === 'awaiting_payment'
                        ? `<span class="cc-cell-sub">${req.paymentVerified ? 'پرداخت تاییدشده' : 'پرداخت تایید نشده'}</span>`
                        : ''
                    }
                  </td>
                  <td>
                    ${
                      canAssign
                        ? `<select class="cc-stage-select" data-assign-req="${esc(req.id)}" aria-label="انتخاب کارشناس">
                            <option value="">بدون کارشناس</option>
                            ${ui.data.team
                              .map(
                                (m) => `<option value="${esc(m.id)}" ${req.assignedTo === m.id ? 'selected' : ''}>${esc(m.name)}</option>`
                              )
                              .join('')}
                          </select>`
                        : esc(getStaffName(req.assignedTo))
                    }
                  </td>
                  <td class="cc-tabular">${esc(formatPersianDateTime(req.nextFollowUpAt, 'ندارد'))}</td>
                  <td class="cc-tabular">${esc(formatPersianDateTime(req.createdAt))}</td>
                  <td>
                    <div class="cc-row-actions">
                      <button type="button" class="cc-btn cc-btn-xs" data-open-customer="${esc(req.customerId)}">مشاهده پرونده</button>
                      <button type="button" class="cc-btn cc-btn-xs cc-btn-primary" data-open-customer="${esc(req.customerId)}" data-open-call="1">تماس</button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderPipelineKanban(rows) {
  const canMove = can('move_pipeline');
  return `
    <div class="cc-panel-pad">
      <div class="cc-kanban-board" id="ccKanbanBoard">
        ${PIPELINE_STAGES.map((stage) => {
          const cards = rows.filter(
            (r) => (r.pipelineStage || getSalesStatusMeta(r.salesStatus).pipelineStage) === stage.id
          );
          return `
            <div class="cc-kanban-col" data-kanban-stage="${esc(stage.id)}">
              <div class="cc-kanban-head">
                <strong>${esc(stage.label)}</strong>
                <span class="cc-status is-${esc(stage.tone)} cc-tabular">${cards.length}</span>
              </div>
              <div class="cc-kanban-body">
                ${
                  cards.length === 0
                    ? `<div class="cc-cell-sub" style="padding: 16px 6px; text-align: center;">درخواستی در این مرحله نیست</div>`
                    : cards
                        .map((req) => {
                          const st = getSalesStatusMeta(req.salesStatus);
                          return `
                            <article class="cc-deal-card" draggable="${canMove ? 'true' : 'false'}" data-drag-req="${esc(req.id)}">
                              <div class="cc-deal-title">${esc(req.centerName)}</div>
                              <div class="cc-meta-line">
                                <span>${esc(req.customerName)}</span>
                                <span aria-hidden="true">·</span>
                                <strong>پلن ${esc(getPlanMeta(req.planId).label)}</strong>
                              </div>
                              <div class="cc-meta-line">
                                <span>مسئول: ${esc(getStaffName(req.assignedTo))}</span>
                              </div>
                              <div class="cc-meta-line">
                                <span class="cc-status is-${esc(st.tone)}">${esc(st.label)}</span>
                                <span class="cc-tabular">${esc(formatPersianDateTime(req.nextFollowUpAt, 'بدون پیگیری'))}</span>
                              </div>
                              <div class="cc-deal-actions">
                                ${
                                  canMove
                                    ? `<select class="cc-stage-select" data-move-stage="${esc(req.id)}" aria-label="تغییر مرحله فروش">
                                        ${PIPELINE_STAGES.map(
                                          (s) =>
                                            `<option value="${esc(s.id)}" ${stage.id === s.id ? 'selected' : ''}>${esc(s.label)}</option>`
                                        ).join('')}
                                      </select>`
                                    : `<span class="cc-cell-sub">فقط مشاهده</span>`
                                }
                                <button type="button" class="cc-btn cc-btn-xs" data-open-customer="${esc(req.customerId)}">پرونده</button>
                              </div>
                            </article>
                          `;
                        })
                        .join('')
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

/* ==========================================================================
   SECTION 3 & 5: CUSTOMER CRM DIRECTORY + UNIFIED 6-TAB CUSTOMER PROFILE
   ========================================================================== */
function renderCustomersSection() {
  if (ui.selectedCustomerId) {
    const cust = ui.data.customers.find((c) => c.id === ui.selectedCustomerId);
    if (cust) return renderUnifiedCustomerProfile(cust);
    ui.selectedCustomerId = null;
  }

  const q = ui.customerSearch.trim().toLowerCase();
  const list = ui.data.customers.filter((c) => {
    if (!q) return true;
    return [c.name, c.centerName, c.phone, c.email, c.city].filter(Boolean).join(' ').toLowerCase().includes(q);
  });

  return `
    <div class="cc-panel">
      <div class="cc-panel-head">
        <div>
          <h3>فهرست مشتریان و گیم‌نت‌ها</h3>
          <p>${list.length} پرونده ثبت‌شده · روی هر مشتری کلیک کنید تا پرونده کامل و تاریخچه فعالیت‌ها باز شود</p>
        </div>
        <div class="cc-filters">
          <input
            type="search"
            class="cc-input"
            style="width: 240px;"
            placeholder="جستجوی نام، گیم‌نت، شهر یا تلفن..."
            value="${esc(ui.customerSearch)}"
            data-cust-search="1"
          >
          ${
            can('manage_requests')
              ? `<button type="button" class="cc-btn cc-btn-primary cc-btn-sm" data-action="open-new-request">+ ثبت مشتری / درخواست جدید</button>`
              : ''
          }
        </div>
      </div>

      <div class="cc-table-wrap">
        <table class="cc-table">
          <thead>
            <tr>
              <th>نام گیم‌نت و مدیر</th>
              <th>شماره تماس</th>
              <th>آخرین وضعیت فروش</th>
              <th>اشتراک</th>
              <th>تعداد تماس‌ها</th>
              <th>کارشناس مسئول</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map((cust) => {
                const req = ui.data.requests.find((r) => r.customerId === cust.id);
                const sub = ui.data.subscriptions.find((s) => s.customerId === cust.id);
                const salesSt = req ? getSalesStatusMeta(req.salesStatus) : null;
                const subSt = sub ? getSubscriptionStatusMeta(sub.status) : null;
                return `
                  <tr>
                    <td>
                      <span class="cc-cell-title">${esc(cust.centerName)}</span>
                      <span class="cc-cell-sub">${esc(cust.name)} ${cust.city ? `· ${esc(cust.city)}` : ''}</span>
                    </td>
                    <td class="cc-mono cc-ltr">${esc(cust.phone)}</td>
                    <td>${salesSt ? `<span class="cc-status is-${esc(salesSt.tone)}">${esc(salesSt.label)}</span>` : '—'}</td>
                    <td>${subSt ? `<span class="cc-status is-${esc(subSt.tone)}">${esc(getPlanMeta(sub.planId).label)} · ${esc(subSt.label)}</span>` : '—'}</td>
                    <td class="cc-tabular">${cust.contactAttempts || 0} تماس</td>
                    <td>${esc(getStaffName(cust.assignedTo || req?.assignedTo))}</td>
                    <td>
                      <div class="cc-row-actions">
                        <button type="button" class="cc-btn cc-btn-xs cc-btn-primary" data-open-customer="${esc(cust.id)}">مشاهده پرونده</button>
                        <button type="button" class="cc-btn cc-btn-xs" data-open-customer="${esc(cust.id)}" data-open-call="1">ثبت تماس</button>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderUnifiedCustomerProfile(cust) {
  const customerReqs = ui.data.requests.filter((r) => r.customerId === cust.id);
  const primaryReq = customerReqs[0] || null;
  const customerCalls = ui.data.calls.filter((c) => c.customerId === cust.id);
  const customerFollowUps = ui.data.followUps.filter((f) => f.customerId === cust.id);
  const customerSubs = ui.data.subscriptions.filter((s) => s.customerId === cust.id);
  const customerTickets = ui.data.tickets.filter((t) => t.customerId === cust.id);
  const timeline = buildCustomerTimeline(cust.id, ui.data);

  const nextPendingFu = customerFollowUps
    .filter((f) => f.status !== 'completed')
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))[0];

  const dialable = sanitizePhoneForDialer(cust.phone);
  const responsibleId = primaryReq?.assignedTo || cust.assignedTo;
  const salesSt = primaryReq ? getSalesStatusMeta(primaryReq.salesStatus) : null;
  const tenant = (ui.data.tenants || []).find((t) => t.customerId === cust.id) || null;

  const tabs = [
    { id: 'overview', label: 'نمای کلی' },
    { id: 'calls', label: `سوابق تماس (${customerCalls.length})` },
    { id: 'opportunities', label: `درخواست‌های فروش (${customerReqs.length})` },
    { id: 'subscriptions', label: `اشتراک‌ها (${customerSubs.length})` },
    { id: 'tickets', label: `تیکت‌های پشتیبانی (${customerTickets.length})` },
    { id: 'notes', label: `یادداشت‌ها و فعالیت‌ها (${timeline.length})` },
  ];

  return `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
      <button type="button" class="cc-btn cc-btn-sm" data-close-customer="1">→ بازگشت به فهرست مشتریان</button>
      <div class="cc-meta-line">
        <strong>${esc(cust.centerName)}</strong>
        <span aria-hidden="true">·</span>
        <span>${esc(cust.name)}</span>
        ${salesSt ? `<span class="cc-status is-${esc(salesSt.tone)}">${esc(salesSt.label)}</span>` : ''}
      </div>
    </div>

    <div class="cc-profile-shell">
      <!-- Prominent Contact & Call Management Panel -->
      <aside class="cc-contact-card">
        <div class="cc-customer-brand-row">
          ${
            isSafeLogoDataUrl(cust.logoDataUrl)
              ? `<img src="${esc(cust.logoDataUrl)}" alt="لوگوی ${esc(cust.centerName)}" class="cc-customer-logo" width="48" height="48" referrerPolicy="no-referrer">`
              : ''
          }
          <div>
            <h3 style="margin:0 0 2px; font-size:16px; font-weight:800;">${esc(cust.centerName)}</h3>
            <div class="cc-meta-line">
              <span>رابط: ${esc(cust.name)}</span>
              ${cust.city ? `<span aria-hidden="true">·</span><span>${esc(cust.city)}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="cc-phone-hero">
          <span class="cc-cell-sub">شماره تماس مستقیم مشتری</span>
          <div class="cc-phone-number cc-mono cc-ltr">${esc(cust.phone)}</div>
          ${
            dialable
              ? `<a href="tel:${esc(dialable)}" class="cc-btn cc-btn-primary cc-btn-full" data-dial-clicked="1">شماره‌گیری تماس</a>`
              : `<button type="button" class="cc-btn cc-btn-full" disabled>شماره تماس معتبر نیست</button>`
          }
          <p class="cc-contact-disclaimer">
            پس از پایان مکالمه، نتیجه تماس را از بخش «ثبت نتیجه تماس» ذخیره کنید.
          </p>
        </div>

        <div class="cc-kv-list">
          <div class="cc-kv-row"><span>تجهیزات سالن</span><strong>${esc(cust.stationCount || 'ثبت نشده')}</strong></div>
          ${
            cust.contactChannel && cust.contactChannel !== 'phone'
              ? `<div class="cc-kv-row"><span>روش ترجیحی ارتباط</span><strong>${esc(cust.contactChannel === 'telegram' ? 'تلگرام' : cust.contactChannel === 'whatsapp' ? 'واتساپ' : 'تماس تلفنی')}</strong></div>`
              : ''
          }
          ${
            Array.isArray(cust.requestedFeatures) && cust.requestedFeatures.length
              ? `<div class="cc-kv-row"><span>امکانات درخواستی</span><strong>${esc(cust.requestedFeatures.join('، '))}</strong></div>`
              : ''
          }
          <div class="cc-kv-row"><span>ایمیل</span><strong class="cc-ltr">${esc(cust.email || 'ثبت نشده')}</strong></div>
          <div class="cc-kv-row"><span>آخرین تماس</span><strong class="cc-tabular">${esc(formatPersianDateTime(cust.lastContactAt, 'هنوز تماس گرفته نشده'))}</strong></div>
          <div class="cc-kv-row"><span>تعداد تماس‌ها</span><strong class="cc-tabular">${cust.contactAttempts || 0} بار</strong></div>
          <div class="cc-kv-row"><span>پیگیری بعدی</span><strong class="cc-tabular">${esc(formatPersianDateTime(nextPendingFu?.scheduledAt || primaryReq?.nextFollowUpAt, 'زمان‌بندی نشده'))}</strong></div>
          <div class="cc-kv-row"><span>کارشناس مسئول</span><strong>${esc(getStaffName(responsibleId))}</strong></div>
        </div>

        ${
          tenant
            ? `
              <div class="cc-tenant-box">
                <div class="cc-tenant-box-head">
                  <strong>پنل اختصاصی گیم‌نت</strong>
                  <span class="cc-status is-${tenant.isActive ? 'success' : 'warning'}">${tenant.isActive ? 'فعال' : 'غیرفعال'}</span>
                </div>
                <div class="cc-kv-list" style="gap:7px;">
                  <div class="cc-kv-row"><span>نشانی اختصاصی</span><strong class="cc-mono cc-ltr">${esc(tenant.panelUrl)}</strong></div>
                  <div class="cc-kv-row"><span>نام کاربری مدیر</span><strong class="cc-mono cc-ltr">${esc(tenant.username)}</strong></div>
                  <div class="cc-kv-row"><span>پلن فعال پنل</span><strong>${esc(tenant.planLabel)}</strong></div>
                </div>
                <div class="cc-tenant-box-actions">
                  <a href="${esc(tenant.panelUrl)}" target="_blank" rel="noopener noreferrer" class="cc-btn cc-btn-xs cc-btn-primary">ورود به پنل</a>
                  ${
                    can('manage_subscriptions')
                      ? `<button type="button" class="cc-btn cc-btn-xs" data-reset-tenant-pw="${esc(tenant.id)}">تولید رمز جدید</button>`
                      : ''
                  }
                </div>
              </div>
            `
            : ''
        }

        <div class="cc-action-stack">
          <button type="button" class="cc-btn cc-btn-primary is-span-2" data-toggle-inline-call="1">
            ${ui.showInlineCallForm ? 'بستن فرم ثبت نتیجه تماس' : 'ثبت نتیجه تماس'}
          </button>
          <button type="button" class="cc-btn cc-btn-sm" data-open-schedule-fu="${esc(cust.id)}">زمان‌بندی پیگیری</button>
          <button type="button" class="cc-btn cc-btn-sm" data-jump-tab="notes">یادداشت داخلی</button>
          ${
            primaryReq && can('move_pipeline')
              ? `
                <div class="cc-field is-span-2" style="margin-top:4px;">
                  <label for="ccProfileStatusSelect">تغییر سریع وضعیت فروش</label>
                  <select id="ccProfileStatusSelect" class="cc-select" data-profile-status-req="${esc(primaryReq.id)}">
                    ${SALES_STATUSES.map(
                      (s) => `<option value="${esc(s.id)}" ${primaryReq.salesStatus === s.id ? 'selected' : ''}>${esc(s.label)}</option>`
                    ).join('')}
                  </select>
                </div>`
              : ''
          }
          ${
            primaryReq && can('assign_owner')
              ? `
                <div class="cc-field is-span-2">
                  <label for="ccProfileAssignSelect">تغییر کارشناس مسئول</label>
                  <select id="ccProfileAssignSelect" class="cc-select" data-assign-req="${esc(primaryReq.id)}">
                    <option value="">بدون کارشناس</option>
                    ${ui.data.team
                      .map(
                        (m) => `<option value="${esc(m.id)}" ${primaryReq.assignedTo === m.id ? 'selected' : ''}>${esc(m.name)}</option>`
                      )
                      .join('')}
                  </select>
                </div>`
              : ''
          }
        </div>
      </aside>

      <!-- Main Unified Profile Panel -->
      <div style="display:flex; flex-direction:column; gap:16px; min-width:0;">
        ${ui.showInlineCallForm ? renderInlineCallResultForm(cust, primaryReq) : ''}

        <section class="cc-panel">
          <div class="cc-tabs" role="tablist">
            ${tabs
              .map(
                (t) => `
                  <button type="button" role="tab" aria-selected="${ui.customerTab === t.id}" class="cc-tab-btn ${ui.customerTab === t.id ? 'is-active' : ''}" data-profile-tab="${esc(t.id)}">
                    ${esc(t.label)}
                  </button>
                `
              )
              .join('')}
          </div>

          <div class="cc-panel-pad">
            ${renderCustomerTabBody(cust, {
              primaryReq,
              customerReqs,
              customerCalls,
              customerFollowUps,
              customerSubs,
              customerTickets,
              timeline,
            })}
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderInlineCallResultForm(cust, primaryReq) {
  const defaultNext = toLocalInputDateTime(new Date(Date.now() + 24 * 3600 * 1000).toISOString());
  return `
    <section class="cc-panel" id="ccInlineCallPanel">
      <div class="cc-panel-head">
        <div>
          <h3>ثبت نتیجه تماس با ${esc(cust.name)} (${esc(cust.centerName)})</h3>
          <p>پس از ذخیره، سوابق تماس، تعداد تماس‌ها، تاریخچه فعالیت‌ها و پیگیری بعدی به‌روزرسانی می‌شود.</p>
        </div>
      </div>
      <div class="cc-panel-pad">
        <form class="cc-form" id="ccCallResultForm" data-call-customer="${esc(cust.id)}" data-call-req="${esc(primaryReq?.id || '')}">
          <div class="cc-form-grid">
            <div class="cc-field">
              <label for="ccCallOutcome">نتیجه تماس *</label>
              <select id="ccCallOutcome" name="outcome" class="cc-select" required>
                ${CALL_OUTCOMES.map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('')}
              </select>
            </div>
            <div class="cc-field">
              <label for="ccCallAt">تاریخ و ساعت تماس *</label>
              <input id="ccCallAt" name="calledAt" type="datetime-local" class="cc-input cc-ltr" value="${esc(toLocalInputDateTime())}" required>
            </div>
            <div class="cc-field">
              <label for="ccCallRep">کارشناس تماس‌گیرنده</label>
              <select id="ccCallRep" name="repId" class="cc-select">
                ${ui.data.team
                  .map(
                    (m) =>
                      `<option value="${esc(m.id)}" ${m.id === ui.data.currentUser.id ? 'selected' : ''}>${esc(m.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="cc-field">
              <label for="ccCallNextFollowUp">زمان پیگیری بعدی (اختیاری)</label>
              <input id="ccCallNextFollowUp" name="nextFollowUpAt" type="datetime-local" class="cc-input cc-ltr" value="${esc(defaultNext)}">
            </div>
            <div class="cc-field is-full">
              <label for="ccCallSummary">خلاصه مکالمه *</label>
              <textarea id="ccCallSummary" name="summary" class="cc-textarea" placeholder="موارد مطرح‌شده در تماس، واکنش مشتری و نکات کلیدی..." required></textarea>
            </div>
            <div class="cc-field">
              <label for="ccCallRequirements">نیازها و ویژگی‌های مورد نظر مشتری</label>
              <input id="ccCallRequirements" name="requirements" type="text" class="cc-input" placeholder="مثلاً تعداد ایستگاه، بوفه، تورنومنت بین گیم‌نتی">
            </div>
            <div class="cc-field">
              <label for="ccCallNextAction">اقدام بعدی پیشنهادی</label>
              <input id="ccCallNextAction" name="nextAction" type="text" class="cc-input" placeholder="مثلاً ارسال فایل مقایسه پلن طلایی و ویژه">
            </div>
          </div>
          <p class="cc-form-error" id="ccCallFormError"></p>
          <div class="cc-form-actions">
            <button type="button" class="cc-btn cc-btn-sm" data-toggle-inline-call="1">انصراف</button>
            <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">ذخیره نتیجه تماس</button>
          </div>
        </form>
      </div>
    </section>
  `;
}

function renderCustomerTabBody(cust, ctx) {
  if (ui.customerTab === 'overview') {
    const latestReq = ctx.primaryReq;
    return `
      <div style="display:flex; flex-direction:column; gap:18px;">
        ${
          latestReq
            ? `
            <div class="cc-kv-list">
              <div class="cc-kv-row"><span>درخواست فعال</span><strong>${esc(latestReq.id)} · پلن ${esc(getPlanMeta(latestReq.planId).label)}</strong></div>
              <div class="cc-kv-row"><span>منبع آشنایی</span><strong>${esc(getRequestSourceLabel(latestReq.source))}</strong></div>
              <div class="cc-kv-row"><span>یادداشت درخواست</span><strong>${esc(latestReq.internalNotes || '—')}</strong></div>
            </div>`
            : ''
        }
        <div>
          <h4 style="margin:0 0 8px; font-size:14px; font-weight:800;">تاریخچه فعالیت‌های مشتری</h4>
          ${renderTimelineList(ctx.timeline)}
        </div>
      </div>
    `;
  }

  if (ui.customerTab === 'calls') {
    if (ctx.customerCalls.length === 0) {
      return `
        <div class="cc-empty-state">
          <strong>هنوز تماسی برای این مشتری ثبت نشده است</strong>
          <button type="button" class="cc-btn cc-btn-primary cc-btn-sm" data-toggle-inline-call="1">ثبت اولین نتیجه تماس</button>
        </div>
      `;
    }
    return `
      <div class="cc-timeline">
        ${ctx.customerCalls
          .map((call) => {
            const outcome = getCallOutcomeMeta(call.outcome);
            return `
              <div class="cc-timeline-item is-${esc(outcome.tone)}">
                <div class="cc-timeline-top">
                  <div class="cc-meta-line">
                    <span class="cc-status is-${esc(outcome.tone)}">${esc(outcome.label)}</span>
                    <strong>${esc(getStaffName(call.repId))}</strong>
                  </div>
                  <span class="cc-cell-sub cc-tabular">${esc(formatPersianDateTime(call.calledAt))}</span>
                </div>
                <p class="cc-timeline-detail">${esc(call.summary)}</p>
                ${
                  call.requirements || call.nextAction
                    ? `<div class="cc-meta-line">
                        ${call.requirements ? `<span>نیاز مشتری: ${esc(call.requirements)}</span>` : ''}
                        ${call.nextAction ? `<span>· اقدام بعدی: ${esc(call.nextAction)}</span>` : ''}
                      </div>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  if (ui.customerTab === 'opportunities') {
    if (ctx.customerReqs.length === 0) {
      return `<div class="cc-empty-state"><strong>درخواست فروشی ثبت نشده است</strong></div>`;
    }
    return `
      <div style="display:flex; flex-direction:column; gap:12px;">
        ${ctx.customerReqs
          .map((req) => {
            const st = getSalesStatusMeta(req.salesStatus);
            const stage = getPipelineStageMeta(req.pipelineStage || st.pipelineStage);
            return `
              <div class="cc-list-row" style="border:1px solid var(--cc-border); border-radius:var(--cc-radius-md);">
                <div class="cc-list-main">
                  <strong>${esc(req.id)} · پلن ${esc(getPlanMeta(req.planId).label)}</strong>
                  <div class="cc-meta-line">
                    <span class="cc-status is-${esc(st.tone)}">${esc(st.label)}</span>
                    <span>مرحله فروش: ${esc(stage.label)}</span>
                    <span>· پرداخت: ${req.paymentVerified ? 'تاییدشده' : 'تایید نشده'}</span>
                  </div>
                  ${req.lossReason ? `<span class="cc-cell-sub">دلیل بسته شدن: ${esc(req.lossReason)}</span>` : ''}
                </div>
                <div class="cc-row-actions">
                  ${
                    can('verify_payment') && !req.paymentVerified && req.salesStatus !== 'lost'
                      ? `<button type="button" class="cc-btn cc-btn-xs cc-btn-success" data-verify-payment="${esc(req.id)}">تایید رسمی پرداخت</button>`
                      : ''
                  }
                  ${
                    can('move_pipeline')
                      ? `<select class="cc-stage-select" data-move-stage="${esc(req.id)}" aria-label="تغییر مرحله">
                          ${PIPELINE_STAGES.map(
                            (s) => `<option value="${esc(s.id)}" ${stage.id === s.id ? 'selected' : ''}>${esc(s.label)}</option>`
                          ).join('')}
                        </select>`
                      : ''
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  if (ui.customerTab === 'subscriptions') {
    if (ctx.customerSubs.length === 0) {
      return `<div class="cc-empty-state"><strong>اشتراکی برای این مشتری ثبت نشده است</strong></div>`;
    }
    return `
      <div style="display:flex; flex-direction:column; gap:12px;">
        ${ctx.customerSubs
          .map((sub) => {
            const plan = getPlanMeta(sub.planId);
            const st = getSubscriptionStatusMeta(sub.status);
            const pay = getPaymentStatusMeta(sub.paymentStatus);
            return `
              <div class="cc-list-row" style="border:1px solid var(--cc-border); border-radius:var(--cc-radius-md); align-items:flex-start;">
                <div class="cc-list-main">
                  <strong>${esc(sub.id)} · پلن ${esc(plan.label)}</strong>
                  <div class="cc-meta-line">
                    <span class="cc-status is-${esc(st.tone)}">${esc(st.label)}</span>
                    <span class="cc-status is-${esc(pay.tone)}">${esc(pay.label)}</span>
                  </div>
                  <span class="cc-cell-sub">شروع: ${esc(sub.startDateLabel)} · انقضا: ${esc(sub.expirationDateLabel)}</span>
                  <span class="cc-cell-sub">تمدید: ${esc(sub.renewalStatus)}</span>
                </div>
                ${
                  can('verify_payment')
                    ? `<button type="button" class="cc-btn cc-btn-xs" data-edit-sub="${esc(sub.id)}">ویرایش وضعیت</button>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  if (ui.customerTab === 'tickets') {
    return `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong>تیکت‌های پشتیبانی مرتبط با این مشتری</strong>
          ${
            can('manage_tickets')
              ? `<button type="button" class="cc-btn cc-btn-sm cc-btn-primary" data-new-ticket-cust="${esc(cust.id)}">+ ثبت تیکت پشتیبانی</button>`
              : ''
          }
        </div>
        ${
          ctx.customerTickets.length === 0
            ? `<div class="cc-empty-state"><strong>تیکت پشتیبانی ثبت نشده است</strong></div>`
            : ctx.customerTickets
                .map((t) => {
                  const st = getSupportStatusMeta(t.status);
                  const pr = getSupportPriorityMeta(t.priority);
                  return `
                    <div class="cc-list-row" style="border:1px solid var(--cc-border); border-radius:var(--cc-radius-md);">
                      <div class="cc-list-main">
                        <strong>${esc(t.subject)}</strong>
                        <div class="cc-meta-line">
                          <span class="cc-mono">${esc(t.id)}</span>
                          <span class="cc-status is-${esc(st.tone)}">${esc(st.label)}</span>
                          <span class="cc-status is-${esc(pr.tone)}">اولویت ${esc(pr.label)}</span>
                          <span>مسئول: ${esc(getStaffName(t.assignedTo))}</span>
                        </div>
                      </div>
                      <button type="button" class="cc-btn cc-btn-xs" data-open-ticket="${esc(t.id)}">باز کردن در پشتیبانی</button>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    `;
  }

  // Tab 6: Notes & Activities
  return `
    <div style="display:flex; flex-direction:column; gap:18px;">
      <form class="cc-form" id="ccInternalNoteForm" data-note-customer="${esc(cust.id)}">
        <div class="cc-field">
          <label for="ccNoteBody">افزودن یادداشت داخلی جدید برای تیم</label>
          <textarea id="ccNoteBody" name="note" class="cc-textarea" placeholder="نکات داخلی مذاکره، شرایط ویژه مجموعه یا هماهنگی با تیم پشتیبانی..." required></textarea>
        </div>
        <div style="display:flex; justify-content:flex-end;">
          <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">ثبت یادداشت</button>
        </div>
      </form>
      ${renderTimelineList(ctx.timeline)}
    </div>
  `;
}

function renderTimelineList(events) {
  if (!events.length) {
    return `<div class="cc-empty-state"><strong>هنوز فعالیتی ثبت نشده است</strong></div>`;
  }
  return `
    <div class="cc-timeline">
      ${events
        .map(
          (ev) => `
            <div class="cc-timeline-item is-${esc(ev.tone || 'neutral')}">
              <div class="cc-timeline-top">
                <strong>${esc(ev.title)}</strong>
                <span class="cc-cell-sub cc-tabular">${esc(formatPersianDateTime(ev.at))} · ${esc(ev.actor)}</span>
              </div>
              ${ev.detail ? `<p class="cc-timeline-detail">${esc(ev.detail)}</p>` : ''}
            </div>
          `
        )
        .join('')}
    </div>
  `;
}

/* ==========================================================================
   SECTION 4: CALLS & FOLLOW-UPS DASHBOARD (تماس‌ها و پیگیری‌ها)
   ========================================================================== */
function renderFollowUpsSection() {
  const buckets = { overdue: [], today: [], upcoming: [], completed: [] };
  for (const fu of ui.data.followUps) {
    buckets[categorizeFollowUp(fu)].push(fu);
  }
  Object.keys(buckets).forEach((k) => {
    buckets[k].sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
  });

  const activeItems = buckets[ui.followUpBucket] || [];
  const awaitingFirst = ui.data.requests.filter(
    (r) => (r.salesStatus === 'new_request' || r.salesStatus === 'assigned') && Number(r.contactAttempts || 0) === 0
  );

  return `
    ${
      buckets.overdue.length > 0
        ? `
        <div class="cc-alert-box">
          <span>هشدار: ${buckets.overdue.length} پیگیری معوق در انتظار تماس است. برای حفظ مشتریان، ابتدا موارد معوق را پیگیری کنید.</span>
          <button type="button" class="cc-btn cc-btn-danger cc-btn-sm" data-fu-bucket="overdue">نمایش معوق‌ها</button>
        </div>`
        : ''
    }

    <!-- Daily Priority Calls -->
    <div class="cc-panel">
      <div class="cc-panel-head">
        <div>
          <h3>اولویت‌های تماس امروز</h3>
          <p>مشتریانی که هنوز اولین تماس با آن‌ها گرفته نشده یا نیاز به پیگیری فوری دارند</p>
        </div>
        <div class="cc-meta-line">
          <span>معوق: <strong class="cc-tabular">${buckets.overdue.length}</strong></span>
          <span aria-hidden="true">·</span>
          <span>امروز: <strong class="cc-tabular">${buckets.today.length}</strong></span>
          <span aria-hidden="true">·</span>
          <span>بدون تماس اولیه: <strong class="cc-tabular">${awaitingFirst.length}</strong></span>
        </div>
      </div>
      ${
        awaitingFirst.length > 0
          ? awaitingFirst
              .map(
                (req) => `
                <div class="cc-list-row">
                  <div class="cc-list-main">
                    <strong>${esc(req.centerName)} (${esc(req.customerName)})</strong>
                    <div class="cc-meta-line">
                      <span class="cc-status is-warning">در انتظار اولین تماس</span>
                      <span>پلن ${esc(getPlanMeta(req.planId).label)}</span>
                      <span class="cc-mono cc-ltr">${esc(req.phone)}</span>
                    </div>
                  </div>
                  <div class="cc-row-actions">
                    <button type="button" class="cc-btn cc-btn-xs cc-btn-primary" data-open-customer="${esc(req.customerId)}" data-open-call="1">تماس و ثبت نتیجه</button>
                  </div>
                </div>`
              )
              .join('')
          : `<div class="cc-panel-pad cc-cell-sub">با تمام درخواست‌های خرید ثبت‌شده حداقل یک تماس برقرار شده است.</div>`
      }
    </div>

    <!-- Categorized Follow-ups Panel -->
    <section class="cc-panel">
      <div class="cc-panel-head">
        <div class="cc-seg" role="tablist">
          <button type="button" class="cc-seg-btn ${ui.followUpBucket === 'overdue' ? 'is-active' : ''}" data-fu-bucket="overdue">معوق (${buckets.overdue.length})</button>
          <button type="button" class="cc-seg-btn ${ui.followUpBucket === 'today' ? 'is-active' : ''}" data-fu-bucket="today">امروز (${buckets.today.length})</button>
          <button type="button" class="cc-seg-btn ${ui.followUpBucket === 'upcoming' ? 'is-active' : ''}" data-fu-bucket="upcoming">آینده (${buckets.upcoming.length})</button>
          <button type="button" class="cc-seg-btn ${ui.followUpBucket === 'completed' ? 'is-active' : ''}" data-fu-bucket="completed">انجام‌شده (${buckets.completed.length})</button>
        </div>
        <button type="button" class="cc-btn cc-btn-primary cc-btn-sm" data-open-schedule-fu="">+ زمان‌بندی پیگیری جدید</button>
      </div>

      ${
        activeItems.length === 0
          ? `<div class="cc-empty-state"><strong>موردی در این دسته وجود ندارد</strong><span>می‌توانید دسته‌بندی دیگری را انتخاب کنید یا پیگیری جدیدی زمان‌بندی نمایید.</span></div>`
          : `
            <div class="cc-table-wrap">
              <table class="cc-table">
                <thead>
                  <tr>
                    <th>مشتری و گیم‌نت</th>
                    <th>پلن مورد نظر</th>
                    <th>زمان پیگیری</th>
                    <th>مسئول</th>
                    <th>نتیجه تماس قبلی</th>
                    <th>وضعیت فروش</th>
                    <th>عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  ${activeItems
                    .map((fu) => {
                      const cust = ui.data.customers.find((c) => c.id === fu.customerId);
                      const req = ui.data.requests.find((r) => r.id === fu.requestId || r.customerId === fu.customerId);
                      const salesSt = getSalesStatusMeta(req?.salesStatus || fu.salesStatus);
                      const prevOutcome = fu.previousOutcome ? getCallOutcomeMeta(fu.previousOutcome) : null;
                      return `
                        <tr>
                          <td>
                            <span class="cc-cell-title">${esc(cust?.centerName || 'مجموعه')}</span>
                            <span class="cc-cell-sub">${esc(cust?.name || '')} · ${esc(fu.note || '')}</span>
                          </td>
                          <td>پلن ${esc(getPlanMeta(fu.planId).label)}</td>
                          <td class="cc-tabular">${esc(formatPersianDateTime(fu.scheduledAt))}</td>
                          <td>
                            ${
                              can('assign_owner')
                                ? `<select class="cc-stage-select" data-reassign-fu="${esc(fu.id)}" aria-label="تغییر مسئول پیگیری">
                                    <option value="">بدون کارشناس</option>
                                    ${ui.data.team
                                      .map(
                                        (m) => `<option value="${esc(m.id)}" ${fu.assignedTo === m.id ? 'selected' : ''}>${esc(m.name)}</option>`
                                      )
                                      .join('')}
                                  </select>`
                                : esc(getStaffName(fu.assignedTo))
                            }
                          </td>
                          <td>${prevOutcome ? `<span class="cc-status is-${esc(prevOutcome.tone)}">${esc(prevOutcome.label)}</span>` : 'اولین تماس'}</td>
                          <td><span class="cc-status is-${esc(salesSt.tone)}">${esc(salesSt.label)}</span></td>
                          <td>
                            <div class="cc-row-actions">
                              ${
                                fu.status !== 'completed'
                                  ? `<button type="button" class="cc-btn cc-btn-xs cc-btn-success" data-complete-fu="${esc(fu.id)}">تکمیل</button>`
                                  : ''
                              }
                              <button type="button" class="cc-btn cc-btn-xs" data-reschedule-fu="${esc(fu.id)}">تغییر زمان</button>
                              <button type="button" class="cc-btn cc-btn-xs cc-btn-primary" data-open-customer="${esc(fu.customerId)}" data-open-call="1">ثبت تماس</button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
      }
    </section>
  `;
}

/* ==========================================================================
   SECTION 7: SUBSCRIPTION MANAGEMENT (اشتراک‌ها)
   ========================================================================== */
function renderSubscriptionsSection() {
  const subs = ui.data.subscriptions.filter(
    (s) => ui.subscriptionFilter === 'all' || s.status === ui.subscriptionFilter
  );

  return `
    <!-- 4 Official Plans Reference (No Invented Prices) -->
    <section class="cc-plans-grid" aria-label="پلن‌های رسمی نرم‌افزار">
      ${Object.values(SUBSCRIPTION_PLANS)
        .map((plan) => {
          const activeCount = ui.data.subscriptions.filter(
            (s) => s.planId === plan.id && (s.status === 'active' || s.status === 'expiring')
          ).length;
          return `
            <div class="cc-plan-card ${plan.id === 'ultimate' ? 'is-ultimate' : ''}">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <h4>پلن ${esc(plan.label)}</h4>
                <span class="cc-status is-${plan.id === 'ultimate' ? 'accent' : 'neutral'} cc-tabular">${activeCount} اشتراک فعال</span>
              </div>
              <div class="cc-meta-line">
                <span>تعرفه: ${esc(plan.pricePlaceholder)}</span>
              </div>
              <ul class="cc-plan-caps">
                ${plan.capabilities.map((c) => `<li>• ${esc(c)}</li>`).join('')}
              </ul>
            </div>
          `;
        })
        .join('')}
    </section>

    <section class="cc-panel">
      <div class="cc-panel-head">
        <div>
          <h3>وضعیت اشتراک‌ها و پرداخت‌ها</h3>
          <p>پیگیری کامل اشتراک‌ها از درخواست اولیه تا فعال‌سازی، تمدید و تسویه مالی</p>
        </div>
        <div class="cc-seg" role="tablist">
          <button type="button" class="cc-seg-btn ${ui.subscriptionFilter === 'all' ? 'is-active' : ''}" data-sub-filter="all">همه (${ui.data.subscriptions.length})</button>
          ${SUBSCRIPTION_STATUSES.map((st) => {
            const c = ui.data.subscriptions.filter((s) => s.status === st.id).length;
            return `<button type="button" class="cc-seg-btn ${ui.subscriptionFilter === st.id ? 'is-active' : ''}" data-sub-filter="${esc(st.id)}">${esc(st.label)} (${c})</button>`;
          }).join('')}
        </div>
      </div>

      ${
        subs.length === 0
          ? `<div class="cc-empty-state"><strong>اشتراکی با این وضعیت ثبت نشده است</strong></div>`
          : `
            <div class="cc-table-wrap">
              <table class="cc-table">
                <thead>
                  <tr>
                    <th>گیم‌نت</th>
                    <th>پلن انتخابی</th>
                    <th>وضعیت اشتراک</th>
                    <th>وضعیت پرداخت</th>
                    <th>پنل اختصاصی</th>
                    <th>تاریخ شروع / انقضا</th>
                    <th>عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  ${subs
                    .map((sub) => {
                      const plan = getPlanMeta(sub.planId);
                      const st = getSubscriptionStatusMeta(sub.status);
                      const pay = getPaymentStatusMeta(sub.paymentStatus);
                      const tenant =
                        (ui.data.tenants || []).find((t) => t.subscriptionId === sub.id || t.customerId === sub.customerId) ||
                        null;
                      return `
                        <tr>
                          <td>
                            <span class="cc-cell-title">${esc(sub.centerName)}</span>
                            <span class="cc-cell-sub cc-mono">${esc(sub.id)}</span>
                          </td>
                          <td><strong>پلن ${esc(plan.label)}</strong></td>
                          <td><span class="cc-status is-${esc(st.tone)}">${esc(st.label)}</span></td>
                          <td><span class="cc-status is-${esc(pay.tone)}">${esc(pay.label)}</span></td>
                          <td>
                            ${
                              tenant
                                ? `
                                  <a href="${esc(tenant.panelUrl)}" target="_blank" rel="noopener noreferrer" class="cc-tenant-link cc-mono cc-ltr">${esc(tenant.panelUrl)}</a>
                                  <span class="cc-cell-sub cc-mono cc-ltr">@${esc(tenant.username)}</span>
                                `
                                : `<span class="cc-cell-sub">با فعال‌سازی ساخته می‌شود</span>`
                            }
                          </td>
                          <td>
                            <span class="cc-cell-title">${esc(sub.startDateLabel)}</span>
                            <span class="cc-cell-sub">${esc(sub.expirationDateLabel)}</span>
                          </td>
                          <td>
                            <div class="cc-row-actions">
                              <button type="button" class="cc-btn cc-btn-xs" data-open-customer="${esc(sub.customerId)}">پرونده</button>
                              ${
                                can('verify_payment')
                                  ? `<button type="button" class="cc-btn cc-btn-xs cc-btn-primary" data-edit-sub="${esc(sub.id)}">مدیریت</button>`
                                  : ''
                              }
                              ${
                                tenant && can('manage_subscriptions')
                                  ? `<button type="button" class="cc-btn cc-btn-xs" data-reset-tenant-pw="${esc(tenant.id)}">رمز جدید</button>`
                                  : ''
                              }
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
      }
    </section>
  `;
}

/* ==========================================================================
   SECTION 8: AFTER-SALES SUPPORT CENTER (مرکز پشتیبانی)
   ========================================================================== */
function renderSupportSection() {
  const q = ui.ticketSearch.trim().toLowerCase();
  const sortedTickets = [...ui.data.tickets].sort(
    (a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0)
  );
  const needsReplyTotal = sortedTickets.filter((t) => doesTicketNeedSupportAttention(t)).length;

  const filtered = sortedTickets.filter((t) => {
    if (ui.ticketStatusFilter === 'needs_reply') {
      if (!doesTicketNeedSupportAttention(t)) return false;
    } else if (ui.ticketStatusFilter !== 'all' && t.status !== ui.ticketStatusFilter) {
      return false;
    }
    if (q) {
      const hay = [t.id, t.subject, t.centerName, t.category].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!ui.selectedTicketId || !filtered.some((t) => t.id === ui.selectedTicketId)) {
    ui.selectedTicketId = filtered[0]?.id || null;
  }
  const activeTicket = ui.data.tickets.find((t) => t.id === ui.selectedTicketId) || null;
  const linkedCustomer = activeTicket ? ui.data.customers.find((c) => c.id === activeTicket.customerId) : null;
  const linkedSub = activeTicket ? ui.data.subscriptions.find((s) => s.customerId === activeTicket.customerId) : null;
  const linkedTenant = activeTicket
    ? (ui.data.tenants || []).find((tn) => tn.customerId === activeTicket.customerId)
    : null;
  const dialablePhone = linkedCustomer ? sanitizePhoneForDialer(linkedCustomer.phone) : '';

  return `
    <div class="cc-panel">
      <div class="cc-toolbar">
        <div class="cc-filters">
          ${can('manage_settings')?'<button class="cc-btn cc-btn-sm" type="button" id="supportNews">اطلاعیه‌ها</button>':''}
          <input
            type="search"
            class="cc-input"
            style="width: 220px;"
            placeholder="جستجوی کد، موضوع یا گیم‌نت..."
            value="${esc(ui.ticketSearch)}"
            data-ticket-search="1"
          >
          <div class="cc-seg" role="tablist">
            <button type="button" class="cc-seg-btn ${ui.ticketStatusFilter === 'all' ? 'is-active' : ''}" data-ticket-filter="all">همه (${ui.data.tickets.length})</button>
            <button type="button" class="cc-seg-btn ${ui.ticketStatusFilter === 'needs_reply' ? 'is-active' : ''}" data-ticket-filter="needs_reply">نیازمند پاسخ (${needsReplyTotal})</button>
            ${SUPPORT_STATUSES.map((st) => {
              const cnt = ui.data.tickets.filter((t) => t.status === st.id).length;
              return `<button type="button" class="cc-seg-btn ${ui.ticketStatusFilter === st.id ? 'is-active' : ''}" data-ticket-filter="${esc(st.id)}">${esc(st.label)} (${cnt})</button>`;
            }).join('')}
          </div>
        </div>
        ${
          can('manage_tickets')
            ? `<button type="button" class="cc-btn cc-btn-primary cc-btn-sm" data-new-ticket-cust="">+ ثبت تیکت پشتیبانی</button>`
            : ''
        }
      </div>
    </div>

    <div class="cc-support-split">
      <!-- Ticket List -->
      <section class="cc-panel">
        <div class="cc-panel-head">
          <h3>صف تیکت‌های پشتیبانی (${filtered.length})</h3>
        </div>
        <div>
          ${
            filtered.length === 0
              ? `<div class="cc-empty-state"><strong>تیکتی در این فیلتر وجود ندارد</strong></div>`
              : filtered
                  .map((t) => {
                    const st = getSupportStatusMeta(t.status);
                    const pr = getSupportPriorityMeta(t.priority);
                    const needsReply = doesTicketNeedSupportAttention(t);
                    return `
                      <button type="button" class="cc-ticket-item ${t.id === ui.selectedTicketId ? 'is-active' : ''}" data-select-ticket="${esc(t.id)}">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                          <span class="cc-mono cc-cell-sub">${esc(t.id)}${t.source === 'tenant_panel' ? ' · پنل اختصاصی' : ''}</span>
                          <div style="display:flex; align-items:center; gap:5px;">
                            ${needsReply ? `<span class="cc-status is-warning">منتظر پاسخ</span>` : ''}
                            <span class="cc-status is-${esc(pr.tone)}">${esc(pr.label)}</span>
                          </div>
                        </div>
                        <strong style="font-size:13.4px;">${esc(t.subject)}</strong>
                        <div class="cc-meta-line">
                          <span>${esc(t.centerName)}</span>
                          <span aria-hidden="true">·</span>
                          <span class="cc-status is-${esc(st.tone)}">${esc(st.label)}</span>
                          <span aria-hidden="true">·</span>
                          <span class="cc-cell-sub cc-tabular">${esc(formatPersianDateTime(t.updatedAt || t.createdAt))}</span>
                        </div>
                      </button>
                    `;
                  })
                  .join('')
          }
        </div>
      </section>

      <!-- Active Ticket Detail Workspace -->
      <section class="cc-panel">
        ${
          !activeTicket
            ? `<div class="cc-empty-state"><strong>یک تیکت را از لیست انتخاب کنید</strong></div>`
            : `
              <div class="cc-panel-head">
                <div>
                  <h3>${esc(activeTicket.subject)}</h3>
                  <div class="cc-meta-line" style="flex-wrap:wrap;">
                    <span class="cc-mono">${esc(activeTicket.id)}</span>
                    <span aria-hidden="true">·</span>
                    <strong>${esc(activeTicket.centerName)}</strong>
                    ${activeTicket.category ? `<span aria-hidden="true">·</span><span class="cc-status is-neutral">${esc(activeTicket.category)}</span>` : ''}
                    ${activeTicket.source === 'tenant_panel' ? `<span class="cc-status is-info">ارسال مستقیم از پنل مشتری</span>` : ''}
                    ${
                      linkedSub
                        ? `<span aria-hidden="true">·</span><span>پلن ${esc(getPlanMeta(linkedSub.planId).label)} (${esc(getSubscriptionStatusMeta(linkedSub.status).label)})</span>`
                        : ''
                    }
                    ${
                      linkedCustomer
                        ? `<span aria-hidden="true">·</span><span>${esc(linkedCustomer.name)}${
                            dialablePhone
                              ? ` (<a href="tel:${esc(dialablePhone)}" class="cc-text-link cc-ltr">${esc(linkedCustomer.phone)}</a>)`
                              : ''
                          }</span>`
                        : ''
                    }
                  </div>
                </div>
                <div class="cc-row-actions">
                  ${
                    linkedTenant
                      ? `<a href="${esc(linkedTenant.panelUrl)}" target="_blank" rel="noopener noreferrer" class="cc-btn cc-btn-xs">ورود به پنل</a>`
                      : ''
                  }
                  ${
                    linkedCustomer
                      ? `<button type="button" class="cc-btn cc-btn-xs" data-open-customer="${esc(linkedCustomer.id)}">پرونده مشتری</button>`
                      : ''
                  }
                  ${
                    can('escalate_tickets') && activeTicket.status !== 'escalated'
                      ? `<button type="button" class="cc-btn cc-btn-xs cc-btn-danger" data-ticket-quick-status="${esc(activeTicket.id)}" data-status="escalated">ارجاع به تیم فنی</button>`
                      : ''
                  }
                  ${
                    can('manage_tickets') && activeTicket.status !== 'resolved'
                      ? `<button type="button" class="cc-btn cc-btn-xs cc-btn-success" data-ticket-quick-status="${esc(activeTicket.id)}" data-status="resolved">تایید حل مشکل</button>`
                      : ''
                  }
                </div>
              </div>

              ${
                can('manage_tickets')
                  ? `
                  <div class="cc-toolbar">
                    <div class="cc-filters">
                      <label class="cc-cell-sub">وضعیت:</label>
                      <select class="cc-stage-select" style="width:155px;" data-ticket-field="status" data-ticket-id="${esc(activeTicket.id)}">
                        ${SUPPORT_STATUSES.map(
                          (s) => `<option value="${esc(s.id)}" ${activeTicket.status === s.id ? 'selected' : ''}>${esc(s.label)}</option>`
                        ).join('')}
                      </select>
                      <label class="cc-cell-sub">اولویت:</label>
                      <select class="cc-stage-select" style="width:110px;" data-ticket-field="priority" data-ticket-id="${esc(activeTicket.id)}">
                        ${SUPPORT_PRIORITIES.map(
                          (p) => `<option value="${esc(p.id)}" ${activeTicket.priority === p.id ? 'selected' : ''}>${esc(p.label)}</option>`
                        ).join('')}
                      </select>
                      <label class="cc-cell-sub">مسئول:</label>
                      <select class="cc-stage-select" style="width:150px;" data-ticket-field="assignedTo" ${can('assign_owner')?'':'disabled'} data-ticket-id="${esc(activeTicket.id)}">
                        <option value="">بدون کارشناس</option>
                        ${ui.data.team.filter(m=>m.active!==false && hasRolePermission(m.role,"manage_tickets") && (m.role==="admin" || m.hasCustomPassword))
                          .map(
                            (m) => `<option value="${esc(m.id)}" ${activeTicket.assignedTo === m.id ? 'selected' : ''}>${esc(m.name)}</option>`
                          )
                          .join('')}
                      </select>
                    </div>
                  </div>`
                  : ''
              }

              <div class="cc-thread">
                ${(activeTicket.messages || [])
                  .map((msg) => {
                    const kindLabel =
                      msg.kind === 'internal_note'
                        ? 'یادداشت داخلی تیم'
                        : msg.kind === 'reply'
                          ? 'پاسخ رسمی پشتیبانی'
                          : 'پیام مشتری';
                    return `
                      <div class="cc-msg ${msg.kind === 'internal_note' ? 'is-internal' : msg.kind === 'reply' ? 'is-reply' : ''}">
                        <div class="cc-timeline-top">
                          <strong>${esc(msg.authorName)} · <span class="cc-cell-sub" style="display:inline;">${kindLabel}</span></strong>
                          <span class="cc-cell-sub cc-tabular">${esc(formatPersianDateTime(msg.createdAt))}</span>
                        </div>
                        <p>${esc(msg.body)}</p>
                        ${msg.attachment?`<button type="button" class="cc-btn cc-btn-sm" data-file-id="${esc(msg.attachment.id)}" data-file-name="${esc(msg.attachment.name)}">دریافت ${esc(msg.attachment.name)}</button>`:''}
                      </div>
                    `;
                  })
                  .join('')}
              </div>

              ${
                can('manage_tickets')
                  ? `
                  <div class="cc-panel-pad" style="border-top:1px solid var(--cc-border-subtle);">
                    <form class="cc-form" id="ccTicketMessageForm" data-ticket-msg-id="${esc(activeTicket.id)}">
                      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                        <div class="cc-seg">
                          <button type="button" class="cc-seg-btn ${ui.ticketComposerKind === 'reply' ? 'is-active' : ''}" data-composer-kind="reply">پاسخ به مشتری</button>
                          <button type="button" class="cc-seg-btn ${ui.ticketComposerKind === 'internal_note' ? 'is-active' : ''}" data-composer-kind="internal_note">یادداشت داخلی تیم</button>
                        </div>
                        <span class="cc-cell-sub">${ui.ticketComposerKind === 'internal_note' ? 'فقط برای اعضای تیم داخلی قابل مشاهده است' : 'به‌عنوان پاسخ رسمی پشتیبانی ثبت می‌شود'}</span>
                      </div>
                      ${picker}
                      <textarea name="body" class="cc-textarea" placeholder="${ui.ticketComposerKind === 'internal_note' ? 'یادداشت هماهنگی داخلی درباره این تیکت...' : 'پاسخ راهنما برای مدیر گیم‌نت...'}" required></textarea>
                      <div style="display:flex; justify-content:flex-end;">
                        <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">${ui.ticketComposerKind === 'internal_note' ? 'ثبت یادداشت داخلی' : 'ارسال پاسخ تیکت'}</button>
                      </div>
                    </form>
                  </div>`
                  : ''
              }
            `
        }
      </section>
    </div>
  `;
}

/* ==========================================================================
   SECTION 7: SALES ANALYTICS (گزارش‌های فروش)
   ========================================================================== */
function renderAnalyticsSection() {
  const kpis = computeDashboardKpis(ui.data);
  const maxStage = Math.max(1, ...kpis.pipelineCounts.map((s) => s.count));
  const maxPlanReq = Math.max(1, ...kpis.planDistribution.map((p) => p.requestCount));

  const teamStats = ui.data.team.map((member) => {
    const ownedReqs = ui.data.requests.filter((r) => r.assignedTo === member.id).length;
    const loggedCalls = ui.data.calls.filter((c) => c.repId === member.id).length;
    const pendingFu = ui.data.followUps.filter((f) => f.assignedTo === member.id && f.status !== 'completed').length;
    const ticketsOwned = ui.data.tickets.filter((t) => t.assignedTo === member.id && t.status !== 'closed').length;
    return { ...member, ownedReqs, loggedCalls, pendingFu, ticketsOwned };
  });

  return `
    <div class="cc-grid-equal">
      <section class="cc-panel">
        <div class="cc-panel-head">
          <div>
            <h3>توزیع درخواست‌ها در مراحل فروش</h3>
            <p>مجموع ${kpis.totalRequests} درخواست ثبت‌شده در کل مراحل</p>
          </div>
        </div>
        <div class="cc-bar-list">
          ${kpis.pipelineCounts
            .map(
              (s) => `
              <div class="cc-bar-row">
                <div class="cc-bar-head">
                  <span>${esc(s.label)}</span>
                  <strong class="cc-tabular">${s.count} درخواست</strong>
                </div>
                <div class="cc-bar-track">
                  <div class="cc-bar-fill is-${esc(s.tone)}" style="width:${Math.round((s.count / maxStage) * 100)}%"></div>
                </div>
              </div>`
            )
            .join('')}
        </div>
      </section>

      <section class="cc-panel">
        <div class="cc-panel-head">
          <div>
            <h3>تقاضای پلن‌های اشتراک</h3>
            <p>مقایسه تعداد درخواست خرید با اشتراک‌های فعال در هر پلن</p>
          </div>
        </div>
        <div class="cc-bar-list">
          ${kpis.planDistribution
            .map(
              (p) => `
              <div class="cc-bar-row">
                <div class="cc-bar-head">
                  <span>پلن ${esc(p.label)}</span>
                  <strong class="cc-tabular">${p.requestCount} درخواست · ${p.activeSubCount} فعال</strong>
                </div>
                <div class="cc-bar-track">
                  <div class="cc-bar-fill is-accent" style="width:${Math.round((p.requestCount / maxPlanReq) * 100)}%"></div>
                </div>
              </div>`
            )
            .join('')}
        </div>
      </section>
    </div>

    <section class="cc-panel">
      <div class="cc-panel-head">
        <div>
          <h3>بار کاری و پاسخ‌گویی تیم داخلی</h3>
          <p>مالکیت درخواست‌ها، تماس‌های ثبت‌شده، پیگیری‌های باز و تیکت‌های هر کارشناس</p>
        </div>
      </div>
      <div class="cc-table-wrap">
        <table class="cc-table">
          <thead>
            <tr>
              <th>عضو تیم</th>
              <th>نقش سازمانی</th>
              <th>درخواست‌های تحت مسئولیت</th>
              <th>تماس‌های ثبت‌شده</th>
              <th>پیگیری‌های باز</th>
              <th>تیکت‌های پشتیبانی</th>
            </tr>
          </thead>
          <tbody>
            ${teamStats
              .map(
                (m) => `
                <tr>
                  <td>
                    <span class="cc-cell-title">${esc(m.name)}</span>
                    <span class="cc-cell-sub">${esc(m.title)}</span>
                  </td>
                  <td><span class="cc-status is-neutral">${esc(getRoleMeta(m.role).label)}</span></td>
                  <td class="cc-tabular">${m.ownedReqs}</td>
                  <td class="cc-tabular">${m.loggedCalls}</td>
                  <td class="cc-tabular">${m.pendingFu}</td>
                  <td class="cc-tabular">${m.ticketsOwned}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

/* ==========================================================================
   SECTION 8: SETTINGS & INTERNAL ROLES (تنظیمات)
   ========================================================================== */
function renderSettingsSection() {
  const canManage = can('manage_settings');
  return `
    <div class="cc-grid-equal">
      <section class="cc-panel">
        <div class="cc-panel-head">
          <div>
            <h3>نقش‌ها و سطوح دسترسی تیم</h3>
            <p>تفکیک مسئولیت میان مدیریت، فروش و پشتیبانی</p>
          </div>
        </div>
        <div>
          ${Object.values(INTERNAL_ROLES)
            .map(
              (r) => `
              <div class="cc-list-row">
                <div class="cc-list-main">
                  <strong>${esc(r.label)}</strong>
                  <span class="cc-cell-sub">${esc(r.description)}</span>
                </div>
                ${
                  ui.data.currentUser.role === r.id
                    ? `<span class="cc-status is-accent">نقش فعلی شما</span>`
                    : ''
                }
              </div>`
            )
            .join('')}
        </div>
      </section>

      <section class="cc-panel">
        <div class="cc-panel-head">
          <div>
            <h3>امنیت ورود و اتصال فرم سایت</h3>
            <p>وضعیت دریافت خودکار درخواست‌های خرید و محافظت از دسترسی پنل</p>
          </div>
        </div>
        <div class="cc-panel-pad cc-kv-list">
          <div class="cc-kv-row"><span>نشانی پنل فروش و پشتیبانی</span><strong class="cc-mono cc-ltr">/control-center</strong></div>
          <div class="cc-kv-row"><span>اتصال فرم درخواست سایت</span><strong>فعال (ثبت خودکار در بخش درخواست‌ها)</strong></div>
          <div class="cc-kv-row"><span>اتصال مستقیم پشتیبانی پنل مشتریان</span><strong>فعال (ارسال و پاسخ دوطرفه زنده)</strong></div>
          <div class="cc-kv-row"><span>وضعیت امنیت ورود</span><strong>${ui.data.meta?.authMode === 'env_configured' ? 'محافظت‌شده با رمز عبور سازمانی' : 'محافظت‌شده با رمز عبور اختصاصی'}</strong></div>
          <div class="cc-kv-row"><span>سیاست نشست کاربری</span><strong>نشست امن موقت (نیازمند ورود مجدد پس از بستن صفحه)</strong></div>
        </div>
      </section>
    </div>

    <section class="cc-panel">
      <div class="cc-panel-head">
        <div>
          <h3>اعضای تیم و نام‌های کاربری مجاز برای ورود</h3>
          <p>${ui.data.team.filter((m) => m.active !== false && m.username).length} کاربر دارای مجوز ورود از مجموع ${ui.data.team.length} عضو تیم</p>
        </div>
      </div>
      <div class="cc-panel-pad" style="display:flex; flex-direction:column; gap:18px;">
        <div class="cc-table-wrap">
          <table class="cc-table">
            <thead>
              <tr>
                <th>نام و عنوان شغلی</th>
                <th>نام کاربری ورود</th>
                <th>نقش دسترسی</th>
                <th>وضعیت ورود</th>
                ${canManage ? '<th>عملیات</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${ui.data.team
                .map((m) => {
                  const isActive = m.active !== false;
                  const hasUsername = Boolean(m.username);
                  let accessBadge = '<span class="cc-status is-neutral">بدون مجوز ورود</span>';
                  if (!isActive) {
                    accessBadge = '<span class="cc-status is-danger">مسدود / غیرفعال</span>';
                  } else if (hasUsername) {
                    accessBadge = m.hasCustomPassword
                      ? '<span class="cc-status is-success">مجاز · رمز اختصاصی</span>'
                      : '<span class="cc-status is-info">بدون رمز اختصاصی</span>';
                  }
                  return `
                  <tr>
                    <td>
                      <div class="cc-cell-main">
                        <strong>${esc(m.name)}</strong>
                        <span class="cc-cell-sub">${esc(m.title)} · ${esc(m.email)}</span>
                      </div>
                    </td>
                    <td>
                      ${
                        hasUsername
                          ? `<span class="cc-username-pill">@${esc(m.username)}</span>`
                          : `<span class="cc-username-pill is-empty">تعریف نشده</span>`
                      }
                    </td>
                    <td><span class="cc-status is-accent">${esc(getRoleMeta(m.role).label)}</span></td>
                    <td>${accessBadge}</td>
                    ${
                      canManage
                        ? `<td><button type="button" class="cc-btn cc-btn-sm" data-edit-team="${esc(m.id)}">${hasUsername ? 'ویرایش دسترسی' : 'تعریف نام کاربری'}</button></td>`
                        : ''
                    }
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>

        ${
          canManage
            ? `
            <form class="cc-form" id="ccAddTeamForm" style="padding-top:14px; border-top:1px solid var(--cc-border-subtle);">
              <h4 style="margin:0; font-size:14px;">افزودن عضو جدید و تعریف نام کاربری</h4>
              <div class="cc-form-grid">
                <div class="cc-field">
                  <label for="ccTeamName">نام و نام خانوادگی *</label>
                  <input id="ccTeamName" name="name" class="cc-input" required placeholder="مثلاً مریم احمدی">
                </div>
                <div class="cc-field">
                  <label for="ccTeamUsername">نام کاربری ورود</label>
                  <input id="ccTeamUsername" name="username" class="cc-input cc-ltr" spellcheck="false" autocapitalize="none" placeholder="مثلاً maryam.sales">
                  <span class="cc-field-hint">برای اجازه ورود به پنل، نام کاربری انگلیسی (حداقل ۳ کاراکتر) تعریف کنید.</span>
                </div>
                <div class="cc-field">
                  <label for="ccTeamRole">نقش دسترسی *</label>
                  <select id="ccTeamRole" name="role" class="cc-select">
                    ${Object.values(INTERNAL_ROLES)
                      .map((r) => `<option value="${esc(r.id)}">${esc(r.label)}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="cc-field">
                  <label for="ccTeamPassword">رمز عبور اختصاصی (اختیاری)</label>
                  <input id="ccTeamPassword" name="password" type="password" class="cc-input cc-ltr" autocomplete="new-password" placeholder="حداقل ۸ کاراکتر (خالی یعنی بدون ورود مستقل)">
                  <span class="cc-field-hint">کارمند برای ورود به رمز اختصاصی نیاز دارد.</span>
                </div>
                <div class="cc-field">
                  <label for="ccTeamTitle">عنوان شغلی</label>
                  <input id="ccTeamTitle" name="title" class="cc-input" placeholder="مثلاً کارشناس فروش سازمانی">
                </div>
                <div class="cc-field">
                  <label for="ccTeamEmail">ایمیل سازمانی</label>
                  <input id="ccTeamEmail" name="email" type="email" class="cc-input cc-ltr" placeholder="name@metrogame.ir">
                </div>
              </div>
              <div style="display:flex; justify-content:flex-end;">
                <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">افزودن عضو و ذخیره دسترسی</button>
              </div>
            </form>`
            : `<p class="cc-cell-sub">تعریف نام کاربری و ویرایش اعضای تیم فقط برای نقش «مدیر پلتفرم» فعال است.</p>`
        }
      </div>
    </section>
  `;
}

function openEditTeamMemberModal(member) {
  if (!member) return;
  const isSelf = member.id === ui.data.currentUser.id;
  openModal(
    `مدیریت دسترسی و نام کاربری — ${member.name}`,
    'فقط اعضایی که نام کاربری معتبر و وضعیت فعال دارند مجاز به ورود به مرکز کنترل هستند.',
    `
      <form class="cc-form" id="ccEditTeamForm" data-member-id="${esc(member.id)}">
        <div class="cc-form-grid">
          <div class="cc-field">
            <label for="etName">نام و نام خانوادگی *</label>
            <input id="etName" name="name" class="cc-input" required value="${esc(member.name)}">
          </div>
          <div class="cc-field">
            <label for="etUsername">نام کاربری ورود</label>
            <input id="etUsername" name="username" class="cc-input cc-ltr" spellcheck="false" autocapitalize="none" value="${esc(member.username || '')}" placeholder="مثلاً sara.mgr (خالی = لغو مجوز ورود)">
            <span class="cc-field-hint">حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط (۳ تا ۳۲ کاراکتر)</span>
          </div>
          <div class="cc-field">
            <label for="etRole">نقش دسترسی *</label>
            <select id="etRole" name="role" class="cc-select" ${isSelf ? 'disabled' : ''}>
              ${Object.values(INTERNAL_ROLES)
                .map((r) => `<option value="${esc(r.id)}" ${member.role === r.id ? 'selected' : ''}>${esc(r.label)}</option>`)
                .join('')}
            </select>
            ${isSelf ? `<input type="hidden" name="role" value="${esc(member.role)}">` : ''}
          </div>
          <div class="cc-field">
            <label for="etTitle">عنوان شغلی</label>
            <input id="etTitle" name="title" class="cc-input" value="${esc(member.title || '')}">
          </div>
          <div class="cc-field">
            <label for="etEmail">ایمیل سازمانی</label>
            <input id="etEmail" name="email" type="email" class="cc-input cc-ltr" value="${esc(member.email || '')}">
          </div>
          <div class="cc-field">
            <label for="etPassword">رمز عبور اختصاصی جدید (اختیاری)</label>
            <input id="etPassword" name="password" type="password" class="cc-input cc-ltr" autocomplete="new-password" placeholder="${member.hasCustomPassword ? 'برای تغییر رمز وارد کنید (حداقل ۸ کاراکتر)' : 'حداقل ۸ کاراکتر (خالی یعنی بدون ورود مستقل)'}">
          </div>
          ${
            !isSelf
              ? `
              <div class="cc-field is-full">
                <label class="cc-check-row">
                  <input type="checkbox" name="active" value="1" ${member.active !== false ? 'checked' : ''}>
                  <span>حساب کاربری فعال باشد (با برداشتن تیک، امکان ورود این کاربر مسدود می‌شود)</span>
                </label>
              </div>`
              : `<input type="hidden" name="active" value="1">`
          }
          ${
            member.hasCustomPassword
              ? `
              <div class="cc-field is-full">
                <label class="cc-check-row">
                  <input type="checkbox" name="clearCustomPassword" value="1">
                  <span>حذف رمز اختصاصی و قطع ورود کارکنان</span>
                </label>
              </div>`
              : ''
          }
        </div>
        <p class="cc-form-error" id="ccModalError"></p>
        <div class="cc-form-actions">
          <button type="button" class="cc-btn cc-btn-sm" data-close-modal="1">انصراف</button>
          <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">ذخیره تغییرات دسترسی</button>
        </div>
      </form>
    `
  );
}

/* ==========================================================================
   MODAL WORKFLOWS (NEW REQUEST, WON/LOST CONFIRM, RESCHEDULE, EDIT SUB, TICKET)
   ========================================================================== */
function openNewRequestModal() {
  openModal(
    'ثبت درخواست خرید یا مشاوره جدید',
    'درخواست جدید در فهرست فروش، مراحل پیگیری و پرونده مشتری ثبت می‌شود.',
    `
      <form class="cc-form" id="ccNewRequestForm">
        <div class="cc-form-grid">
          <div class="cc-field">
            <label for="nrName">نام مشتری *</label>
            <input id="nrName" name="customerName" class="cc-input" required placeholder="نام و نام خانوادگی">
          </div>
          <div class="cc-field">
            <label for="nrCenter">نام گیم‌نت *</label>
            <input id="nrCenter" name="centerName" class="cc-input" required placeholder="مثلاً گیم‌نت پرشین">
          </div>
          <div class="cc-field">
            <label for="nrPhone">شماره تماس *</label>
            <input id="nrPhone" name="phone" class="cc-input cc-ltr" required placeholder="09120000000">
          </div>
          <div class="cc-field">
            <label for="nrEmail">ایمیل (اختیاری)</label>
            <input id="nrEmail" name="email" type="email" class="cc-input cc-ltr" placeholder="owner@example.com">
          </div>
          <div class="cc-field">
            <label for="nrPlan">پلن مورد نظر *</label>
            <select id="nrPlan" name="planId" class="cc-select">
              ${Object.values(SUBSCRIPTION_PLANS)
                .map((p) => `<option value="${esc(p.id)}" ${p.id === 'ultimate' ? 'selected' : ''}>پلن ${esc(p.label)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="cc-field">
            <label for="nrSource">منبع درخواست</label>
            <select id="nrSource" name="source" class="cc-select">
              ${REQUEST_SOURCES.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('')}
            </select>
          </div>
          <div class="cc-field">
            <label for="nrAssign">کارشناس مسئول (اختیاری)</label>
            <select id="nrAssign" name="assignedTo" class="cc-select">
              <option value="">بدون کارشناس (صف جدید)</option>
              ${ui.data.team.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}
            </select>
          </div>
          <div class="cc-field">
            <label for="nrFollowUp">زمان اولین پیگیری</label>
            <input id="nrFollowUp" name="nextFollowUpAt" type="datetime-local" class="cc-input cc-ltr" value="${esc(toLocalInputDateTime(new Date(Date.now() + 2 * 3600 * 1000).toISOString()))}">
          </div>
          <div class="cc-field is-full">
            <label for="nrNotes">یادداشت داخلی</label>
            <textarea id="nrNotes" name="internalNotes" class="cc-textarea" placeholder="توضیحات اولیه درباره تعداد ایستگاه‌ها یا نیازهای مجموعه..."></textarea>
          </div>
        </div>
        <p class="cc-form-error" id="ccModalError"></p>
        <div class="cc-form-actions">
          <button type="button" class="cc-btn cc-btn-sm" data-close-modal="1">انصراف</button>
          <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">ثبت درخواست خرید</button>
        </div>
      </form>
    `
  );
}

function openWonConfirmationModal(req) {
  const sub=ui.data.subscriptions.find(s=>s.customerId===req?.customerId);
  if (!sub || !can('verify_payment')) return showToast('مدیر یا کارشناس مالی باید صورتحساب را بررسی کند.','danger');
  openEditSubscriptionModal(sub);
}

function openLostConfirmationModal(req) {
  openModal(
    `بستن درخواست (انصراف مشتری) — ${req.centerName}`,
    'ثبت دلیل انصراف به بهبود روند فروش و تحلیل گزارش‌ها کمک می‌کند.',
    `
      <form class="cc-form" id="ccLostConfirmForm" data-req-id="${esc(req.id)}">
        <div class="cc-field">
          <label for="ccLossReason">دلیل عدم خرید یا بسته شدن درخواست *</label>
          <textarea id="ccLossReason" name="lossReason" class="cc-textarea" required placeholder="مثلاً زمان راه‌اندازی گیم‌نت به تعویق افتاد، عدم نیاز فعلی، یا انتخاب راهکار دیگر...">${esc(req.lossReason || '')}</textarea>
        </div>
        <p class="cc-form-error" id="ccModalError"></p>
        <div class="cc-form-actions">
          <button type="button" class="cc-btn cc-btn-sm" data-close-modal="1">انصراف</button>
          <button type="submit" class="cc-btn cc-btn-danger cc-btn-sm">تایید و بستن درخواست</button>
        </div>
      </form>
    `
  );
}

function openScheduleFollowUpModal(defaultCustomerId = '') {
  openModal(
    'زمان‌بندی پیگیری جدید',
    'پیگیری جدید در فهرست پیگیری‌ها و تاریخچه فعالیت‌های مشتری ثبت می‌شود.',
    `
      <form class="cc-form" id="ccScheduleFuForm">
        <div class="cc-form-grid">
          <div class="cc-field is-full">
            <label for="fuCust">انتخاب مشتری *</label>
            <select id="fuCust" name="customerId" class="cc-select" required>
              ${ui.data.customers
                .map(
                  (c) => `<option value="${esc(c.id)}" ${c.id === defaultCustomerId ? 'selected' : ''}>${esc(c.centerName)} — ${esc(c.name)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="cc-field">
            <label for="fuDate">تاریخ و ساعت پیگیری *</label>
            <input id="fuDate" name="scheduledAt" type="datetime-local" class="cc-input cc-ltr" value="${esc(toLocalInputDateTime(new Date(Date.now() + 3 * 3600 * 1000).toISOString()))}" required>
          </div>
          <div class="cc-field">
            <label for="fuAssign">کارشناس مسئول</label>
            <select id="fuAssign" name="assignedTo" class="cc-select">
              ${ui.data.team
                .map(
                  (m) => `<option value="${esc(m.id)}" ${m.id === ui.data.currentUser.id ? 'selected' : ''}>${esc(m.name)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="cc-field is-full">
            <label for="fuNote">موضوع پیگیری</label>
            <textarea id="fuNote" name="note" class="cc-textarea" placeholder="موضوع تماس بعدی یا یادآوری مهم..."></textarea>
          </div>
        </div>
        <p class="cc-form-error" id="ccModalError"></p>
        <div class="cc-form-actions">
          <button type="button" class="cc-btn cc-btn-sm" data-close-modal="1">انصراف</button>
          <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">ثبت زمان‌بندی</button>
        </div>
      </form>
    `
  );
}

function openRescheduleFollowUpModal(fu) {
  openModal(
    'تغییر زمان و یادداشت پیگیری',
    'زمان جدید به‌صورت خودکار در لیست پیگیری‌ها و درخواست مرتبط اعمال می‌شود.',
    `
      <form class="cc-form" id="ccRescheduleFuForm" data-fu-id="${esc(fu.id)}">
        <div class="cc-field">
          <label for="rsDate">زمان جدید پیگیری *</label>
          <input id="rsDate" name="scheduledAt" type="datetime-local" class="cc-input cc-ltr" value="${esc(toLocalInputDateTime(fu.scheduledAt))}" required>
        </div>
        <div class="cc-field">
          <label for="rsNote">یادداشت پیگیری</label>
          <textarea id="rsNote" name="note" class="cc-textarea">${esc(fu.note || '')}</textarea>
        </div>
        <p class="cc-form-error" id="ccModalError"></p>
        <div class="cc-form-actions">
          <button type="button" class="cc-btn cc-btn-sm" data-close-modal="1">انصراف</button>
          <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">ذخیره تغییرات</button>
        </div>
      </form>
    `
  );
}

function openEditSubscriptionModal(sub) {
  const invoices=sub.invoices || [];
  const open=invoices.find(i=>['pending','paid'].includes(i.state));
  const manage=can('manage_subscriptions');
  const states={pending:'در انتظار بررسی',paid:'تأیید شده، در انتظار فعال‌سازی',failed:'رد شده',applied:'اعمال شده'};
  const btn=(action,title)=>`<button type="submit" class="cc-btn cc-btn-primary cc-btn-sm" value="${action}">${title}</button>`;
  const money=n=>n.toLocaleString('fa-IR')+' تومان';
  const date=d=>new Date(d).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'});
  const amount='<label class="cc-field">مبلغ به تومان<input class="cc-input" name="amount" type="number" min="1" max="1000000000000" required></label>';
  const form=html=>`<form class="cc-form" data-billing="${esc(sub.id)}" data-revision="${sub.revision || 0}" data-invoice="${esc(open?.id || '')}">${html}</form>`;
  let controls='';
  if (sub.isDemo) controls='این پرونده نمایشی است.';
  else {
    if (!open && manage) {
      controls=form(`<div class="cc-form-grid">
        <label class="cc-field">طرح<select class="cc-select" name="planId" data-rate-plan>${Object.values(SUBSCRIPTION_PLANS).map(p=>
          `<option value="${esc(p.id)}" ${p.id===sub.planId?'selected':''}>${esc(p.label)}</option>`).join('')}</select></label>
        <label class="cc-field">مدت به روز<input class="cc-input" name="days" type="number" min="1" max="3660" value="30" required></label>
        ${amount}</div>${btn('issue','صدور صورتحساب')}`);
    } else if (open?.state==='pending') {
      controls=form(`<p>واریز ${money(open.amount)} را با گردش حساب تطبیق دهید.</p>
        ${amount}<label class="cc-field">شماره پیگیری بانکی<input class="cc-input" name="reference" minlength="5" maxlength="64" required></label>
        ${btn('verify','ثبت تأیید واریز')}`)+form(`<input class="cc-input" name="reason" placeholder="علت رد پرداخت" required>${btn('fail','رد پرداخت')}`);
    } else if (open?.state==='paid' && manage) controls=form(btn('apply','فعال‌سازی یا تمدید اشتراک'));
    if (manage && ['active','expiring','suspended'].includes(sub.status)) {
      controls+=form(`<div class="cc-form-actions">${sub.status==='suspended'?btn('resume','رفع تعلیق'):btn('suspend','تعلیق دسترسی')}
        ${open?'':btn('cancel','لغو اشتراک')}</div>`);
    }
  }
  openModal('اشتراک '+sub.centerName, getSubscriptionStatusMeta(sub.status).label+(sub.endsAt?' · پایان دوره به وقت تهران '+date(sub.endsAt):''),
    `<p id="ccModalError" role="alert" class="cc-form-error"></p>${controls}
    <p id="quoteInfo"></p><h3>سوابق صورتحساب</h3>${invoices.map(i=>`<article class="cc-card">
      <strong>${esc(getPlanMeta(i.planId).label)} · ${i.days} روز · ${money(i.amount)}</strong>${i.discount?`<p>تخفیف ${i.discount} درصد از ${money(i.base)}</p>`:''}
      <p>${date(i.createdAt)} · ${states[i.state]}</p><small dir="ltr">${esc(i.id)}</small>
      <p>${i.reference?'پیگیری '+esc(i.reference):esc(i.reason || '')} ${i.until?' · پایان دوره '+date(i.until):''}</p></article>`).join('') || 'صورتحساب صادر نشده است.'}`);
  const select=dom.modalBody.querySelector('[data-rate-plan]');
  if(select){
    const fields=select.form.elements;
    select.onchange=()=>{
      const rate=ui.data.rates?.[select.value];
      fields.days.readOnly=fields.amount.readOnly=!!rate;
      fields.days.value=rate?.days||30;
      fields.amount.value=rate?.net||'';
      document.getElementById('quoteInfo').textContent=rate?
        'تعرفه '+money(rate.base)+' با '+rate.discount+' درصد تخفیف، مبلغ نهایی '+money(rate.net):
        'برای این طرح تعرفه‌ای تعیین نشده است. مبلغ و مدت را وارد کنید.';
    };
    select.onchange();
  }
}

function openProvisionedPanelModal(provisioned) {
  if (!provisioned?.tenant) return;
  const t = provisioned.tenant;
  const fullUrl = `${window.location.origin}${t.panelUrl}`;
  const password = provisioned.initialPassword || '';
  const shareText = [
    `پنل اختصاصی «${t.centerName}» فعال شد (${t.planLabel}):`,
    `نشانی ورود: ${fullUrl}`,
    `نام کاربری: ${t.username}`,
    password ? `رمز عبور اولیه: ${password}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  openModal(
    provisioned.passwordReset ? 'رمز عبور جدید پنل اختصاصی تولید شد' : 'پنل اختصاصی گیم‌نت با موفقیت ساخته شد',
    'اطلاعات زیر را برای مدیر گیم‌نت ارسال کنید. رمز عبور به دلایل امنیتی فقط همین یک‌بار نمایش داده می‌شود.',
    `
      <div class="cc-provision-card">
        <div class="cc-customer-brand-row" style="margin-bottom:12px;">
          ${
            isSafeLogoDataUrl(t.logoDataUrl)
              ? `<img src="${esc(t.logoDataUrl)}" alt="لوگوی ${esc(t.centerName)}" class="cc-customer-logo" width="48" height="48" referrerPolicy="no-referrer">`
              : ''
          }
          <div>
            <strong style="display:block; font-size:15px;">${esc(t.centerName)}</strong>
            <span class="cc-status is-success" style="margin-top:4px;">${esc(t.planLabel)} · آماده ورود</span>
          </div>
        </div>

        <div class="cc-cred-row">
          <div>
            <span class="cc-cell-sub">نشانی اختصاصی پنل</span>
            <strong class="cc-mono cc-ltr" id="ccProvUrl">${esc(fullUrl)}</strong>
          </div>
          <button type="button" class="cc-btn cc-btn-xs" data-copy-text="${esc(fullUrl)}">کپی لینک</button>
        </div>

        <div class="cc-cred-row">
          <div>
            <span class="cc-cell-sub">نام کاربری مدیر</span>
            <strong class="cc-mono cc-ltr" id="ccProvUser">${esc(t.username)}</strong>
          </div>
          <button type="button" class="cc-btn cc-btn-xs" data-copy-text="${esc(t.username)}">کپی</button>
        </div>

        ${
          password
            ? `
              <div class="cc-cred-row is-secret">
                <div>
                  <span class="cc-cell-sub">رمز عبور اختصاصی (فقط یک‌بار قابل مشاهده)</span>
                  <strong class="cc-mono cc-ltr" id="ccProvPass">${esc(password)}</strong>
                </div>
                <button type="button" class="cc-btn cc-btn-xs cc-btn-primary" data-copy-text="${esc(password)}">کپی رمز</button>
              </div>
            `
            : ''
        }
      </div>

      <div class="cc-form-actions" style="margin-top:16px; justify-content:space-between;">
        <button type="button" class="cc-btn cc-btn-sm" data-copy-text="${esc(shareText)}">کپی کل مشخصات برای مشتری</button>
        <div style="display:flex; gap:8px;">
          <a href="${esc(t.panelUrl)}" target="_blank" rel="noopener noreferrer" class="cc-btn cc-btn-sm">باز کردن پنل</a>
          <button type="button" class="cc-btn cc-btn-primary cc-btn-sm" data-close-modal="1">متوجه شدم</button>
        </div>
      </div>
    `
  );
}

function openNewTicketModal(defaultCustomerId = '') {
  openModal(
    'ثبت تیکت پشتیبانی',
    'تیکت به پرونده مشتری متصل می‌شود و از بخش پشتیبانی قابل پیگیری است.',
    `
      <form class="cc-form" id="ccNewTicketForm">
        ${picker}
        <div class="cc-form-grid">
          <div class="cc-field is-full">
            <label for="ntCust">مشتری / گیم‌نت</label>
            <select id="ntCust" name="customerId" class="cc-select">
              ${ui.data.customers
                .map(
                  (c) => `<option value="${esc(c.id)}" ${c.id === defaultCustomerId ? 'selected' : ''}>${esc(c.centerName)} — ${esc(c.name)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="cc-field is-full">
            <label for="ntSubject">موضوع تیکت *</label>
            <input id="ntSubject" name="subject" class="cc-input" required placeholder="خلاصه مشکل یا سوال فنی مشتری">
          </div>
          <div class="cc-field">
            <label for="ntPriority">اولویت</label>
            <select id="ntPriority" name="priority" class="cc-select">
              ${SUPPORT_PRIORITIES.map((p) => `<option value="${esc(p.id)}" ${p.id === 'medium' ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
            </select>
          </div>
          <div class="cc-field">
            <label for="ntCategory">دسته‌بندی</label>
            <input id="ntCategory" name="category" class="cc-input" value="پشتیبانی فنی">
          </div>
          <div class="cc-field is-full">
            <label for="ntDesc">شرح درخواست مشتری *</label>
            <textarea id="ntDesc" name="description" class="cc-textarea" required placeholder="جزئیات مشکل گزارش‌شده توسط مدیر گیم‌نت..."></textarea>
          </div>
        </div>
        <p class="cc-form-error" id="ccModalError"></p>
        <div class="cc-form-actions">
          <button type="button" class="cc-btn cc-btn-sm" data-close-modal="1">انصراف</button>
          <button type="submit" class="cc-btn cc-btn-primary cc-btn-sm">ثبت تیکت</button>
        </div>
      </form>
    `
  );
}

/* ==========================================================================
   MASTER RENDER & EVENT DELEGATION
   ========================================================================== */
function bindDonutInteractions() {
  const card = dom.mainContent.querySelector('.cc-donut-card');
  if (!card) return;
  const centerVal = card.querySelector('[data-donut-center-val]');
  const centerLabel = card.querySelector('[data-donut-center-label]');
  const totalCount = card.dataset.donutTotal || '0';

  const setFocus = (planId, label, count, pct) => {
    card.setAttribute('data-hover-plan', planId);
    card.querySelectorAll('[data-donut-plan]').forEach((node) => {
      node.classList.toggle('is-focused', node.dataset.donutPlan === planId);
    });
    if (centerVal) centerVal.textContent = String(count);
    if (centerLabel) centerLabel.textContent = `${label} · ${pct}٪`;
  };

  const clearFocus = () => {
    card.removeAttribute('data-hover-plan');
    card.querySelectorAll('[data-donut-plan].is-focused').forEach((n) => n.classList.remove('is-focused'));
    if (centerVal) centerVal.textContent = totalCount;
    if (centerLabel) centerLabel.textContent = 'درخواست ثبت‌شده';
  };

  card.querySelectorAll('[data-donut-plan]').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      setFocus(el.dataset.donutPlan, el.dataset.planLabel, el.dataset.planCount, el.dataset.planPct);
    });
    el.addEventListener('mouseleave', clearFocus);
  });
}

function updateOverviewScopeSmooth(nextScope) {
  if (!ui.data || ui.overviewScope === nextScope) return;
  ui.overviewScope = nextScope;
  const scopeWrap = dom.mainContent.querySelector('.cc-scope-pills');
  const numEl = document.getElementById('ccHeroMetricNumber');
  const labelEl = document.getElementById('ccHeroMetricLabel');
  const unitEl = document.getElementById('ccHeroMetricUnit');
  const subEl = document.getElementById('ccHeroMetricSub');

  if (!scopeWrap || !numEl) {
    renderAll();
    return;
  }

  const kpis = computeDashboardKpis(ui.data);
  const openCount = ui.data.requests.filter((r) => r.salesStatus !== 'won' && r.salesStatus !== 'lost').length;
  const scopeConfig = {
    all: {
      label: 'درخواست‌های فعال در مراحل فروش',
      value: openCount,
      unit: 'پرونده باز',
      sub: `${kpis.totalRequests} کل درخواست · ${kpis.activeSubscriptions} اشتراک فعال`,
    },
    new: {
      label: 'درخواست‌های خرید جدید ثبت‌شده',
      value: kpis.newRequests,
      unit: 'درخواست جدید',
      sub: `${kpis.unassignedRequests} مورد بدون کارشناس مسئول`,
    },
    awaiting: {
      label: 'مشتریان در انتظار اولین تماس',
      value: kpis.awaitingFirstContact,
      unit: 'مشتری منتظر',
      sub: `${kpis.todayFollowUps} تماس زمان‌بندی‌شده برای امروز`,
    },
  };
  const next = scopeConfig[nextScope] || scopeConfig.all;
  const prevVal = Number.parseInt(numEl.textContent || '0', 10) || 0;

  scopeWrap.classList.add('has-elastic-pill');
  scopeWrap.querySelectorAll('.cc-scope-pill').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.overviewScope === nextScope);
  });
  syncElasticPill(scopeWrap, '.cc-scope-pill.is-active');

  if (labelEl) labelEl.textContent = next.label;
  if (unitEl) unitEl.textContent = next.unit;
  if (subEl) subEl.textContent = next.sub;
  animateNumberElement(numEl, prevVal, next.value, 420);
}

function renderAll() {
  if (!ui.data) return;
  renderChrome();

  const viewKey = `${ui.section}:${ui.selectedCustomerId || ''}:${ui.requestsView}`;
  const shouldChoreograph = viewKey !== lastRenderedViewKey;
  lastRenderedViewKey = viewKey;

  let html = '';
  if (ui.section === 'overview') html = renderOverview();
  else if (ui.section === 'requests') html = renderRequestsSection();
  else if (ui.section === 'customers') html = renderCustomersSection();
  else if (ui.section === 'followups') html = renderFollowUpsSection();
  else if (ui.section === 'subscriptions') html = renderSubscriptionsSection();
  else if (ui.section === 'support') html = renderSupportSection();
  else if (ui.section === 'analytics') html = renderAnalyticsSection();
  else if (ui.section === 'settings') html = renderSettingsSection();

  dom.mainContent.innerHTML = html;
  bindDragAndDrop();
  bindDonutInteractions();

  // Position Hero Scope elastic pill immediately on render
  const scopeWrap = dom.mainContent.querySelector('.cc-scope-pills');
  if (scopeWrap) {
    scopeWrap.classList.add('has-elastic-pill');
    requestAnimationFrame(() => syncElasticPill(scopeWrap, '.cc-scope-pill.is-active', { immediate: true }));
  }

  if (shouldChoreograph) {
    runZelvoSectionChoreography(dom.mainContent, { animateNumbers: ui.section === 'overview' });
  }
}

function bindDragAndDrop() {
  const board = document.getElementById('ccKanbanBoard');
  if (!board) return;
  let draggedReqId = null;

  board.querySelectorAll('[data-drag-req]').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      draggedReqId = card.dataset.dragReq;
      e.dataTransfer?.setData('text/plain', draggedReqId);
    });
  });

  board.querySelectorAll('[data-kanban-stage]').forEach((col) => {
    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      col.classList.add('is-drag-over');
    });
    col.addEventListener('dragleave', () => col.classList.remove('is-drag-over'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('is-drag-over');
      const reqId = draggedReqId || e.dataTransfer?.getData('text/plain');
      const targetStage = col.dataset.kanbanStage;
      if (reqId && targetStage) {
        handleStageChange(reqId, targetStage);
      }
    });
  });
}

async function handleStageChange(reqId, targetStage) {
  const req = ui.data.requests.find((r) => r.id === reqId);
  if (!req) return;
  if (targetStage === 'won') {
    openWonConfirmationModal(req);
    return;
  }
  if (targetStage === 'lost') {
    openLostConfirmationModal(req);
    return;
  }
  try {
    const res = await api(`/api/control-center/requests/${encodeURIComponent(reqId)}`, {
      method: 'PATCH',
      body: { pipelineStage: targetStage },
    });
    ui.data = res.state;
    renderAll();
    showToast(`مرحله فروش به «${getPipelineStageMeta(targetStage).label}» تغییر یافت.`);
  } catch (err) {
    showToast(err.message, 'danger');
    renderAll();
  }
}

async function handleSalesStatusChange(reqId, targetStatus) {
  const req = ui.data.requests.find((r) => r.id === reqId);
  if (!req) return;
  if (targetStatus === 'won') {
    openWonConfirmationModal(req);
    return;
  }
  if (targetStatus === 'lost') {
    openLostConfirmationModal(req);
    return;
  }
  try {
    const res = await api(`/api/control-center/requests/${encodeURIComponent(reqId)}`, {
      method: 'PATCH',
      body: { salesStatus: targetStatus },
    });
    ui.data = res.state;
    renderAll();
    showToast(`وضعیت فروش به «${getSalesStatusMeta(targetStatus).label}» به‌روزرسانی شد.`);
  } catch (err) {
    showToast(err.message, 'danger');
    renderAll();
  }
}

// Global Click Delegation
document.addEventListener('click', async (e) => {
  const target = e.target.closest('button, a');
  if (!e.target.closest('#ccProfileMenuWrap')) {
    setProfileMenuOpen(false);
  }
  if (!target) return;

  if (target.dataset.themeToggle) {
    toggleTheme(target);
    return;
  }
  if (target.dataset.logoutTrigger) {
    performLogout();
    return;
  }
  if (target.dataset.overviewScope) {
    updateOverviewScopeSmooth(target.dataset.overviewScope);
    return;
  }
  if (target.dataset.switchStaff) {
    await switchActiveStaff(target.dataset.switchStaff);
    return;
  }
  if (target.dataset.navSection) {
    closeSpotlight();
    navigateTo(target.dataset.navSection);
    return;
  }
  if (target.dataset.goSection) {
    navigateTo(target.dataset.goSection, {
      requestsView: target.dataset.goView,
      followUpBucket: target.dataset.goBucket,
      requestStatus: target.dataset.goStatus,
      assignedTo: target.dataset.goAssigned,
    });
    return;
  }
  if (target.dataset.openCustomer) {
    navigateTo('customers', {
      customerId: target.dataset.openCustomer,
      openCallForm: target.dataset.openCall === '1',
      customerTab: target.dataset.openCall === '1' ? 'calls' : 'overview',
    });
    return;
  }
  if (target.dataset.closeCustomer) {
    ui.selectedCustomerId = null;
    ui.showInlineCallForm = false;
    renderAll();
    return;
  }
  if (target.dataset.reqView) {
    ui.requestsView = target.dataset.reqView;
    renderAll();
    return;
  }
  if (target.dataset.action === 'open-new-request') {
    openNewRequestModal();
    return;
  }
  if (target.dataset.profileTab) {
    ui.customerTab = target.dataset.profileTab;
    renderAll();
    return;
  }
  if (target.dataset.jumpTab) {
    ui.customerTab = target.dataset.jumpTab;
    renderAll();
    return;
  }
  if (target.dataset.toggleInlineCall) {
    ui.showInlineCallForm = !ui.showInlineCallForm;
    renderAll();
    return;
  }
  if (target.dataset.fuBucket) {
    ui.followUpBucket = target.dataset.fuBucket;
    renderAll();
    return;
  }
  if (target.dataset.subFilter) {
    ui.subscriptionFilter = target.dataset.subFilter;
    renderAll();
    return;
  }
  if (target.dataset.ticketFilter) {
    ui.ticketStatusFilter = target.dataset.ticketFilter;
    renderAll();
    return;
  }
  if (target.dataset.selectTicket) {
    ui.selectedTicketId = target.dataset.selectTicket;
    renderAll();
    return;
  }
  if (target.dataset.openTicket) {
    navigateTo('support', { ticketId: target.dataset.openTicket });
    return;
  }
  if (target.dataset.composerKind) {
    ui.ticketComposerKind = target.dataset.composerKind;
    renderAll();
    return;
  }
  if (target.dataset.closeModal) {
    closeModal();
    return;
  }
  if (target.dataset.openScheduleFu !== undefined) {
    openScheduleFollowUpModal(target.dataset.openScheduleFu);
    return;
  }
  if (target.dataset.rescheduleFu) {
    const fu = ui.data.followUps.find((f) => f.id === target.dataset.rescheduleFu);
    if (fu) openRescheduleFollowUpModal(fu);
    return;
  }
  if (target.dataset.editSub) {
    const sub = ui.data.subscriptions.find((s) => s.id === target.dataset.editSub);
    if (sub) openEditSubscriptionModal(sub);
    return;
  }
  if (target.dataset.newTicketCust !== undefined) {
    openNewTicketModal(target.dataset.newTicketCust);
    return;
  }
  if (target.dataset.completeFu) {
    try {
      const res = await api(`/api/control-center/followups/${encodeURIComponent(target.dataset.completeFu)}`, {
        method: 'PATCH',
        body: { status: 'completed' },
      });
      ui.data = res.state;
      renderAll();
      showToast('پیگیری با موفقیت تکمیل شد.');
    } catch (err) {
      showToast(err.message, 'danger');
    }
    return;
  }
  if (target.dataset.verifyPayment) {
    openWonConfirmationModal(ui.data.requests.find(r=>r.id===target.dataset.verifyPayment));
    return;
  }
  if (target.dataset.ticketQuickStatus) {
    try {
      const res = await api(`/api/control-center/tickets/${encodeURIComponent(target.dataset.ticketQuickStatus)}`, {
        method: 'PATCH',
        body: { status: target.dataset.status },
      });
      ui.data = res.state;
      renderAll();
      showToast('وضعیت تیکت پشتیبانی به‌روزرسانی شد.');
    } catch (err) {
      showToast(err.message, 'danger');
    }
    return;
  }
  if (target.dataset.editTeam) {
    const member = (ui.data?.team || []).find((m) => m.id === target.dataset.editTeam);
    if (member) openEditTeamMemberModal(member);
    return;
  }
  if (target.dataset.resetTenantPw) {
    try {
      const res = await api(`/api/control-center/tenants/${encodeURIComponent(target.dataset.resetTenantPw)}/reset-password`, {
        method: 'POST',
        body: {},
      });
      ui.data = res.state;
      renderAll();
      if (res.provisionedPanel) {
        openProvisionedPanelModal(res.provisionedPanel);
      }
      showToast('رمز عبور جدید پنل اختصاصی تولید شد.');
    } catch (err) {
      showToast(err.message, 'danger');
    }
    return;
  }
  if (target.dataset.copyText !== undefined) {
    const text = target.dataset.copyText || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast('در کلیپ‌بورد کپی شد.'),
        () => showToast('امکان کپی خودکار نبود؛ متن را دستی انتخاب کنید.', 'warning')
      );
    } else {
      showToast('متن آماده انتخاب است.');
    }
    return;
  }
  if (target.dataset.searchJumpCust) {
    closeSpotlight();
    navigateTo('customers', { customerId: target.dataset.searchJumpCust });
    return;
  }
  if (target.dataset.searchJumpTicket) {
    closeSpotlight();
    navigateTo('support', { ticketId: target.dataset.searchJumpTicket });
    return;
  }
});

// Change & Input Delegation
document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.reqFilter) {
    ui.requestFilters[el.dataset.reqFilter] = el.value;
    renderAll();
    return;
  }
  if (el.dataset.moveStage) {
    handleStageChange(el.dataset.moveStage, el.value);
    return;
  }
  if (el.dataset.profileStatusReq) {
    handleSalesStatusChange(el.dataset.profileStatusReq, el.value);
    return;
  }
  if (el.dataset.assignReq) {
    try {
      const res = await api(`/api/control-center/requests/${encodeURIComponent(el.dataset.assignReq)}`, {
        method: 'PATCH',
        body: { assignedTo: el.value },
      });
      ui.data = res.state;
      renderAll();
      showToast('مسئول درخواست به‌روزرسانی شد.');
    } catch (err) {
      showToast(err.message, 'danger');
      renderAll();
    }
    return;
  }
  if (el.dataset.reassignFu) {
    try {
      const res = await api(`/api/control-center/followups/${encodeURIComponent(el.dataset.reassignFu)}`, {
        method: 'PATCH',
        body: { assignedTo: el.value },
      });
      ui.data = res.state;
      renderAll();
      showToast('مسئول پیگیری تغییر یافت.');
    } catch (err) {
      showToast(err.message, 'danger');
      renderAll();
    }
    return;
  }
  if (el.dataset.ticketField && el.dataset.ticketId) {
    try {
      const res = await api(`/api/control-center/tickets/${encodeURIComponent(el.dataset.ticketId)}`, {
        method: 'PATCH',
        body: { [el.dataset.ticketField]: el.value },
      });
      ui.data = res.state;
      renderAll();
      showToast('تغییرات تیکت ذخیره شد.');
    } catch (err) {
      showToast(err.message, 'danger');
      renderAll();
    }
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.reqFilter === 'search') {
    ui.requestFilters.search = el.value;
    renderAll();
    const fresh = dom.mainContent.querySelector('[data-req-filter="search"]');
    fresh?.focus();
    fresh?.setSelectionRange(fresh.value.length, fresh.value.length);
  } else if (el.dataset.custSearch) {
    ui.customerSearch = el.value;
    renderAll();
    const fresh = dom.mainContent.querySelector('[data-cust-search="1"]');
    fresh?.focus();
    fresh?.setSelectionRange(fresh.value.length, fresh.value.length);
  } else if (el.dataset.ticketSearch) {
    ui.ticketSearch = el.value;
    renderAll();
    const fresh = dom.mainContent.querySelector('[data-ticket-search="1"]');
    fresh?.focus();
    fresh?.setSelectionRange(fresh.value.length, fresh.value.length);
  }
});

// Form Submissions Delegation
document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (form.id === 'ccAuthForm') return;

  if (form.id === 'ccNewRequestForm') {
    e.preventDefault();
    const fd = new FormData(form);
    const errEl = document.getElementById('ccModalError');
    try {
      const nextFollowUpRaw = String(fd.get('nextFollowUpAt') || '');
      const res = await api('/api/control-center/requests', {
        method: 'POST',
        body: {
          customerName: fd.get('customerName'),
          centerName: fd.get('centerName'),
          phone: fd.get('phone'),
          email: fd.get('email'),
          planId: fd.get('planId'),
          source: fd.get('source'),
          assignedTo: fd.get('assignedTo'),
          nextFollowUpAt: nextFollowUpRaw ? new Date(nextFollowUpRaw).toISOString() : '',
          internalNotes: fd.get('internalNotes'),
        },
      });
      ui.data = res.state;
      closeModal();
      navigateTo('requests');
      showToast('درخواست خرید جدید ثبت و در صف فروش قرار گرفت.');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    }
    return;
  }

  if (form.id === 'ccCallResultForm') {
    e.preventDefault();
    const fd = new FormData(form);
    const errEl = document.getElementById('ccCallFormError');
    try {
      const calledRaw = String(fd.get('calledAt') || '');
      const nextFuRaw = String(fd.get('nextFollowUpAt') || '');
      const res = await api('/api/control-center/calls', {
        method: 'POST',
        body: {
          customerId: form.dataset.callCustomer,
          requestId: form.dataset.callReq,
          outcome: fd.get('outcome'),
          calledAt: calledRaw ? new Date(calledRaw).toISOString() : new Date().toISOString(),
          summary: fd.get('summary'),
          requirements: fd.get('requirements'),
          nextAction: fd.get('nextAction'),
          nextFollowUpAt: nextFuRaw ? new Date(nextFuRaw).toISOString() : '',
          repId: fd.get('repId'),
        },
      });
      ui.data = res.state;
      ui.showInlineCallForm = false;
      ui.customerTab = 'calls';
      renderAll();
      showToast('نتیجه تماس ثبت شد و تاریخچه فعالیت‌های مشتری به‌روزرسانی گردید.');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    }
    return;
  }

  if (form.id === 'ccInternalNoteForm') {
    e.preventDefault();
    const fd = new FormData(form);
    try {
      const res = await api(`/api/control-center/customers/${encodeURIComponent(form.dataset.noteCustomer)}/notes`, {
        method: 'POST',
        body: { note: fd.get('note') },
      });
      ui.data = res.state;
      renderAll();
      showToast('یادداشت داخلی در پرونده مشتری ثبت شد.');
    } catch (err) {
      showToast(err.message, 'danger');
    }
    return;
  }

  if (form.id === 'ccLostConfirmForm') {
    e.preventDefault();
    const errEl = document.getElementById('ccModalError');
    const fd = new FormData(form);
    try {
      const res = await api(`/api/control-center/requests/${encodeURIComponent(form.dataset.reqId)}`, {
        method: 'PATCH',
        body: { pipelineStage: 'lost', lossReason: fd.get('lossReason') },
      });
      ui.data = res.state;
      closeModal();
      renderAll();
      showToast('درخواست با ثبت دلیل، بسته شد.');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    }
    return;
  }

  if (form.id === 'ccScheduleFuForm') {
    e.preventDefault();
    const errEl = document.getElementById('ccModalError');
    const fd = new FormData(form);
    try {
      const rawDate = String(fd.get('scheduledAt') || '');
      const res = await api('/api/control-center/followups', {
        method: 'POST',
        body: {
          customerId: fd.get('customerId'),
          scheduledAt: rawDate ? new Date(rawDate).toISOString() : '',
          assignedTo: fd.get('assignedTo'),
          note: fd.get('note'),
        },
      });
      ui.data = res.state;
      closeModal();
      renderAll();
      showToast('پیگیری جدید زمان‌بندی شد.');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    }
    return;
  }

  if (form.id === 'ccRescheduleFuForm') {
    e.preventDefault();
    const errEl = document.getElementById('ccModalError');
    const fd = new FormData(form);
    try {
      const rawDate = String(fd.get('scheduledAt') || '');
      const res = await api(`/api/control-center/followups/${encodeURIComponent(form.dataset.fuId)}`, {
        method: 'PATCH',
        body: {
          scheduledAt: rawDate ? new Date(rawDate).toISOString() : '',
          note: fd.get('note'),
        },
      });
      ui.data = res.state;
      closeModal();
      renderAll();
      showToast('زمان پیگیری با موفقیت تغییر یافت.');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    }
    return;
  }

  if (form.dataset.billing) {
    e.preventDefault();
    const action=e.submitter?.value;
    if (!action || (action==='cancel' && !confirm('اعتبار باقیمانده لغو شود؟ این کار بازپرداخت بانکی انجام نمی‌دهد.'))) return;
    const body={action,revision:Number(form.dataset.revision),...Object.fromEntries(new FormData(form))};
    if (action==='issue') body.rateRevision=ui.data.rates?.[body.planId]?.revision;
    if (form.dataset.invoice) body.invoiceId=form.dataset.invoice;
    for (const field of ['days','amount']) if (body[field]) body[field]=Number(body[field]);
    e.submitter.disabled=true;
    try {
      const res=await api('/api/control-center/subscriptions/'+encodeURIComponent(form.dataset.billing),{method:'PATCH',body});
      ui.data=res.state;
      renderAll();
      if (res.provisionedPanel?.initialPassword) openProvisionedPanelModal(res.provisionedPanel);
      else openEditSubscriptionModal(ui.data.subscriptions.find(s=>s.id===form.dataset.billing));
    } catch (error) {
      document.getElementById('ccModalError').textContent=error.message;
      e.submitter.disabled=false;
    }
    return;
  }

  if (form.id === 'ccNewTicketForm') {
    e.preventDefault();
    const errEl = document.getElementById('ccModalError');
    const fd = new FormData(form);
    try {
      const res = await api('/api/control-center/tickets', {
        method: 'POST',
        body: {
          attachment:await attachment(form),
          customerId: fd.get('customerId'),
          subject: fd.get('subject'),
          priority: fd.get('priority'),
          category: fd.get('category'),
          description: fd.get('description'),
        },
      });
      ui.data = res.state;
      closeModal();
      navigateTo('support', { ticketId: ui.data.tickets[0]?.id });
      showToast('تیکت پشتیبانی جدید ثبت شد.');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    }
    return;
  }

  if (form.id === 'ccTicketMessageForm') {
    e.preventDefault();
    const fd = new FormData(form);
    try {
      const res = await api(`/api/control-center/tickets/${encodeURIComponent(form.dataset.ticketMsgId)}/messages`, {
        method: 'POST',
        body: { kind: ui.ticketComposerKind, body: fd.get('body'), attachment:await attachment(form) },
      });
      ui.data = res.state;
      renderAll();
      showToast(ui.ticketComposerKind === 'internal_note' ? 'یادداشت داخلی ثبت شد.' : 'پاسخ پشتیبانی ارسال شد.');
    } catch (err) {
      showToast(err.message, 'danger');
    }
    return;
  }

  if (form.id === 'ccAddTeamForm') {
    e.preventDefault();
    const fd = new FormData(form);
    try {
      const res = await api('/api/control-center/team', {
        method: 'POST',
        body: {
          name: fd.get('name'),
          username: fd.get('username'),
          password: fd.get('password'),
          role: fd.get('role'),
          title: fd.get('title'),
          email: fd.get('email'),
        },
      });
      ui.data = res.state;
      renderAll();
      showToast('عضو جدید به تیم داخلی اضافه شد.');
    } catch (err) {
      showToast(err.message, 'danger');
    }
    return;
  }

  if (form.id === 'ccEditTeamForm') {
    e.preventDefault();
    const fd = new FormData(form);
    const errEl = document.getElementById('ccModalError');
    if (errEl) errEl.textContent = '';
    try {
      const memberId = form.dataset.memberId;
      const res = await api(`/api/control-center/team/${encodeURIComponent(memberId)}`, {
        method: 'PATCH',
        body: {
          name: fd.get('name'),
          username: fd.get('username'),
          role: fd.get('role'),
          title: fd.get('title'),
          email: fd.get('email'),
          password: fd.get('password'),
          active: fd.get('active') === '1',
          clearCustomPassword: fd.get('clearCustomPassword') === '1',
        },
      });
      ui.data = res.state;
      closeModal();
      renderAll();
      showToast('اطلاعات و دسترسی ورود عضو تیم ذخیره شد.');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    }
  }
});

/* ==========================================================================
   THEME TOGGLE, PROFILE SWITCHER, SPOTLIGHT SEARCH & LOGOUT
   ========================================================================== */
function toggleTheme(triggerEl) {
  const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  runThemeRippleTransition(triggerEl, () => {
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  });
}

async function switchActiveStaff(staffId) {
  setProfileMenuOpen(false);
  try {
    const res = await api('/api/control-center/auth/switch-staff', {
      method: 'POST',
      body: { staffId },
    });
    ui.data = res.state;
    renderAll();
    showToast(`کارشناس فعال به «${ui.data.currentUser.name}» تغییر یافت.`);
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

function computeStateFingerprint(state) {
  if (!state) return '';
  const reqSig = (state.requests || []).map((r) => `${r.id}:${r.updatedAt || r.createdAt || ''}`).join(',');
  const tktSig = (state.tickets || [])
    .map((t) => `${t.id}:${t.status}:${t.updatedAt || t.createdAt || ''}:${(t.messages || []).length}`)
    .join(',');
  const subSig = (state.subscriptions || []).map((s) => `${s.id}:${s.status}:${s.updatedAt || ''}`).join(',');
  return `${JSON.stringify(state.notices)}|${reqSig}|${tktSig}|${subSig}|${JSON.stringify(state.rates)}|${state.customers.map(x=>x.revision||0).join(",")}`;
}

function stopLiveSync() {
  if (liveSyncTimer) {
    clearInterval(liveSyncTimer);
    liveSyncTimer = null;
  }
}

async function syncControlCenterState({ manual = false } = {}) {
  if (!authToken || isSyncingState || document.querySelector('#ccTicketMessageForm input[type=file]')?.files.length) return;
  if (!manual && (document.hidden || !dom.modalBackdrop.hidden || !dom.spotlightBackdrop.hidden)) return;
  isSyncingState = true;
  if (manual && dom.refreshBtn) dom.refreshBtn.disabled = true;
  try {
    const prevFp = computeStateFingerprint(ui.data);
    const prevTicketCount = ui.data?.tickets?.length || 0;
    const prevReqCount = ui.data?.requests?.length || 0;
    const prevMsgTotal = (ui.data?.tickets || []).reduce((sum, t) => sum + (t.messages?.length || 0), 0);

    const freshState = await api('/api/control-center/state');
    const nextFp = computeStateFingerprint(freshState);

    if (nextFp !== prevFp) {
      // Preserve any unsaved draft message in the active ticket composer
      const activeComposer = document.querySelector('#ccTicketMessageForm textarea[name="body"]');
      const savedDraft = activeComposer ? activeComposer.value : '';
      const wasFocused = activeComposer && document.activeElement === activeComposer;

      ui.data = freshState;
      renderAll();

      if (savedDraft) {
        const restored = document.querySelector('#ccTicketMessageForm textarea[name="body"]');
        if (restored) {
          restored.value = savedDraft;
          if (wasFocused) restored.focus();
        }
      }

      if (!manual) {
        const nextTicketCount = freshState.tickets?.length || 0;
        const nextReqCount = freshState.requests?.length || 0;
        const nextMsgTotal = (freshState.tickets || []).reduce((sum, t) => sum + (t.messages?.length || 0), 0);
        if (nextTicketCount > prevTicketCount) {
          showToast('تیکت پشتیبانی جدیدی از پنل مشتری دریافت شد.');
        } else if (nextMsgTotal > prevMsgTotal) {
          showToast('پاسخ جدیدی روی تیکت‌های پشتیبانی ثبت شد.');
        } else if (nextReqCount > prevReqCount) {
          showToast('درخواست خرید جدیدی از سایت ثبت شد.');
        }
      }
    }
    if (manual) {
      showToast('اطلاعات مرکز کنترل به‌روزرسانی شد.');
    }
  } catch (err) {
    if (manual) showToast(err.message || 'خطا در به‌روزرسانی اطلاعات.', 'danger');
  } finally {
    isSyncingState = false;
    if (dom.refreshBtn) dom.refreshBtn.disabled = false;
  }
}

function startLiveSync() {
  stopLiveSync();
  liveSyncTimer = setInterval(() => {
    syncControlCenterState({ manual: false });
  }, 15000);
}

async function performLogout() {
  stopLiveSync();
  setProfileMenuOpen(false);
  setSidebarOpen(false);
  try {
    await api('/api/control-center/auth/logout', { method: 'POST' });
  } catch {}
  authToken = null;
  ui.data = null;
  showAuthGate();
  initAuthGate();
  showToast('خروج از حساب کاربری انجام شد.');
}

function renderSpotlightResults() {
  if (!ui.data || !dom.spotlightResults) return;
  const q = ui.spotlightQuery.trim().toLowerCase();

  const custMatches = ui.data.customers
    .filter((c) => !q || [c.name, c.centerName, c.phone, c.city, c.email].filter(Boolean).join(' ').toLowerCase().includes(q))
    .slice(0, 4);

  const ticketMatches = q
    ? ui.data.tickets
        .filter((t) => [t.id, t.subject, t.centerName].filter(Boolean).join(' ').toLowerCase().includes(q))
        .slice(0, 3)
    : [];

  const pageMatches = NAVIGATION_SECTIONS.filter(
    (s) => !q || `${s.label} ${s.subtitle}`.toLowerCase().includes(q)
  ).slice(0, 5);

  const groups = [];

  if (custMatches.length > 0) {
    groups.push(`
      <div>
        <div class="cc-spotlight-group-label">مشتریان و گیم‌نت‌ها</div>
        ${custMatches
          .map(
            (c) => `
            <button type="button" class="cc-spotlight-item" data-search-jump-cust="${esc(c.id)}">
              <span class="cc-spotlight-item-main">
                <span class="cc-spotlight-avatar">${esc(initials(c.centerName || c.name))}</span>
                <span class="cc-spotlight-item-copy">
                  <strong>${esc(c.centerName)}</strong>
                  <span>${esc(c.name)} · <span class="cc-mono cc-ltr">${esc(c.phone)}</span></span>
                </span>
              </span>
              <span class="cc-spotlight-arrow" aria-hidden="true">←</span>
            </button>`
          )
          .join('')}
      </div>
    `);
  }

  if (ticketMatches.length > 0) {
    groups.push(`
      <div>
        <div class="cc-spotlight-group-label">تیکت‌های پشتیبانی</div>
        ${ticketMatches
          .map(
            (t) => `
            <button type="button" class="cc-spotlight-item" data-search-jump-ticket="${esc(t.id)}">
              <span class="cc-spotlight-item-main">
                <span class="cc-spotlight-avatar is-page">${navIconSvg('support')}</span>
                <span class="cc-spotlight-item-copy">
                  <strong>${esc(t.subject)}</strong>
                  <span>${esc(t.id)} · ${esc(t.centerName)}</span>
                </span>
              </span>
              <span class="cc-spotlight-arrow" aria-hidden="true">←</span>
            </button>`
          )
          .join('')}
      </div>
    `);
  }

  if (pageMatches.length > 0) {
    groups.push(`
      <div>
        <div class="cc-spotlight-group-label">رفتن به بخش</div>
        ${pageMatches
          .map(
            (s) => `
            <button type="button" class="cc-spotlight-item" data-nav-section="${esc(s.id)}">
              <span class="cc-spotlight-item-main">
                <span class="cc-spotlight-avatar is-page">${navIconSvg(s.id)}</span>
                <span class="cc-spotlight-item-copy">
                  <strong>${esc(s.label)}</strong>
                  <span>${esc(s.subtitle)}</span>
                </span>
              </span>
              <span class="cc-spotlight-arrow" aria-hidden="true">←</span>
            </button>`
          )
          .join('')}
      </div>
    `);
  }

  dom.spotlightResults.innerHTML =
    groups.length > 0
      ? groups.join('')
      : `<div class="cc-empty-state" style="padding:28px 12px;"><strong>نتیجه‌ای یافت نشد</strong><span>عبارت دیگری برای مشتری، شماره تماس یا بخش وارد کنید.</span></div>`;
}

function openSpotlight() {
  if (!ui.data || !dom.spotlightBackdrop) return;
  if (spotlightCloseTimer) {
    clearTimeout(spotlightCloseTimer);
    spotlightCloseTimer = null;
  }
  dom.spotlightBackdrop.classList.remove('is-closing');
  ui.spotlightQuery = '';
  if (dom.spotlightInput) dom.spotlightInput.value = '';
  renderSpotlightResults();
  dom.spotlightBackdrop.hidden = false;
  dom.spotlightInput?.focus();
}

function closeSpotlight() {
  if (!dom.spotlightBackdrop || dom.spotlightBackdrop.hidden) return;
  if (spotlightCloseTimer) clearTimeout(spotlightCloseTimer);
  dom.spotlightBackdrop.classList.add('is-closing');
  spotlightCloseTimer = setTimeout(() => {
    dom.spotlightBackdrop.hidden = true;
    dom.spotlightBackdrop.classList.remove('is-closing');
    spotlightCloseTimer = null;
  }, 180);
}

window.addEventListener('resize', () => {
  if (!dom.appShell.hidden) {
    syncElasticPill(dom.navList, '.cc-topnav-item.is-active', { immediate: true });
    const scopeWrap = dom.mainContent.querySelector('.cc-scope-pills');
    if (scopeWrap) syncElasticPill(scopeWrap, '.cc-scope-pill.is-active', { immediate: true });
  }
});

// Topbar & Modal Controls
dom.openSidebarBtn?.addEventListener('click', () => setSidebarOpen(true));
dom.closeSidebarBtn?.addEventListener('click', () => setSidebarOpen(false));
dom.sidebarBackdrop?.addEventListener('click', () => setSidebarOpen(false));
dom.profileMenuBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  setProfileMenuOpen(dom.profilePopover.hidden);
});
dom.quickNewRequestBtn?.addEventListener('click', () => openNewRequestModal());
dom.refreshBtn?.addEventListener('click', () => syncControlCenterState({ manual: true }));
dom.openSpotlightBtn?.addEventListener('click', openSpotlight);
dom.spotlightCloseBtn?.addEventListener('click', closeSpotlight);
dom.spotlightBackdrop?.addEventListener('click', (e) => {
  if (e.target === dom.spotlightBackdrop) closeSpotlight();
});
dom.spotlightInput?.addEventListener('input', () => {
  ui.spotlightQuery = dom.spotlightInput.value;
  renderSpotlightResults();
});
dom.modalCloseBtn?.addEventListener('click', closeModal);
dom.modalBackdrop?.addEventListener('click', (e) => {
  if (e.target === dom.modalBackdrop) closeModal();
});
dom.logoutBtn?.addEventListener('click', performLogout);

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    if (!dom.appShell.hidden) {
      e.preventDefault();
      if (dom.spotlightBackdrop.hidden) openSpotlight();
      else closeSpotlight();
    }
    return;
  }
  if (e.key === 'Escape') {
    if (!dom.spotlightBackdrop.hidden) closeSpotlight();
    else if (!dom.modalBackdrop.hidden) closeModal();
    else if (!dom.profilePopover.hidden) setProfileMenuOpen(false);
  }
});

// Boot
initAuthGate();

document.getElementById('securityBtn').onclick=async()=>{
  const history=ui.data.loginHistory.slice(0,12).map(x=>
    (ui.data.team.find(m=>m.id===x.id)?.name || '')+' '+new Date(x.at).toLocaleString('fa-IR'));
  if(confirm([...history,'تعداد نشست‌های دیگر شما '+ui.data.otherSessions,'نشست‌های دیگر بسته شوند؟'].join('\n'))) {
    try {
      await api('/api/control-center/auth/revoke',{method:'POST',body:{}});
      ui.data.otherSessions=0;
      showToast('نشست‌های دیگر بسته شدند.');
    } catch(e) { alert(e.message); }
  }
};

const opDate=value=>value?new Date(value).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'ثبت نشده';
const opMoney=n=>n.toLocaleString('fa-IR')+' تومان';
async function openOperations(tab='',month=''){
  const snapshot=await api('/api/control-center/operations');
  if(!authToken)return;
  ui.data=snapshot.state;
  renderAll();
  const data=ui.data;
  const manage=can('assign_owner'), financial=can('verify_payment');
  const tabs={};
  if(can('manage_tickets'))tabs.panels='پایش مجموعه‌ها';
  if(can('manage_requests')||financial)tabs.clients='پرونده مشتریان';
  if(can('manage_requests')||financial)tabs.sales='درآمد و عملکرد فروش';
  if(can('manage_settings'))tabs.rates='تعرفه و تخفیف';
  if(can('manage_tickets'))tabs.log='سابقه بررسی‌ها';
  if(!Object.hasOwn(tabs,tab))tab=Object.keys(tabs)[0];
  const btn=(key,text,id='')=>`<button type="button" class="cc-btn cc-btn-sm" data-op="${key}" data-id="${esc(id)}">${esc(text)}</button>`;
  const input=(key,title,value='',type='text',extra='')=>`<label>${title}<input class="cc-input" name="${key}" type="${type}" value="${esc(String(value))}" ${extra}></label>`;
  const submit=title=>`<button class="cc-btn cc-btn-primary cc-btn-sm" type="submit">${title}</button>`;
  const card=(body,query='')=>`<article class="op-card" data-filter="${esc(query)}">${body}</article>`;
  const status=s=>esc(getSubscriptionStatusMeta(s).label);
  const plan=id=>esc(getPlanMeta(id).label);
  const clients=data.customers.filter(c=>!c.isDemo);
  const subs=data.subscriptions.filter(s=>!s.isDemo);
  const byId=id=>clients.find(c=>c.id===id);
  const next=(c,sub)=>btn('client','پرونده',c.id)+(financial&&sub?btn('bill','صورتحساب و تمدید',sub.id):'');
  let body='';
  if(tab==='panels'){
    body='<p>سلامت داده، نتیجه خواندن اطلاعات پایه، رزروها و سابقه فعالیت در همین لحظه است. تعداد نشست‌ها نشان‌دهنده حضور قطعی کاربر نیست.</p>';
    body+=snapshot.panels.map(t=>{
      const tickets=data.tickets.filter(k=>k.customerId===t.customerId&&!['resolved','closed'].includes(k.status));
      const sub=subs.find(s=>s.customerId===t.customerId);
      return card(`<strong>${esc(t.name)}</strong> · ${plan(t.planId)} · ${status(t.status)}
        <p>${t.ready?'داده‌ها قابل خواندن':'خطا در خواندن داده‌ها'} · ${t.sessions} نشست معتبر · ${tickets.length} درخواست پشتیبانی باز</p>
        <small>آخرین ورود مالک ${opDate(t.lastLogin)} · آخرین فعالیت ${opDate(t.lastAction)} · پایان اشتراک ${opDate(t.endsAt)}</small>
        <div class="op-line">${next({id:t.customerId},sub)}${btn('ticket','ثبت تیکت',t.customerId)}</div>
        ${tickets.map(k=>`<details><summary>${esc(k.id)} · ${esc(k.subject)}</summary>
        ${btn('reply','مشاهده و پاسخ',k.id)}
        <form data-task="diagnose" data-id="${esc(t.id)}" class="op-line">
        <input type="hidden" name="ticketId" value="${esc(k.id)}">
        ${input('reason','دلیل بررسی فنی','','text','minlength="4" required')}${submit('بررسی فقط‌خواندنی')}<output></output></form></details>`).join('')}`,
        t.name+' '+t.slug+' '+status(t.status));
    }).join('')||'هنوز پنلی تحویل نشده است.';
  } else if(tab==='clients'){
    body=clients.map(c=>{
      const sub=subs.find(s=>s.customerId===c.id);
      return card(`<strong>${esc(c.centerName)}</strong> · ${esc(c.name)} · <bdi>${esc(c.phone)}</bdi>
        <p>${esc(c.city)} · ${sub?plan(sub.planId)+' · '+status(sub.status):'بدون اشتراک'}</p>
        <div class="op-line">${next(c,sub)}</div>
        ${manage?`<details><summary>ویرایش مشخصات مشتری</summary>
          <form data-task="customer" data-id="${esc(c.id)}" class="op-grid">
          ${input('customerName','مسئول',c.name)}${input('centerName','مجموعه',c.centerName)}
          ${input('phone','تلفن',c.phone)}${input('city','شهر',c.city)}${input('email','رایانامه',c.email||'','email')}
          ${submit('ذخیره مشخصات')}</form></details>`:''}`,[c.name,c.centerName,c.phone,c.city,sub?.status&&status(sub.status)].join(' '));
    }).join('')||'پرونده‌ای ثبت نشده است.';
  } else if(tab==='rates'){
    body='<p>مبلغ به تومان است. تغییر تعرفه فقط روی صورتحساب‌های جدید اثر دارد. برای پایان تخفیف، درصد را صفر کنید.</p>';
    for(const id of Object.keys(SUBSCRIPTION_PLANS)){
      const r=data.rates[id];
      body+=card(`<strong>${plan(id)}</strong> · ${r?opMoney(r.net):'قیمت‌گذاری دستی'}
      <form class="op-grid" data-id="${id}" data-task="rate">
      ${input('base','تعرفه',r?.base,'number','min="1" required')}${input('days','روز',r?.days||30,'number','min="1" max="3660" required')}
      ${input('discount','درصد تخفیف',r?.discount||0,'number','min="0" max="99" required')}${submit('ذخیره تعرفه')}</form>`);
    }
  } else if(tab==='sales'){
    const report=salesSummary(data,month);
    const months=new Set([monthOf(Date.now()),...[...data.requests,...data.calls,...subs,...subs.flatMap(s=>s.invoices)].flatMap(x=>[x.paidAt,x.calledAt,x.createdAt,x.closedAt,x.endsAt]).filter(Boolean).map(monthOf)]);
    body=`<label>ماه شمسی <select class="cc-select" id="opsMonth"><option value="">کل دوره</option>${[...months].sort().reverse().map(m=>`<option ${month===m?'selected':''}>${m}</option>`).join('')}</select></label>`;
    if(financial)body+=card(`<strong>واریزهای تأییدشده ${opMoney(report.net)}</strong><p>سهم تمدید ${opMoney(report.renewals)} · تعداد ${report.cash.length}</p>
      ${report.cash.map(i=>`<small>${opDate(i.paidAt)} · ${esc(i.center)} · ${opMoney(i.amount)} · ${esc(i.reference)}</small>`).join('')}`);
    if(manage)body+='<h3>عملکرد کارشناسان</h3>'+report.reps.map(r=>card(`<strong>${esc(r.name)}</strong> · ${r.leads} درخواست · ${r.calls} تماس · ${r.won} فروش · ${r.lost} از دست رفته · ${opMoney(r.revenue)}`)).join('');
    body+='<h3>فرصت‌های از دست رفته و اشتراک‌های پایان‌یافته</h3>'+([...report.lost,...report.churn].map(r=>card(esc(r.centerName)+' · '+(r.lossReason?esc(r.lossReason):status(r.status))+' '+btn('client','پرونده',r.customerId))).join('')||'موردی ثبت نشده است.');
  } else {
    body=snapshot.audit.map(row=>card(`<strong>${esc(row.actorName)}</strong> · ${opDate(row.at)}
      <p>${row.kind==='diagnose'?esc(row.ticketId)+' · '+esc(row.reason)+' · '+(row.allowed?(row.ready?'دسترسی خواندنی ثبت شد':'خطای بررسی'):'رد شد'):
      row.kind==='ticket'?esc(row.ticketId)+' · '+esc(getSupportStatusMeta(row.status).label):
      row.kind==='message'?esc(row.ticketId)+(row.mode==='reply'?' · پاسخ':' · یادداشت داخلی'):
      row.kind==='rate'?plan(row.planId)+' · تعرفه جدید '+opMoney(row.value.net):'ویرایش پرونده '+esc(byId(row.customerId)?.centerName||'')}</p>`)).join('')||'سابقه‌ای ثبت نشده است.';
  }
  openModal('مدیریت و پایش مجموعه‌ها','زمان بررسی '+opDate(snapshot.checkedAt)+' · بدون داده‌های نمایشی',
    `<div id="ops"><nav>${Object.entries(tabs).map(([id,title])=>btn('tab',title,id)).join('')}${btn('refresh','تازه‌سازی')}</nav>
    ${['clients','panels'].includes(tab)?'<input id="opsSearch" type="search" class="cc-input" placeholder="جست‌وجو در فهرست">':''}${body}</div>`);
  const root=document.getElementById('ops');
  root.querySelector('[data-id="'+tab+'"]')?.classList.add('cc-btn-primary');
  const again=(t,m)=>openOperations(t,m).catch(e=>showToast(e.message,'danger'));
  root.oninput=e=>{
    if(e.target.id==='opsSearch')root.querySelectorAll('[data-filter]').forEach(x=>x.hidden=!x.dataset.filter.toLowerCase().includes(e.target.value.trim().toLowerCase()));
  };
  root.onchange=e=>{if(e.target.id==='opsMonth')again(tab,e.target.value)};
  root.onclick=e=>{
    const button=e.target.closest('[data-op]');
    if(!button)return;
    const {op,id}=button.dataset;
    if(op==='tab')again(id);
    if(op==='refresh')again(tab,month);
    if(op==='client'){closeModal();navigateTo('customers',{customerId:id})}
    if(op==='bill')openEditSubscriptionModal(subs.find(s=>s.id===id));
    if(op==='ticket')openNewTicketModal(id);
    if(op==='reply'){closeModal();ui.ticketStatusFilter='all';ui.ticketSearch='';navigateTo('support',{ticketId:id})}
  };
  root.onsubmit=async e=>{
    e.preventDefault();e.stopPropagation();
    const form=e.target;
    const {task,id}=form.dataset;
    const fields=Object.fromEntries(new FormData(form));
    e.submitter.disabled=true;
    try{
      if(task==='diagnose'){
        const result=await api('/api/control-center/diagnose',{method:'POST',body:{...fields,tenantId:id}});
        form.querySelector('output').textContent=result.ready?
          result.tables+' میز رزرو شده · '+result.rates+' دستگاه تعریف‌شده · آخرین عملیات '+opDate(result.lastAction)+' · تعداد رویدادهای اخیر '+result.recent.length:'خواندن داده‌ها ممکن نیست.';
        return;
      }
      if(task==='customer')await api('/api/control-center/customer',{method:'PATCH',body:{...fields,id,revision:byId(id).revision||0}});
      if(task==='rate')await api('/api/control-center/rates',{method:'POST',body:{planId:id,base:Number(fields.base),days:Number(fields.days),discount:Number(fields.discount),revision:data.rates[id]?.revision||0}});
      await openOperations(tab);
      showToast('تغییرات ذخیره شد.');
    }catch(err){showToast(err.message,'danger')}
    finally{e.submitter.disabled=false}
  };
}
document.getElementById('operationsBtn').onclick=()=>openOperations().catch(e=>showToast(e.message,'danger'));

function openSupportNews(){
  openModal('اخبار و تغییرات نسخه','اطلاعیه برای همه مجموعه‌ها در بخش راهنما و اخبار نمایش داده می‌شود.',
    `<form id="newsForm" class="cc-form"><textarea class="cc-textarea" required minlength="4" maxlength="1500" placeholder="متن اطلاعیه"></textarea>
    <button class="cc-btn cc-btn-primary">انتشار برای همه مجموعه‌ها</button></form>
    ${ui.data.notices.filter(n=>!n.retired).map(n=>`<p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(n.text)}</p><button class="cc-btn" data-retire="${esc(n.id)}">توقف نمایش</button>`).join('')}`);
  const form=document.querySelector('#newsForm');
  form.onsubmit=e=>{e.preventDefault();publish({text:form.querySelector('textarea').value});};
  async function publish(body){
    try{
      const result=await api('/api/control-center/notices',{method:'POST',body});
      ui.data=result.state;
      openSupportNews();
    }catch(e){showToast(e.message,'danger');}
  }
  for(const btn of document.querySelectorAll('[data-retire]')) btn.onclick=()=>publish({retire:btn.dataset.retire});
}
document.addEventListener('click',event=>{
  if(event.target.closest('#supportNews')) openSupportNews();
  const btn=event.target.closest('[data-file-id]');
  if(btn) download({id:btn.dataset.fileId,name:btn.dataset.fileName},authToken).catch(e=>showToast(e.message,'danger'));
});
