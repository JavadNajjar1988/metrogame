/**
 * Game District / Metro Game — Pure Auth, Profile, Cart, Pricing & RBAC Logic
 * Strictly decoupled from DOM and Node I/O so it runs identically in browser,
 * Node server, and unit tests (`node --test`).
 */

export const PLAN_CATALOG = Object.freeze([
  Object.freeze({
    id: 'standard',
    controlCenterId: 'basic',
    persianName: 'عادی',
    title: 'پلن عادی',
    subtitle: 'شروع منظم عملیات سالن',
    monthlyPrice: 990000,
    termLabel: 'ماهانه · تعرفه پایه قابل تنظیم',
    currency: 'تومان',
    featured: false,
  }),
  Object.freeze({
    id: 'silver',
    controlCenterId: 'silver',
    persianName: 'نقره‌ای',
    title: 'پلن نقره‌ای',
    subtitle: 'رشد و وفادارسازی مشتریان',
    monthlyPrice: 1490000,
    termLabel: 'ماهانه · تعرفه پایه قابل تنظیم',
    currency: 'تومان',
    featured: false,
  }),
  Object.freeze({
    id: 'gold',
    controlCenterId: 'gold',
    persianName: 'طلایی',
    title: 'پلن طلایی',
    subtitle: 'چیدمان سه‌بعدی و رقابت شبکه',
    monthlyPrice: 2290000,
    termLabel: 'ماهانه · تعرفه پایه قابل تنظیم',
    currency: 'تومان',
    featured: false,
  }),
  Object.freeze({
    id: 'ultimate',
    controlCenterId: 'ultimate',
    persianName: 'ویژه',
    title: 'پلن ویژه',
    subtitle: 'نسخه کامل و پرچم‌دار',
    monthlyPrice: 3490000,
    termLabel: 'ماهانه · تعرفه پایه قابل تنظیم',
    currency: 'تومان',
    featured: true,
  }),
]);

export const CONTACT_CHANNELS = Object.freeze([
  Object.freeze({ id: 'phone', label: 'تماس تلفنی' }),
  Object.freeze({ id: 'whatsapp', label: 'واتساپ' }),
  Object.freeze({ id: 'telegram', label: 'تلگرام' }),
]);

export const VALID_CONTACT_CHANNEL_IDS = new Set(CONTACT_CHANNELS.map((c) => c.id));
export const MAX_LOGO_DATA_URL_LENGTH = 260 * 1024;
export const MAX_CART_QUANTITY = 12;

const PERSIAN_DIGIT_MAP = Object.freeze({
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
});

const LATIN_TO_PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toAsciiDigits(value) {
  return String(value ?? '').replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_DIGIT_MAP[ch] ?? ch);
}

export function toPersianDigits(value) {
  return String(value ?? '').replace(/\d/g, (d) => LATIN_TO_PERSIAN_DIGITS[Number(d)] ?? d);
}

export function formatToman(amount) {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  const formatted = num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '،');
  return `${toPersianDigits(formatted)} تومان`;
}

export function normalizePlanId(planId) {
  const key = String(planId ?? '').trim().toLowerCase();
  if (key === 'basic') return 'standard';
  if (PLAN_CATALOG.some((p) => p.id === key)) return key;
  return '';
}

export function getPlanById(planId) {
  const normalized = normalizePlanId(planId);
  return PLAN_CATALOG.find((p) => p.id === normalized) || null;
}

export function toControlCenterPlanId(planId) {
  const plan = getPlanById(planId);
  return plan ? plan.controlCenterId : 'basic';
}

export function fromControlCenterPlanId(ccPlanId) {
  const key = String(ccPlanId ?? '').trim().toLowerCase();
  if (key === 'basic') return 'standard';
  return normalizePlanId(key) || 'standard';
}

export function normalizePhone(raw) {
  const cleaned = toAsciiDigits(raw).replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+98')) return `0${cleaned.slice(3)}`;
  if (cleaned.startsWith('0098')) return `0${cleaned.slice(4)}`;
  if (cleaned.startsWith('98') && cleaned.length === 12) return `0${cleaned.slice(2)}`;
  if (cleaned.startsWith('9') && cleaned.length === 10) return `0${cleaned}`;
  return cleaned;
}

export function isValidPhone(raw) {
  const phone = normalizePhone(raw);
  return /^09\d{9}$/.test(phone);
}

export function normalizeEmail(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

export function isValidEmail(raw) {
  const email = normalizeEmail(raw);
  if (!email || email.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function parseIdentifier(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, method: '', value: '', error: 'شماره موبایل یا ایمیل خود را وارد کنید.' };
  }
  if (trimmed.includes('@')) {
    const email = normalizeEmail(trimmed);
    if (!isValidEmail(email)) {
      return { ok: false, method: 'email', value: '', error: 'نشانی ایمیل واردشده معتبر نیست.' };
    }
    return { ok: true, method: 'email', value: email, error: '' };
  }
  const phone = normalizePhone(trimmed);
  if (!isValidPhone(phone)) {
    return { ok: false, method: 'phone', value: '', error: 'شماره موبایل (مانند 09123456789) یا ایمیل معتبر وارد کنید.' };
  }
  return { ok: true, method: 'phone', value: phone, error: '' };
}

export function maskIdentifier(method, value) {
  if (method === 'email') {
    const [local, domain] = String(value || '').split('@');
    if (!local || !domain) return String(value || '');
    const visible = local.slice(0, Math.min(2, local.length));
    return `${visible}***@${domain}`;
  }
  const phone = normalizePhone(value);
  if (phone.length === 11) {
    return `${phone.slice(0, 4)}***${phone.slice(7)}`;
  }
  return phone;
}

export function normalizeOtpCode(raw) {
  return toAsciiDigits(raw).replace(/\D/g, '').slice(0, 6);
}

export function isValidOtpCode(raw) {
  return /^\d{6}$/.test(normalizeOtpCode(raw));
}

export function isSafeLogoDataUrl(dataUrl) {
  if (!dataUrl) return true;
  if (typeof dataUrl !== 'string') return false;
  if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) return false;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
}

export function normalizePreferredContact(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  if (VALID_CONTACT_CHANNEL_IDS.has(val)) return val;
  return 'phone';
}

export function validateCustomerProfile(input = {}) {
  const firstName = String(input.firstName ?? '').trim().slice(0, 80);
  const lastName = String(input.lastName ?? '').trim().slice(0, 80);
  const centerName = String(input.centerName ?? '').trim().slice(0, 120);
  const phone = normalizePhone(input.phone ?? '');
  const email = normalizeEmail(input.email ?? '');
  const city = String(input.city ?? '').trim().slice(0, 80);
  const logoDataUrl = String(input.logoDataUrl ?? '').trim();
  const preferredContact = normalizePreferredContact(input.preferredContact);

  const errors = {};
  if (firstName.length < 2) {
    errors.firstName = 'نام مدیر باید حداقل ۲ کاراکتر باشد.';
  }
  if (lastName.length < 2) {
    errors.lastName = 'نام خانوادگی مدیر باید حداقل ۲ کاراکتر باشد.';
  }
  if (centerName.length < 2) {
    errors.centerName = 'نام گیم‌نت یا مرکز بازی را وارد کنید.';
  }
  if (!isValidPhone(phone)) {
    errors.phone = 'شماره موبایل معتبر ۱۱ رقمی (شروع با 09) وارد کنید.';
  }
  if (email && !isValidEmail(email)) {
    errors.email = 'نشانی ایمیل واردشده معتبر نیست.';
  }
  if (city.length < 2) {
    errors.city = 'نام شهر را وارد کنید.';
  }
  if (logoDataUrl && !isSafeLogoDataUrl(logoDataUrl)) {
    errors.logoDataUrl = 'تصویر لوگو باید PNG، JPG یا WebP با حجم مجاز باشد.';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalized: {
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`.trim(),
      centerName,
      phone,
      email,
      city,
      logoDataUrl,
      preferredContact,
    },
  };
}

export function isProfileComplete(profile) {
  if (!profile || typeof profile !== 'object') return false;
  return (
    String(profile.firstName ?? '').trim().length >= 2 &&
    String(profile.lastName ?? '').trim().length >= 2 &&
    String(profile.centerName ?? '').trim().length >= 2 &&
    isValidPhone(profile.phone) &&
    String(profile.city ?? '').trim().length >= 2 &&
    (!profile.email || isValidEmail(profile.email))
  );
}

export function mergeProfileDefaults(existing = {}, method = '', value = '') {
  const base = {
    firstName: String(existing.firstName ?? '').trim(),
    lastName: String(existing.lastName ?? '').trim(),
    centerName: String(existing.centerName ?? '').trim(),
    phone: existing.phone ? normalizePhone(existing.phone) : '',
    email: existing.email ? normalizeEmail(existing.email) : '',
    city: String(existing.city ?? '').trim(),
    logoDataUrl: isSafeLogoDataUrl(existing.logoDataUrl) ? String(existing.logoDataUrl ?? '') : '',
    preferredContact: normalizePreferredContact(existing.preferredContact),
  };
  if (method === 'phone' && !base.phone) {
    base.phone = normalizePhone(value);
  } else if (method === 'email' && !base.email) {
    base.email = normalizeEmail(value);
  }
  return base;
}

export function normalizeCartItems(items) {
  if (!Array.isArray(items)) return [];
  const map = new Map();
  for (const raw of items) {
    const planId = normalizePlanId(raw?.planId ?? raw?.id);
    if (!planId) continue;
    const rawQty = Number(raw?.quantity ?? raw?.months ?? 1);
    const qty = Number.isFinite(rawQty) ? Math.max(1, Math.min(MAX_CART_QUANTITY, Math.round(rawQty))) : 1;
    if (map.has(planId)) {
      map.set(planId, Math.min(MAX_CART_QUANTITY, map.get(planId) + qty));
    } else {
      map.set(planId, qty);
    }
  }
  return Array.from(map.entries()).map(([planId, quantity]) => ({ planId, quantity }));
}

export function addPlanToCart(items, planId, quantity = 1) {
  const validId = normalizePlanId(planId);
  if (!validId) return normalizeCartItems(items);
  const current = normalizeCartItems(items);
  const existing = current.find((it) => it.planId === validId);
  if (existing) {
    existing.quantity = Math.min(MAX_CART_QUANTITY, existing.quantity + Math.max(1, Math.round(Number(quantity) || 1)));
    return current;
  }
  return [...current, { planId: validId, quantity: Math.max(1, Math.min(MAX_CART_QUANTITY, Math.round(Number(quantity) || 1))) }];
}

export function updateCartItemQuantity(items, planId, quantity) {
  const validId = normalizePlanId(planId);
  const current = normalizeCartItems(items);
  const nextQty = Math.round(Number(quantity));
  if (!validId) return current;
  if (!Number.isFinite(nextQty) || nextQty <= 0) {
    return current.filter((it) => it.planId !== validId);
  }
  return current.map((it) =>
    it.planId === validId ? { ...it, quantity: Math.min(MAX_CART_QUANTITY, nextQty) } : it
  );
}

export function removePlanFromCart(items, planId) {
  const validId = normalizePlanId(planId);
  return normalizeCartItems(items).filter((it) => it.planId !== validId);
}

export function mergeCarts(serverItems, localItems) {
  const serverNorm = normalizeCartItems(serverItems);
  const localNorm = normalizeCartItems(localItems);
  const map = new Map();
  for (const item of serverNorm) {
    map.set(item.planId, item.quantity);
  }
  for (const item of localNorm) {
    // Preserve local selection without doubling identical plans unnecessarily
    if (!map.has(item.planId)) {
      map.set(item.planId, item.quantity);
    } else {
      map.set(item.planId, Math.max(map.get(item.planId), item.quantity));
    }
  }
  return Array.from(map.entries()).map(([planId, quantity]) => ({ planId, quantity }));
}

export function calculateCartSummary(items) {
  const normalized = normalizeCartItems(items);
  const enriched = normalized.map((entry) => {
    const plan = getPlanById(entry.planId);
    const unitPrice = plan.monthlyPrice;
    const lineTotal = unitPrice * entry.quantity;
    return {
      planId: plan.id,
      controlCenterId: plan.controlCenterId,
      persianName: plan.persianName,
      title: plan.title,
      subtitle: plan.subtitle,
      unitPrice,
      unitPriceFormatted: formatToman(unitPrice),
      quantity: entry.quantity,
      lineTotal,
      lineTotalFormatted: formatToman(lineTotal),
      termLabel: entry.quantity === 1 ? '۱ ماهه' : `${toPersianDigits(entry.quantity)} ماهه`,
    };
  });
  const subtotal = enriched.reduce((sum, item) => sum + item.lineTotal, 0);
  const totalMonths = enriched.reduce((sum, item) => sum + item.quantity, 0);
  return {
    items: enriched,
    itemCount: enriched.length,
    totalMonths,
    subtotal,
    total: subtotal,
    subtotalFormatted: formatToman(subtotal),
    totalFormatted: formatToman(subtotal),
    currency: 'تومان',
  };
}

export function sanitizeReturnUrl(raw, fallback = '/profile.html') {
  const candidate = String(raw ?? '').trim();
  if (!candidate) return fallback;
  if (!candidate.startsWith('/')) return fallback;
  if (candidate.startsWith('//')) return fallback;
  if (candidate.includes('\\') || /[\r\n\t]/.test(candidate)) return fallback;
  // Block redirecting customers into staff-only routes via return parameter
  if (/^\/control-center(\.html|\/|$|\?)/i.test(candidate)) return fallback;
  try {
    const parsed = new URL(candidate, 'https://local.invalid');
    if (parsed.origin !== 'https://local.invalid') return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function evaluateControlCenterAccess({
  isApi = false,
  isPublicApi = false,
  hasStaffSession = false,
  hasCustomerSession = false,
  hasTenantSession = false,
} = {}) {
  if (isPublicApi || hasStaffSession) {
    return { allow: true, status: 200, action: 'allow' };
  }
  if (hasCustomerSession || hasTenantSession) {
    return { allow: false, status: 403, action: 'deny_403' };
  }
  if (isApi) {
    return { allow: false, status: 401, action: 'deny_401' };
  }
  return { allow: false, status: 302, action: 'redirect_support_login' };
}
