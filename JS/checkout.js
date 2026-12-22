/**
 * Checkout Page Controller (/checkout.html)
 * Auth-gated: preserves cart through login/registration/profile completion,
 * displays saved customer details read-only, and completes checkout without re-asking fields.
 */

import {
  readLocalCart,
  clearLocalCart,
  fetchCustomerSession,
  hydrateCartFromSession,
  setPlanQuantity,
  removePlan,
  calculateCartSummary,
} from './cart-store.js';

const THEME_KEY = 'mg_theme_v1';
const CHANNEL_LABELS = { phone: 'تماس تلفنی', whatsapp: 'واتساپ', telegram: 'تلگرام' };

const dom = {
  themeBtn: document.getElementById('themeToggleBtn'),
  sunIcon: document.getElementById('themeSunIcon'),
  moonIcon: document.getElementById('themeMoonIcon'),
  loading: document.getElementById('checkoutLoading'),
  empty: document.getElementById('checkoutEmpty'),
  main: document.getElementById('checkoutMain'),
  success: document.getElementById('checkoutSuccess'),
  orderItems: document.getElementById('checkoutOrderItems'),
  totalAmount: document.getElementById('checkoutTotalAmount'),
  logoRow: document.getElementById('checkoutLogoRow'),
  logoImg: document.getElementById('checkoutLogoImg'),
  centerBadge: document.getElementById('checkoutCenterNameBadge'),
  customerKv: document.getElementById('checkoutCustomerKv'),
  payBtn: document.getElementById('payNowBtn'),
  error: document.getElementById('checkoutError'),
  receiptMessage: document.getElementById('receiptMessage'),
  receiptDetails: document.getElementById('receiptDetails'),
  receiptDashLink: document.getElementById('receiptDashboardLink'),
};

let currentSummary = calculateCartSummary([]);

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {}
  if (dom.sunIcon) dom.sunIcon.hidden = next === 'light';
  if (dom.moonIcon) dom.moonIcon.hidden = next !== 'light';
}

function renderCustomerSummary(customer) {
  if (customer.logoDataUrl) {
    dom.logoImg.src = customer.logoDataUrl;
    dom.centerBadge.textContent = customer.centerName || customer.fullName;
    dom.logoRow.hidden = false;
  } else {
    dom.logoRow.hidden = true;
  }

  const fields = [
    ['نام مدیر', customer.fullName || '—'],
    ['نام گیم‌نت', customer.centerName || '—'],
    ['شماره موبایل', customer.phone || '—'],
    ['ایمیل', customer.email || 'ثبت نشده'],
    ['شهر', customer.city || '—'],
    ['روش ارتباط ترجیحی', CHANNEL_LABELS[customer.preferredContact] || 'تماس تلفنی'],
  ];
  dom.customerKv.innerHTML = '';
  for (const [label, value] of fields) {
    const box = document.createElement('div');
    box.className = 'gdac-kv-box';
    const sp = document.createElement('span');
    sp.textContent = label;
    const st = document.createElement('strong');
    st.textContent = value;
    box.append(sp, st);
    dom.customerKv.appendChild(box);
  }
}

function renderOrderSummary(summary) {
  currentSummary = summary;
  if (summary.items.length === 0) {
    dom.main.hidden = true;
    dom.empty.hidden = false;
    return;
  }
  dom.empty.hidden = true;
  dom.main.hidden = false;
  dom.totalAmount.textContent = summary.totalFormatted;

  dom.orderItems.innerHTML = '';
  for (const item of summary.items) {
    const row = document.createElement('div');
    row.className = 'gdac-order-item';

    const left = document.createElement('div');
    const title = document.createElement('strong');
    title.style.display = 'block';
    title.textContent = item.title;
    const sub = document.createElement('span');
    sub.className = 'gdac-hint';
    sub.textContent = `${item.subtitle} · ${item.unitPriceFormatted} در ماه`;
    left.append(title, sub);

    const right = document.createElement('div');
    right.style.display = 'flex';
    right.style.alignItems = 'center';
    right.style.gap = '10px';

    const qty = document.createElement('div');
    qty.className = 'gd-cart-qty';
    const dec = document.createElement('button');
    dec.type = 'button';
    dec.textContent = '−';
    dec.setAttribute('aria-label', 'کاهش ماه');
    dec.addEventListener('click', async () => {
      const next = await setPlanQuantity(item.planId, item.quantity - 1, true);
      renderOrderSummary(next);
    });
    const span = document.createElement('span');
    span.textContent = item.termLabel;
    const inc = document.createElement('button');
    inc.type = 'button';
    inc.textContent = '+';
    inc.setAttribute('aria-label', 'افزایش ماه');
    inc.addEventListener('click', async () => {
      const next = await setPlanQuantity(item.planId, item.quantity + 1, true);
      renderOrderSummary(next);
    });
    qty.append(dec, span, inc);

    const price = document.createElement('strong');
    price.style.whiteSpace = 'nowrap';
    price.textContent = item.lineTotalFormatted;

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'gd-cart-remove';
    rm.textContent = 'حذف';
    rm.addEventListener('click', async () => {
      const next = await removePlan(item.planId, true);
      renderOrderSummary(next);
    });

    right.append(qty, price, rm);
    row.append(left, right);
    dom.orderItems.appendChild(row);
  }
}

async function handleCheckout() {
  dom.error.textContent = '';
  dom.payBtn.disabled = true;
  dom.payBtn.textContent = 'در حال ثبت سفارش...';
  try {
    const res = await fetch('/api/customer/checkout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: readLocalCart(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (data.code === 'PROFILE_INCOMPLETE') {
        window.location.href = '/login.html?tab=customer&step=profile&return=%2Fcheckout.html';
        return;
      }
      dom.error.textContent = data.error || 'خطا در ثبت سفارش.';
      return;
    }

    clearLocalCart();
    dom.main.hidden = true;
    dom.success.hidden = false;
    dom.receiptMessage.textContent =
      data.message || 'سفارش شما ثبت شد و در لیست اشتراک‌های حساب کاربریتان قرار گرفت.';
    dom.receiptDashLink.href = data.customer?.dashboardUrl || '/';

    const rows = [
      ['شماره سفارش', data.order.id],
      ['مبلغ کل', data.order.totalFormatted],
      ['پلن‌های ثبت‌شده', data.order.items.map((i) => `${i.title} (${i.termLabel})`).join('، ')],
      ['وضعیت پرداخت', 'آزمایشی (در انتظار اتصال درگاه)'],
    ];
    dom.receiptDetails.innerHTML = '';
    for (const [k, v] of rows) {
      const box = document.createElement('div');
      box.className = 'gdac-kv-box';
      const sp = document.createElement('span');
      sp.textContent = k;
      const st = document.createElement('strong');
      st.textContent = v;
      box.append(sp, st);
      dom.receiptDetails.appendChild(box);
    }
  } catch {
    dom.error.textContent = 'ارتباط با سرور برقرار نشد.';
  } finally {
    dom.payBtn.disabled = false;
    dom.payBtn.textContent = 'تایید سفارش و پرداخت مستقیم';
  }
}

async function init() {
  applyTheme(document.documentElement.getAttribute('data-theme'));
  dom.themeBtn?.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'light' ? 'dark' : 'light');
  });
  dom.payBtn?.addEventListener('click', handleCheckout);

  const session = await fetchCustomerSession();
  if (!session?.authenticated || !session.customer) {
    window.location.href = '/login.html?tab=customer&return=%2Fcheckout.html';
    return;
  }
  if (!session.profileComplete) {
    window.location.href = '/login.html?tab=customer&step=profile&return=%2Fcheckout.html';
    return;
  }

  const merged = hydrateCartFromSession(session);
  dom.loading.hidden = true;
  renderCustomerSummary(session.customer);
  renderOrderSummary(merged);
}

init();
