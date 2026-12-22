/**
 * Customer Profile & Subscriptions Controller (/profile.html)
 */

import {
  validateCustomerProfile,
  sanitizeReturnUrl,
} from './auth-commerce.mjs';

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

const THEME_KEY = 'mg_theme_v1';
const params = new URLSearchParams(window.location.search);
const rawReturn = params.get('return') || '';
const safeReturn = rawReturn ? sanitizeReturnUrl(rawReturn, '') : '';

const dom = {
  themeBtn: document.getElementById('themeToggleBtn'),
  sunIcon: document.getElementById('themeSunIcon'),
  moonIcon: document.getElementById('themeMoonIcon'),
  heading: document.getElementById('profileHeading'),
  loading: document.getElementById('profileLoading'),
  main: document.getElementById('profileMain'),
  logoutBtn: document.getElementById('customerLogoutBtn'),
  dashBtn: document.getElementById('openDashboardBtn'),

  form: document.getElementById('editProfileForm'),
  logoInput: document.getElementById('editLogoInput'),
  logoImg: document.getElementById('editLogoImg'),
  logoPlaceholder: document.getElementById('editLogoPlaceholder'),
  logoRemoveBtn: document.getElementById('editLogoRemoveBtn'),
  firstName: document.getElementById('editFirstName'),
  lastName: document.getElementById('editLastName'),
  centerName: document.getElementById('editCenterName'),
  city: document.getElementById('editCity'),
  phone: document.getElementById('editPhone'),
  email: document.getElementById('editEmail'),
  channelGroup: document.getElementById('editChannelGroup'),
  success: document.getElementById('editProfileSuccess'),
  error: document.getElementById('editProfileError'),
  saveBtn: document.getElementById('saveProfileBtn'),

  subsList: document.getElementById('subsList'),
  ordersList: document.getElementById('ordersList'),
};

const state = {
  preferredContact: 'phone',
  logoDataUrl: '',
  removeLogo: false,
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

function setChannel(channel) {
  state.preferredContact = ['phone', 'whatsapp', 'telegram'].includes(channel) ? channel : 'phone';
  dom.channelGroup?.querySelectorAll('[data-channel]').forEach((btn) => {
    const active = btn.dataset.channel === state.preferredContact;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function setLogo(dataUrl) {
  state.logoDataUrl = dataUrl || '';
  if (state.logoDataUrl) {
    dom.logoImg.src = state.logoDataUrl;
    dom.logoImg.hidden = false;
    dom.logoPlaceholder.hidden = true;
    dom.logoRemoveBtn.hidden = false;
  } else {
    dom.logoImg.src = '';
    dom.logoImg.hidden = true;
    dom.logoPlaceholder.hidden = false;
    dom.logoRemoveBtn.hidden = true;
  }
}

function renderLists(customer) {
  const subs = customer.subscriptions || [];
  dom.subsList.innerHTML = '';
  if (subs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'gdac-notice';
    empty.style.marginBottom = '0';
    empty.textContent = 'هنوز اشتراکی ثبت نشده است. از بخش پلن‌ها می‌توانید پلن مورد نظر خود را مستقیم خریداری کنید.';
    dom.subsList.appendChild(empty);
  } else {
    for (const s of subs) {
      const card = document.createElement('div');
      card.className = 'gdac-sub-card';
      const top = document.createElement('div');
      top.className = 'gdac-inline-row';
      const title = document.createElement('strong');
      title.textContent = s.planLabel;
      const status = document.createElement('span');
      status.className = 'gdac-status-text';
      status.textContent = s.status === 'active' ? 'فعال' : 'در انتظار بررسی';
      top.append(title, status);
      const dates = document.createElement('span');
      dates.className = 'gdac-hint';
      dates.textContent = `شروع: ${s.startDateLabel} · پایان: ${s.expirationDateLabel}`;
      const note = document.createElement('span');
      note.className = 'gdac-hint';
      note.textContent = s.renewalStatus || '';
      card.append(top, dates, note);
      dom.subsList.appendChild(card);
    }
  }

  const orders = customer.orders || [];
  dom.ordersList.innerHTML = '';
  if (orders.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'gdac-notice';
    empty.style.marginBottom = '0';
    empty.textContent = 'سفارشی ثبت نشده است.';
    dom.ordersList.appendChild(empty);
  } else {
    for (const o of orders) {
      const card = document.createElement('div');
      card.className = 'gdac-sub-card';
      const top = document.createElement('div');
      top.className = 'gdac-inline-row';
      const id = document.createElement('strong');
      id.textContent = o.id;
      const total = document.createElement('strong');
      total.textContent = o.totalFormatted;
      top.append(id, total);
      const items = document.createElement('span');
      items.className = 'gdac-hint';
      items.textContent = (o.items || []).map((i) => `${i.title} (${i.termLabel})`).join('، ');
      const stateText = document.createElement('span');
      stateText.className = `gdac-status-text${o.status === 'active' ? '' : ' is-warning'}`;
      stateText.textContent =
        o.status === 'active'
          ? 'فعال شده — پنل اختصاصی آماده ورود است'
          : o.status === 'awaiting_support'
            ? 'ثبت‌شده — پشتیبانی به زودی با شما تماس خواهد گرفت'
            : 'ثبت‌شده (در انتظار بررسی پشتیبانی)';
      card.append(top, items, stateText);
      dom.ordersList.appendChild(card);
    }
  }
}

function populate(customer) {
  dom.heading.textContent = customer.centerName
    ? `${customer.centerName}`
    : customer.fullName || 'حساب کاربری من';
  if (customer.hasActiveTenant) {
    dom.dashBtn.href = customer.panelEnterUrl || '/api/customer/enter-panel';
    dom.dashBtn.textContent = `ورود به پنل (${customer.tenantPlanLabel || 'فعال'})`;
    dom.dashBtn.classList.remove('is-disabled');
    dom.dashBtn.removeAttribute('aria-disabled');
    dom.dashBtn.hidden = false;
  } else {
    dom.dashBtn.hidden = true;
  }
  dom.firstName.value = customer.firstName || '';
  dom.lastName.value = customer.lastName || '';
  dom.centerName.value = customer.centerName || '';
  dom.city.value = customer.city || '';
  dom.phone.value = customer.phone || '';
  dom.email.value = customer.email || '';
  setChannel(customer.preferredContact || 'phone');
  setLogo(customer.logoDataUrl || '');
  renderLists(customer);
}

function handleLogoUpload(file) {
  dom.error.textContent = '';
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    dom.error.textContent = 'فقط تصویر PNG، JPG یا WebP مجاز است.';
    return;
  }
  if (file.size > 180 * 1024) {
    dom.error.textContent = 'حجم تصویر نباید بیشتر از ۱۸۰ کیلوبایت باشد.';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.removeLogo = false;
    setLogo(String(reader.result || ''));
  };
  reader.readAsDataURL(file);
}

async function init() {
  applyTheme(document.documentElement.getAttribute('data-theme'));
  dom.themeBtn?.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'light' ? 'dark' : 'light');
  });

  const session = await fetchCustomerSession();
  if (!session?.authenticated || !session.customer) {
    window.location.href = '/login.html?tab=customer&return=%2Fprofile.html';
    return;
  }

  dom.loading.hidden = true;
  dom.main.hidden = false;
  populate(session.customer);

  dom.channelGroup?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-channel]');
    if (btn) setChannel(btn.dataset.channel);
  });

  dom.logoInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleLogoUpload(file);
  });

  dom.logoRemoveBtn?.addEventListener('click', () => {
    state.removeLogo = true;
    setLogo('');
    dom.logoInput.value = '';
  });

  dom.form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    dom.error.textContent = '';
    dom.success.hidden = true;
    const check = validateCustomerProfile({
      firstName: dom.firstName.value,
      lastName: dom.lastName.value,
      centerName: dom.centerName.value,
      phone: dom.phone.value,
      email: dom.email.value,
      city: dom.city.value,
      logoDataUrl: state.logoDataUrl,
      preferredContact: state.preferredContact,
    });
    if (!check.ok) {
      dom.error.textContent = Object.values(check.errors)[0];
      return;
    }

    dom.saveBtn.disabled = true;
    try {
      const res = await fetch('/api/customer/profile', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...check.normalized,
          removeLogo: state.removeLogo,
          returnUrl: safeReturn,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dom.error.textContent = data.error || 'خطا در ذخیره پروفایل.';
        return;
      }
      state.removeLogo = false;
      if (safeReturn) {
        window.location.href = safeReturn;
        return;
      }
      populate(data.customer);
      dom.success.hidden = false;
    } catch {
      dom.error.textContent = 'ارتباط با سرور برقرار نشد.';
    } finally {
      dom.saveBtn.disabled = false;
    }
  });

  dom.logoutBtn?.addEventListener('click', async () => {
    try {
      await fetch('/api/customer/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {}
    window.location.href = '/login.html?tab=customer';
  });
}

init();
