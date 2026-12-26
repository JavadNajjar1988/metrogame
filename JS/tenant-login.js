/**
 * Unified Login & Expandable Customer Registration Controller (/login.html)
 * Default view: Single clean "ورود" card (accepts staff, registered customers with password, or tenants).
 * Clicking "ثبت‌نام" (or "ورود سریع با کد یکبار مصرف") reveals the Path A OTP & profile completion flow,
 * then redirects directly to /checkout.html?plan=<tierId> (or /landing#pricing) without a shopping cart.
 */

import {
  sanitizeReturnUrl,
  parseIdentifier,
  normalizeOtpCode,
  isValidOtpCode,
  validateCustomerProfile,
  getPlanById,
  formatToman,
  toPersianDigits,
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

const params = new URLSearchParams(window.location.search);
const requestedMode = params.get('mode') || '';
const requestedStep = params.get('step') || '';
const selectedPlan = getPlanById(params.get('plan') || '');
const tenantSlug = String(params.get('tenant') || '').trim().toLowerCase();
const rawReturn = params.get('return') || '';
const safeReturn = rawReturn ? sanitizeReturnUrl(rawReturn, '/landing#pricing') : '';
const effectiveReturn =
  safeReturn || (selectedPlan ? `/checkout.html?plan=${encodeURIComponent(selectedPlan.id)}` : '');

const THEME_KEY = 'mg_theme_v1';
const state = {
  view: 'login', // 'login' | 'register'
  identifier: '',
  method: '',
  devOtp: '',
  resendTimer: null,
  resendSec: 0,
  preferredContact: 'phone',
  logoDataUrl: '',
  removeLogo: false,
};

const dom = {
  themeBtn: document.getElementById('themeToggleBtn'),
  sunIcon: document.getElementById('themeSunIcon'),
  moonIcon: document.getElementById('themeMoonIcon'),
  pageEyebrow: document.getElementById('pageEyebrow'),
  pageTitle: document.getElementById('pageMainTitle'),
  pageSubtitle: document.getElementById('pageMainSubtitle'),
  planBanner: document.getElementById('selectedPlanBanner'),
  shell: document.getElementById('authShell'),

  // Single unified Login card
  loginCard: document.getElementById('loginCard'),
  tenantNotice: document.getElementById('tenantNotice'),
  loginForm: document.getElementById('unifiedLoginForm'),
  loginIdentifier: document.getElementById('loginIdentifier'),
  loginPassword: document.getElementById('loginPassword'),
  loginError: document.getElementById('loginError'),
  loginSubmitBtn: document.getElementById('loginSubmitBtn'),
  openRegisterBtn: document.getElementById('openRegisterBtn'),
  openOtpLoginBtn: document.getElementById('openOtpLoginBtn'),

  // Path A Register card
  registerCard: document.getElementById('registerCard'),
  registerTitle: document.getElementById('registerCardTitle'),
  registerSub: document.getElementById('registerCardSub'),
  backToLoginBtn: document.getElementById('backToLoginBtn'),
  registerFooterLogin: document.getElementById('registerFooterLogin'),
  stepEls: Array.from(document.querySelectorAll('[data-step-indicator]')),

  otpRequestForm: document.getElementById('otpRequestForm'),
  custIdentifier: document.getElementById('custIdentifier'),
  otpRequestError: document.getElementById('otpRequestError'),
  otpRequestBtn: document.getElementById('otpRequestBtn'),

  otpVerifyForm: document.getElementById('otpVerifyForm'),
  otpSentNotice: document.getElementById('otpSentNotice'),
  devOtpBox: document.getElementById('devOtpBox'),
  devOtpCode: document.getElementById('devOtpCode'),
  fillDevOtpBtn: document.getElementById('fillDevOtpBtn'),
  otpCodeInput: document.getElementById('otpCodeInput'),
  otpVerifyError: document.getElementById('otpVerifyError'),
  otpVerifyBtn: document.getElementById('otpVerifyBtn'),
  changeIdentifierBtn: document.getElementById('changeIdentifierBtn'),
  resendOtpBtn: document.getElementById('resendOtpBtn'),

  profileForm: document.getElementById('profileCompleteForm'),
  logoInput: document.getElementById('profileLogoInput'),
  logoPreviewImg: document.getElementById('profileLogoPreviewImg'),
  logoPlaceholder: document.getElementById('profileLogoPlaceholder'),
  logoRemoveBtn: document.getElementById('profileLogoRemoveBtn'),
  profFirstName: document.getElementById('profFirstName'),
  profLastName: document.getElementById('profLastName'),
  profCenterName: document.getElementById('profCenterName'),
  profCity: document.getElementById('profCity'),
  profPhone: document.getElementById('profPhone'),
  profEmail: document.getElementById('profEmail'),
  profPassword: document.getElementById('profPassword'),
  channelGroup: document.getElementById('profileChannelGroup'),
  profileError: document.getElementById('profileCompleteError'),
  profileBtn: document.getElementById('profileCompleteBtn'),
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

function showView(view, { intent = 'register', step = 1 } = {}) {
  state.view = view === 'register' ? 'register' : 'login';
  const isRegister = state.view === 'register';

  dom.loginCard.hidden = isRegister;
  dom.registerCard.hidden = !isRegister;
  dom.shell.classList.toggle('is-wide', isRegister);

  if (isRegister) {
    dom.pageEyebrow.textContent = intent === 'otp' ? 'ورود سریع با کد تایید' : 'ایجاد حساب مشتری';
    dom.pageTitle.textContent = intent === 'otp' ? 'ورود با کد یکبار مصرف' : 'ثبت‌نام';
    dom.pageSubtitle.textContent =
      intent === 'otp'
        ? 'با شماره موبایل یا ایمیل خود کد تایید ۶ رقمی دریافت کنید.'
        : 'ثبت‌نام اولیه را با موبایل یا ایمیل انجام دهید تا بتوانید پلن و پنل مورد نیاز خود را خریداری کنید.';
    dom.registerTitle.textContent = intent === 'otp' ? 'ورود با کد تایید' : 'ایجاد حساب کاربری';
    setCustomerStep(step);
    if (step === 1) dom.custIdentifier?.focus();
    if (step === 3) dom.profFirstName?.focus();
  } else {
    dom.pageEyebrow.textContent = 'حساب کاربری مترو گیم';
    dom.pageTitle.textContent = 'ورود';
    dom.pageSubtitle.textContent = 'نام کاربری، شماره موبایل یا ایمیل و رمز عبور خود را وارد کنید.';
    dom.loginIdentifier?.focus();
  }
}

function setCustomerStep(stepNumber) {
  dom.otpRequestForm.hidden = stepNumber !== 1;
  dom.otpVerifyForm.hidden = stepNumber !== 2;
  dom.profileForm.hidden = stepNumber !== 3;
  if (dom.registerFooterLogin) dom.registerFooterLogin.hidden = stepNumber === 3;
  dom.stepEls.forEach((el) => {
    const n = Number(el.dataset.stepIndicator);
    el.classList.toggle('is-active', n === stepNumber);
    el.classList.toggle('is-done', n < stepNumber);
  });
}

function setPreferredChannel(channel) {
  state.preferredContact = ['phone', 'whatsapp', 'telegram'].includes(channel) ? channel : 'phone';
  dom.channelGroup?.querySelectorAll('[data-channel]').forEach((btn) => {
    const active = btn.dataset.channel === state.preferredContact;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function setLogoPreview(dataUrl) {
  state.logoDataUrl = dataUrl || '';
  if (state.logoDataUrl) {
    dom.logoPreviewImg.src = state.logoDataUrl;
    dom.logoPreviewImg.hidden = false;
    dom.logoPlaceholder.hidden = true;
    dom.logoRemoveBtn.hidden = false;
  } else {
    dom.logoPreviewImg.src = '';
    dom.logoPreviewImg.hidden = true;
    dom.logoPlaceholder.hidden = false;
    dom.logoRemoveBtn.hidden = true;
  }
}

function populateProfileForm(customer) {
  if (!customer) return;
  dom.profFirstName.value = customer.firstName || '';
  dom.profLastName.value = customer.lastName || '';
  dom.profCenterName.value = customer.centerName || '';
  dom.profCity.value = customer.city || '';
  dom.profPhone.value = customer.phone || '';
  dom.profEmail.value = customer.email || '';
  setPreferredChannel(customer.preferredContact || 'phone');
  setLogoPreview(customer.logoDataUrl || '');
}

function startResendCountdown(seconds = 60) {
  clearInterval(state.resendTimer);
  state.resendSec = seconds;
  dom.resendOtpBtn.disabled = true;
  dom.resendOtpBtn.textContent = `ارسال مجدد (${toPersianDigits(state.resendSec)})`;
  state.resendTimer = setInterval(() => {
    state.resendSec -= 1;
    if (state.resendSec <= 0) {
      clearInterval(state.resendTimer);
      dom.resendOtpBtn.disabled = false;
      dom.resendOtpBtn.textContent = 'ارسال مجدد کد';
      return;
    }
    dom.resendOtpBtn.textContent = `ارسال مجدد (${toPersianDigits(state.resendSec)})`;
  }, 1000);
}

async function requestOtp(rawIdentifier) {
  const parsed = parseIdentifier(rawIdentifier);
  if (!parsed.ok) {
    dom.otpRequestError.textContent = parsed.error;
    return false;
  }
  dom.otpRequestError.textContent = '';
  dom.otpVerifyError.textContent = '';
  dom.otpRequestBtn.disabled = true;
  try {
    const res = await fetch('/api/customer/otp/request', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: parsed.value }),
    });
    const data = await res.json();
    if (!res.ok) {
      dom.otpRequestError.textContent = data.error || 'ارسال کد تایید ناموفق بود.';
      return false;
    }
    state.identifier = data.identifier || parsed.value;
    state.method = data.method || parsed.method;
    state.devOtp = data.devOtp || '';

    if (dom.otpSentNotice) {
      dom.otpSentNotice.textContent = '';
      const prefix = document.createTextNode('کد تایید ۶ رقمی برای ');
      const bdi = document.createElement('bdi');
      bdi.dir = 'ltr';
      bdi.textContent = String(data.maskedIdentifier || '');
      const suffix = document.createTextNode(
        ` آماده شد. ${data.method === 'email' ? '(روش: ایمیل)' : '(روش: پیامک)'}`
      );
      dom.otpSentNotice.append(prefix, bdi, suffix);
    }
    if (data.devMode && data.devOtp) {
      dom.devOtpCode.textContent = data.devOtp;
      dom.devOtpBox.hidden = false;
    } else {
      dom.devOtpBox.hidden = true;
    }
    dom.otpCodeInput.value = '';
    setCustomerStep(2);
    startResendCountdown(60);
    dom.otpCodeInput.focus();
    return true;
  } catch {
    dom.otpRequestError.textContent = 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.';
    return false;
  } finally {
    dom.otpRequestBtn.disabled = false;
  }
}

function handleLogoFile(file) {
  dom.profileError.textContent = '';
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    dom.profileError.textContent = 'فرمت لوگو باید PNG، JPG یا WebP باشد.';
    return;
  }
  if (file.size > 180 * 1024) {
    dom.profileError.textContent = 'حجم تصویر لوگو نباید بیشتر از ۱۸۰ کیلوبایت باشد.';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.removeLogo = false;
    setLogoPreview(String(reader.result || ''));
  };
  reader.readAsDataURL(file);
}

async function initLegacyTenantNotice() {
  if (!tenantSlug) return;
  dom.tenantNotice.hidden = false;
  try {
    const res = await fetch(`/api/tenant/public?slug=${encodeURIComponent(tenantSlug)}`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.tenant) {
      dom.tenantNotice.textContent = data.error || 'پنل اختصاصی مورد نظر یافت نشد.';
      return;
    }
    dom.tenantNotice.textContent = `ورود به پنل اختصاصی ${data.tenant.centerName} (${data.tenant.planLabel || ''})`;
  } catch {
    dom.tenantNotice.textContent = 'خطا در دریافت اطلاعات پنل اختصاصی.';
  }
}

function bindEvents() {
  dom.themeBtn?.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'light' ? 'dark' : 'light');
  });

  // Switch between single Login card and Path A Registration card
  dom.openRegisterBtn?.addEventListener('click', () => showView('register', { intent: 'register', step: 1 }));
  dom.openOtpLoginBtn?.addEventListener('click', () => showView('register', { intent: 'otp', step: 1 }));
  dom.backToLoginBtn?.addEventListener('click', () => {
    clearInterval(state.resendTimer);
    showView('login');
  });

  // Unified Login Form submission (staff -> /control-center, customer -> checkout/profile, tenant -> /)
  dom.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    dom.loginError.textContent = '';
    const identifier = dom.loginIdentifier.value.trim();
    const password = dom.loginPassword.value;
    if (!identifier || !password) {
      dom.loginError.textContent = 'نام کاربری (یا موبایل / ایمیل) و رمز عبور را وارد کنید.';
      return;
    }
    dom.loginSubmitBtn.disabled = true;
    try {
      const endpoint = tenantSlug ? '/api/tenant/login' : '/api/auth/login';
      const payload = tenantSlug
        ? { slug: tenantSlug, username: identifier, password }
        : {
            username: identifier,
            password,
            returnUrl: effectiveReturn,
          };
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        dom.loginError.textContent = data.error || 'نام کاربری یا رمز عبور نادرست است.';
        return;
      }
      if (data.role === 'customer' && data.profileComplete === false) {
        populateProfileForm(data.customer);
        showView('register', { intent: 'register', step: 3 });
        return;
      }
      if (data.role === 'staff') {
        window.location.href = data.redirectTo || '/control-center';
        return;
      }
      if (data.role === 'tenant' || tenantSlug) {
        window.location.href = data.redirectUrl || data.redirectTo || '/';
        return;
      }
      window.location.href = sanitizeReturnUrl(effectiveReturn || data.redirectTo, '/landing#pricing');
    } catch {
      dom.loginError.textContent = 'ارتباط با سرور برقرار نشد.';
    } finally {
      dom.loginSubmitBtn.disabled = false;
    }
  });

  // Path A: OTP request
  dom.otpRequestForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await requestOtp(dom.custIdentifier.value);
  });

  dom.fillDevOtpBtn?.addEventListener('click', () => {
    if (state.devOtp) {
      dom.otpCodeInput.value = state.devOtp;
      dom.otpCodeInput.focus();
    }
  });

  dom.changeIdentifierBtn?.addEventListener('click', () => {
    clearInterval(state.resendTimer);
    dom.otpVerifyError.textContent = '';
    setCustomerStep(1);
    dom.custIdentifier.focus();
  });

  dom.resendOtpBtn?.addEventListener('click', async () => {
    if (state.identifier) {
      await requestOtp(state.identifier);
    }
  });

  // Path A: OTP verify
  dom.otpVerifyForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    dom.otpVerifyError.textContent = '';
    const code = normalizeOtpCode(dom.otpCodeInput.value);
    if (!isValidOtpCode(code)) {
      dom.otpVerifyError.textContent = 'لطفاً کد ۶ رقمی معتبر وارد کنید.';
      dom.otpCodeInput.focus();
      return;
    }
    dom.otpVerifyBtn.disabled = true;
    try {
      const res = await fetch('/api/customer/otp/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: state.identifier,
          code,
          returnUrl: effectiveReturn,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dom.otpVerifyError.textContent = data.error || 'کد تایید معتبر نیست.';
        return;
      }
      clearInterval(state.resendTimer);
      if (!data.profileComplete) {
        populateProfileForm(data.customer);
        setCustomerStep(3);
        dom.profFirstName.focus();
        return;
      }
      window.location.href = sanitizeReturnUrl(effectiveReturn || data.redirectTo, '/landing#pricing');
    } catch {
      dom.otpVerifyError.textContent = 'ارتباط با سرور برقرار نشد.';
    } finally {
      dom.otpVerifyBtn.disabled = false;
    }
  });

  // Path A: Profile completion
  dom.channelGroup?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-channel]');
    if (btn) setPreferredChannel(btn.dataset.channel);
  });

  dom.logoInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleLogoFile(file);
  });

  dom.logoRemoveBtn?.addEventListener('click', () => {
    state.removeLogo = true;
    setLogoPreview('');
    dom.logoInput.value = '';
  });

  dom.profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    dom.profileError.textContent = '';
    const check = validateCustomerProfile({
      firstName: dom.profFirstName.value,
      lastName: dom.profLastName.value,
      centerName: dom.profCenterName.value,
      phone: dom.profPhone.value,
      email: dom.profEmail.value,
      city: dom.profCity.value,
      logoDataUrl: state.logoDataUrl,
      preferredContact: state.preferredContact,
    });
    if (!check.ok) {
      dom.profileError.textContent = Object.values(check.errors)[0];
      return;
    }
    const password = dom.profPassword.value.trim();
    if (password && password.length < 6) {
      dom.profileError.textContent = 'رمز عبور باید حداقل ۶ کاراکتر باشد.';
      return;
    }

    dom.profileBtn.disabled = true;
    try {
      const targetReturn = effectiveReturn || '/landing#pricing';
      const res = await fetch('/api/customer/profile', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...check.normalized,
          password,
          removeLogo: state.removeLogo,
          returnUrl: targetReturn,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        dom.profileError.textContent = data.error || 'ذخیره اطلاعات ناموفق بود.';
        return;
      }
      window.location.href = sanitizeReturnUrl(effectiveReturn || data.redirectTo, targetReturn);
    } catch {
      dom.profileError.textContent = 'ارتباط با سرور برقرار نشد.';
    } finally {
      dom.profileBtn.disabled = false;
    }
  });
}

async function init() {
  applyTheme(document.documentElement.getAttribute('data-theme'));
  bindEvents();

  if (selectedPlan && dom.planBanner) {
    dom.planBanner.textContent = `پلن انتخابی شما: ${selectedPlan.title} (${formatToman(selectedPlan.monthlyPrice)} / ماه). پس از ثبت‌نام و تکمیل اطلاعات پروفایل، مستقیماً به صفحه پرداخت هدایت می‌شوید.`;
    dom.planBanner.hidden = false;
  }

  if (tenantSlug) {
    showView('login');
    await initLegacyTenantNotice();
    return;
  }

  if (requestedMode === 'register' || requestedMode === 'otp' || requestedStep === 'profile') {
    showView('register', {
      intent: requestedMode === 'otp' ? 'otp' : 'register',
      step: requestedStep === 'profile' ? 3 : 1,
    });
  } else {
    showView('login');
  }

  // If a customer is already signed in, jump directly to profile completion or checkout
  const session = await fetchCustomerSession();
  if (session?.authenticated && session.customer) {
    if (!session.profileComplete && (requestedStep === 'profile' || selectedPlan)) {
      populateProfileForm(session.customer);
      showView('register', { intent: 'register', step: 3 });
    } else if (effectiveReturn && session.profileComplete) {
      window.location.href = effectiveReturn;
    }
  }
}

init();
