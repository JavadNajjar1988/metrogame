/**
 * Direct Plan Payment & Support Callback Page (/checkout.html?plan=<tierId>)
 * Auth + profile gated. Automatically logs an idempotent purchase request
 * so the support team sees it in /control-center, while prominently displaying
 * "پشتیبانی به زودی با شما تماس خواهد گرفت".
 */

import { getPlanById, formatToman } from './auth-commerce.mjs';

const THEME_KEY = 'mg_theme_v1';
const CHANNEL_LABELS = { phone: 'تماس تلفنی', whatsapp: 'واتساپ', telegram: 'تلگرام' };

const params = new URLSearchParams(window.location.search);
const planId = String(params.get('plan') || '').trim().toLowerCase();
const selectedPlan = getPlanById(planId);
const currentCheckoutUrl = selectedPlan
  ? `/checkout.html?plan=${encodeURIComponent(selectedPlan.id)}`
  : '/checkout.html';

const dom = {
  themeBtn: document.getElementById('themeToggleBtn'),
  sunIcon: document.getElementById('themeSunIcon'),
  moonIcon: document.getElementById('themeMoonIcon'),
  loading: document.getElementById('checkoutLoading'),
  noPlan: document.getElementById('checkoutNoPlan'),
  main: document.getElementById('checkoutMain'),
  supportTitle: document.getElementById('supportBannerTitle'),
  supportSub: document.getElementById('supportBannerSub'),
  supportMetaRow: document.getElementById('supportMetaRow'),
  supportRequestId: document.getElementById('supportRequestId'),
  supportOrderId: document.getElementById('supportOrderId'),
  supportStayHint: document.getElementById('supportStayHint'),
  enterPanelWrap: document.getElementById('enterPanelWrap'),
  enterPanelBtn: document.getElementById('enterPanelBtn'),
  error: document.getElementById('checkoutError'),
  retryWrap: document.getElementById('checkoutRetryWrap'),
  retryBtn: document.getElementById('checkoutRetryBtn'),
  planTitle: document.getElementById('planSummaryTitle'),
  planSub: document.getElementById('planSummarySub'),
  planDetailsKv: document.getElementById('planDetailsKv'),
  totalAmount: document.getElementById('checkoutTotalAmount'),
  editProfileLink: document.getElementById('editProfileLink'),
  logoRow: document.getElementById('checkoutLogoRow'),
  logoImg: document.getElementById('checkoutLogoImg'),
  centerBadge: document.getElementById('checkoutCenterNameBadge'),
  customerKv: document.getElementById('checkoutCustomerKv'),
};

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {}
  if (dom.sunIcon) dom.sunIcon.hidden = next === 'light';
  if (dom.moonIcon) dom.moonIcon.hidden = next !== 'light';
}

async function fetchCustomerSession() {
  try {
    const res = await fetch('/api/customer/me', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return { authenticated: false, profileComplete: false, customer: null };
    return await res.json();
  } catch {
    return { authenticated: false, profileComplete: false, customer: null };
  }
}

function renderKvList(container, entries) {
  if (!container) return;
  container.innerHTML = '';
  for (const entry of entries) {
    const [label, value, opts = {}] = entry;
    const box = document.createElement('div');
    box.className = `gdac-kv-box${opts.full ? ' is-full' : ''}`;
    const sp = document.createElement('span');
    sp.textContent = label;
    const st = document.createElement('strong');
    if (opts.ltr) st.className = 'is-ltr';
    st.textContent = value;
    box.append(sp, st);
    container.appendChild(box);
  }
}

function renderPlanSummary(plan) {
  if (dom.planTitle) dom.planTitle.textContent = plan.title;
  if (dom.planSub) dom.planSub.textContent = plan.subtitle || 'اشتراک ماهانه مدیریت گیم‌نت';
  if (dom.totalAmount) dom.totalAmount.textContent = formatToman(plan.monthlyPrice);

  renderKvList(dom.planDetailsKv, [
    ['نام پلن', plan.title],
    ['دوره پایه', plan.termLabel || '۱ ماهه'],
    ['وضعیت درخواست', 'در انتظار تماس پشتیبانی'],
    ['روش هماهنگی پرداخت', 'تماس مستقیم تیم پشتیبانی'],
  ]);
}

function renderCustomerSummary(customer) {
  if (customer.logoDataUrl) {
    dom.logoImg.src = customer.logoDataUrl;
    dom.centerBadge.textContent = customer.centerName || customer.fullName;
    dom.logoRow.hidden = false;
  } else {
    dom.logoRow.hidden = true;
  }

  renderKvList(dom.customerKv, [
    ['نام مدیر', customer.fullName || '—'],
    ['نام گیم‌نت', customer.centerName || '—'],
    ['شماره موبایل', customer.phone || '—', { ltr: true }],
    ['شهر', customer.city || '—'],
    ['ایمیل', customer.email || 'ثبت نشده', { full: true, ltr: Boolean(customer.email) }],
    ['روش ارتباط ترجیحی', CHANNEL_LABELS[customer.preferredContact] || 'تماس تلفنی', { full: true }],
  ]);
}

async function submitDirectPurchaseRequest() {
  if (!selectedPlan) return;
  dom.error.textContent = '';
  dom.retryWrap.hidden = true;

  try {
    const res = await fetch('/api/customer/checkout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planId: selectedPlan.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (data.code === 'PROFILE_INCOMPLETE') {
        window.location.href = `/login.html?step=profile&plan=${encodeURIComponent(selectedPlan.id)}&return=${encodeURIComponent(currentCheckoutUrl)}`;
        return;
      }
      dom.error.textContent = data.error || 'ثبت درخواست با خطا مواجه شد.';
      dom.retryWrap.hidden = false;
      return;
    }

    dom.supportTitle.textContent = 'پشتیبانی به زودی با شما تماس خواهد گرفت';
    if (dom.supportRequestId) dom.supportRequestId.textContent = data.requestId || '—';
    if (dom.supportOrderId) dom.supportOrderId.textContent = data.order?.id || '—';
    if (dom.supportMetaRow) dom.supportMetaRow.hidden = !(data.requestId || data.order?.id);
    if (data.customer) renderCustomerSummary(data.customer);
  } catch {
    dom.error.textContent = 'ارتباط با سرور برقرار نشد. برای ثبت درخواست دوباره تلاش کنید.';
    dom.retryWrap.hidden = false;
  }
}

let activationPollTimer = null;
let redirectedToPanel = false;

function handlePanelActivated(customer) {
  if (!customer?.hasActiveTenant || redirectedToPanel) return;
  redirectedToPanel = true;
  if (activationPollTimer) {
    clearInterval(activationPollTimer);
    activationPollTimer = null;
  }
  const activePlanLabel = customer.tenantPlanLabel || selectedPlan?.title || 'انتخابی';
  dom.supportTitle.textContent = 'پنل اختصاصی شما فعال شد!';
  dom.supportSub.textContent = `${activePlanLabel} با موفقیت برای گیم‌نت شما فعال شد. در حال انتقال خودکار به پنل مدیریت...`;
  if (dom.supportStayHint) dom.supportStayHint.hidden = true;
  if (dom.enterPanelWrap) dom.enterPanelWrap.hidden = false;
  if (dom.enterPanelBtn) dom.enterPanelBtn.href = customer.panelEnterUrl || '/api/customer/enter-panel';
  if (selectedPlan) {
    renderKvList(dom.planDetailsKv, [
      ['نام پلن', activePlanLabel],
      ['دوره پایه', selectedPlan.termLabel || '۱ ماهه'],
      ['وضعیت درخواست', 'فعال شده و آماده استفاده'],
      ['نشانی پنل اختصاصی', customer.panelUrl || '—'],
    ]);
  }
  setTimeout(() => {
    window.location.href = customer.panelEnterUrl || '/api/customer/enter-panel';
  }, 1500);
}

function startActivationPolling() {
  if (activationPollTimer || redirectedToPanel) return;
  activationPollTimer = setInterval(async () => {
    if (document.hidden || redirectedToPanel) return;
    const latest = await fetchCustomerSession();
    if (latest?.customer?.hasActiveTenant) {
      handlePanelActivated(latest.customer);
    }
  }, 4000);
}

async function init() {
  applyTheme(document.documentElement.getAttribute('data-theme'));
  dom.themeBtn?.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'light' ? 'dark' : 'light');
  });
  dom.retryBtn?.addEventListener('click', submitDirectPurchaseRequest);
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-copy-target');
      const val = targetId ? document.getElementById(targetId)?.textContent?.trim() : '';
      if (!val || val === '—') return;
      try {
        await navigator.clipboard.writeText(val);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = val;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      const prev = btn.textContent;
      btn.textContent = 'کپی شد';
      btn.classList.add('is-copied');
      setTimeout(() => {
        btn.textContent = prev || 'کپی';
        btn.classList.remove('is-copied');
      }, 1800);
    });
  });

  const session = await fetchCustomerSession();
  if (!session?.authenticated || !session.customer) {
    const planQuery = selectedPlan ? `&plan=${encodeURIComponent(selectedPlan.id)}` : '';
    window.location.href = `/login.html?mode=register${planQuery}&return=${encodeURIComponent(currentCheckoutUrl)}`;
    return;
  }
  if (!session.profileComplete) {
    const planQuery = selectedPlan ? `&plan=${encodeURIComponent(selectedPlan.id)}` : '';
    window.location.href = `/login.html?step=profile${planQuery}&return=${encodeURIComponent(currentCheckoutUrl)}`;
    return;
  }

  dom.loading.hidden = true;
  if (!selectedPlan) {
    dom.noPlan.hidden = false;
    return;
  }

  if (dom.editProfileLink) {
    dom.editProfileLink.href = `/profile.html?return=${encodeURIComponent(currentCheckoutUrl)}`;
  }
  renderPlanSummary(selectedPlan);
  renderCustomerSummary(session.customer);
  dom.main.hidden = false;

  if (session.customer.hasActiveTenant) {
    handlePanelActivated(session.customer);
    return;
  }

  await submitDirectPurchaseRequest();
  startActivationPolling();
}

init();
