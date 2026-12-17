/**
 * Metro Game Control Center — Pure Domain Logic Module
 * Strictly decoupled from DOM and Node I/O so every rule is unit-tested via node:test.
 */

export const NAVIGATION_SECTIONS = Object.freeze([
  { id: 'overview', label: 'پیشخوان', enLabel: 'Control Center Overview', subtitle: 'نمای کلی درخواست‌ها، تماس‌های امروز، اشتراک‌ها و تیکت‌های باز' },
  { id: 'requests', label: 'درخواست‌های خرید', enLabel: 'Purchase Requests', subtitle: 'مدیریت درخواست‌ها، ارجاع به کارشناس و پیگیری مراحل فروش' },
  { id: 'customers', label: 'مدیریت مشتریان', enLabel: 'Customer CRM', subtitle: 'پرونده کامل مشتریان، سوابق تماس، درخواست‌های فروش و تیکت‌های پشتیبانی' },
  { id: 'followups', label: 'تماس‌ها و پیگیری‌ها', enLabel: 'Calls & Follow-ups', subtitle: 'مدیریت تماس‌های معوق، برنامه پیگیری امروز و یادآورهای فروش' },
  { id: 'subscriptions', label: 'اشتراک‌ها', enLabel: 'Subscription Management', subtitle: 'مدیریت پلن‌های عادی، نقره‌ای، طلایی و ویژه و وضعیت تمدید و پرداخت' },
  { id: 'support', label: 'مرکز پشتیبانی', enLabel: 'Support Center', subtitle: 'رسیدگی به تیکت‌های مشتریان، اولویت‌بندی و ارجاع به تیم فنی' },
  { id: 'analytics', label: 'گزارش‌های فروش', enLabel: 'Sales Analytics', subtitle: 'آمار مراحل فروش، میزان تقاضای هر پلن و عملکرد تیم فروش' },
  { id: 'settings', label: 'تنظیمات', enLabel: 'Settings', subtitle: 'مدیریت تیم، سطوح دسترسی، اتصال فرم سایت و امنیت پنل' },
]);

export const INTERNAL_ROLES = Object.freeze({
  admin: {
    id: 'admin',
    label: 'مدیر پلتفرم',
    enLabel: 'Platform Administrator',
    description: 'دسترسی کامل به فروش، اشتراک‌ها، پشتیبانی، تخصیص تیم و تنظیمات امنیتی',
    permissions: Object.freeze([
      'view_all',
      'manage_requests',
      'assign_owner',
      'log_calls',
      'manage_followups',
      'move_pipeline',
      'verify_payment',
      'manage_subscriptions',
      'manage_tickets',
      'escalate_tickets',
      'view_analytics',
      'manage_settings',
    ]),
  },
  manager: {
    id: 'manager',
    label: 'مدیر فروش و پشتیبانی',
    enLabel: 'Sales & Support Manager',
    description: 'نظارت بر صف درخواست‌های بدون مسئول، تخصیص کارشناسان، تایید پرداخت و مدیریت ارجاعات',
    permissions: Object.freeze([
      'view_all',
      'manage_requests',
      'assign_owner',
      'log_calls',
      'manage_followups',
      'move_pipeline',
      'verify_payment',
      'manage_subscriptions',
      'manage_tickets',
      'escalate_tickets',
      'view_analytics',
    ]),
  },
  sales_rep: {
    id: 'sales_rep',
    label: 'کارشناس فروش',
    enLabel: 'Sales Representative',
    description: 'تماس با مشتریان، ثبت نتایج مکالمه، زمان‌بندی پیگیری، پیشبرد مراحل فروش و مشاهده پرونده مشتری',
    permissions: Object.freeze([
      'view_all',
      'manage_requests',
      'log_calls',
      'manage_followups',
      'move_pipeline',
      'view_analytics',
    ]),
  },
  finance: {
    id:'finance',label:'کارشناس مالی',enLabel:'Finance',description:'مشاهده اشتراک‌ها و تأیید پرداخت',
    permissions:Object.freeze(['view_all','verify_payment'])
  },
  support_rep: {
    id: 'support_rep',
    label: 'کارشناس پشتیبانی',
    enLabel: 'Support Representative',
    description: 'پاسخ‌گویی به تیکت‌های مشتریان، ثبت یادداشت داخلی، ارجاع فنی و مشاهده وضعیت اشتراک',
    permissions: Object.freeze([
      'view_all',
      'manage_tickets',
      'escalate_tickets',
      'log_calls',
      'manage_followups',
    ]),
  },
});

export const SALES_STATUSES = Object.freeze([
  { id: 'new_request', label: 'درخواست جدید', enLabel: 'New Request', tone: 'accent', pipelineStage: 'new_leads' },
  { id: 'assigned', label: 'ارجاع‌شده به کارشناس', enLabel: 'Assigned', tone: 'neutral', pipelineStage: 'new_leads' },
  { id: 'contact_attempted', label: 'در حال پیگیری تماس', enLabel: 'Contact Attempted', tone: 'info', pipelineStage: 'contacting' },
  { id: 'in_consultation', label: 'در حال مشاوره', enLabel: 'In Consultation', tone: 'info', pipelineStage: 'consultation' },
  { id: 'proposal_sent', label: 'پیشنهاد ارسال‌شده', enLabel: 'Proposal Sent', tone: 'accent', pipelineStage: 'proposal' },
  { id: 'awaiting_decision', label: 'در انتظار تصمیم مشتری', enLabel: 'Awaiting Customer Decision', tone: 'warning', pipelineStage: 'negotiation' },
  { id: 'awaiting_payment', label: 'در انتظار پرداخت', enLabel: 'Awaiting Payment', tone: 'warning', pipelineStage: 'awaiting_payment' },
  { id: 'won', label: 'خرید موفق', enLabel: 'Completed / Won', tone: 'success', pipelineStage: 'won' },
  { id: 'lost', label: 'بسته‌شده / انصراف', enLabel: 'Closed / Lost', tone: 'danger', pipelineStage: 'lost' },
]);

export const PIPELINE_STAGES = Object.freeze([
  { id: 'new_leads', label: 'درخواست‌های جدید', enLabel: 'New Leads', defaultStatus: 'new_request', tone: 'accent' },
  { id: 'contacting', label: 'تماس اولیه', enLabel: 'Contacting', defaultStatus: 'contact_attempted', tone: 'info' },
  { id: 'consultation', label: 'مشاوره و دمو', enLabel: 'Consultation', defaultStatus: 'in_consultation', tone: 'info' },
  { id: 'proposal', label: 'ارسال پیشنهاد', enLabel: 'Proposal', defaultStatus: 'proposal_sent', tone: 'accent' },
  { id: 'negotiation', label: 'مذاکره و تصمیم‌گیری', enLabel: 'Negotiation', defaultStatus: 'awaiting_decision', tone: 'warning' },
  { id: 'awaiting_payment', label: 'در انتظار پرداخت', enLabel: 'Awaiting Payment', defaultStatus: 'awaiting_payment', tone: 'warning' },
  { id: 'won', label: 'خرید موفق', enLabel: 'Won', defaultStatus: 'won', tone: 'success' },
  { id: 'lost', label: 'انصراف / بسته', enLabel: 'Lost', defaultStatus: 'lost', tone: 'danger' },
]);

export const CALL_OUTCOMES = Object.freeze([
  { id: 'answered', label: 'مشتری پاسخ داد', enLabel: 'Customer answered', tone: 'success', suggestsStatus: 'in_consultation' },
  { id: 'no_answer', label: 'بی‌پاسخ', enLabel: 'No answer', tone: 'warning', suggestsStatus: 'contact_attempted' },
  { id: 'busy', label: 'خط اشغال بود', enLabel: 'Busy', tone: 'warning', suggestsStatus: 'contact_attempted' },
  { id: 'callback_requested', label: 'درخواست تماس مجدد', enLabel: 'Requested callback', tone: 'info', suggestsStatus: 'contact_attempted' },
  { id: 'interested', label: 'علاقه‌مند به خرید', enLabel: 'Interested', tone: 'accent', suggestsStatus: 'in_consultation' },
  { id: 'not_interested', label: 'عدم تمایل', enLabel: 'Not interested', tone: 'danger', suggestsStatus: 'lost' },
  { id: 'more_info', label: 'درخواست اطلاعات بیشتر', enLabel: 'Requested more information', tone: 'info', suggestsStatus: 'proposal_sent' },
  { id: 'ready_to_purchase', label: 'آماده خرید و ثبت اشتراک', enLabel: 'Ready to purchase', tone: 'success', suggestsStatus: 'awaiting_payment' },
]);

export const SUBSCRIPTION_PLANS = Object.freeze({
  basic: {
    id: 'basic',
    label: 'عادی',
    enLabel: 'Basic',
    pricePlaceholder: 'بر اساس تعرفه مصوب',
    capabilities: Object.freeze([
      'مدیریت میزها و تایمر زنده ایستگاه‌ها',
      'تعرفه‌گذاری کنسول‌ها و تعداد دسته‌ها',
      'ثبت فاکتور بازی و تسویه پایه',
    ]),
  },
  silver: {
    id: 'silver',
    label: 'نقره‌ای',
    enLabel: 'Silver',
    pricePlaceholder: 'بر اساس تعرفه مصوب',
    capabilities: Object.freeze([
      'تمام امکانات پلن عادی',
      'مدیریت بوفه، موجودی و اتصال مستقیم به فاکتور میز',
      'پرونده مشتریان ثابت و ثبت بدهکاران',
    ]),
  },
  gold: {
    id: 'gold',
    label: 'طلایی',
    enLabel: 'Gold',
    pricePlaceholder: 'بر اساس تعرفه مصوب',
    capabilities: Object.freeze([
      'تمام امکانات پلن نقره‌ای',
      'گزارش‌های مالی تفکیکی و حسابرسی شیفت',
      'باشگاه مشتریان، کیف پول و تخفیف پلکانی',
      'تورنومنت‌های داخلی گیم‌نت',
    ]),
  },
  ultimate: {
    id: 'ultimate',
    label: 'ویژه',
    enLabel: 'Ultimate',
    pricePlaceholder: 'بر اساس تعرفه مصوب',
    capabilities: Object.freeze([
      'دسترسی کامل به تمام امکانات نرم‌افزار مترو گیم',
      'شبکه رقابت و تورنومنت بین گیم‌نت‌ها و چالش مستقیم',
      'چیدمان سه‌بعدی و پیست زنده پیشرفته سالن',
      'پشتیبانی اولویت‌دار و همراهی استقرار',
    ]),
  },
});

export const SUBSCRIPTION_STATUSES = Object.freeze([
  { id: 'inquiry', label: 'درخواست اولیه', enLabel: 'Purchase Inquiry', tone: 'neutral' },
  { id: 'awaiting_payment', label: 'در انتظار پرداخت', enLabel: 'Awaiting Payment', tone: 'warning' },
  { id: 'active', label: 'اشتراک فعال', enLabel: 'Active Subscription', tone: 'success' },
  { id: 'expiring', label: 'نزدیک به انقضا', enLabel: 'Expiring Subscription', tone: 'warning' },
  { id: 'expired', label: 'منقضی‌شده', enLabel: 'Expired Subscription', tone: 'danger' },
  { id:'suspended', label:'معلق', tone:'warning' },
  { id: 'cancelled', label: 'لغوشده', enLabel: 'Cancelled Subscription', tone: 'danger' },
]);

export const PAYMENT_STATUSES = Object.freeze([
  { id: 'not_requested', label: 'فاکتور صادر نشده', tone: 'neutral' },
  { id: 'pending_verification', label: 'در انتظار تایید پرداخت', tone: 'warning' },
  { id: 'verified', label: 'پرداخت تاییدشده', tone: 'success' },
  { id: 'overdue', label: 'معوق / ناموفق', tone: 'danger' },
]);

export const SUPPORT_STATUSES = Object.freeze([
  { id: 'new', label: 'جدید', enLabel: 'New', tone: 'accent' },
  { id: 'in_progress', label: 'در حال بررسی', enLabel: 'In Progress', tone: 'info' },
  { id: 'awaiting_customer', label: 'در انتظار پاسخ مشتری', enLabel: 'Awaiting Customer', tone: 'warning' },
  { id: 'escalated', label: 'ارجاع به تیم فنی', enLabel: 'Escalated', tone: 'danger' },
  { id: 'resolved', label: 'حل‌شده', enLabel: 'Resolved', tone: 'success' },
  { id: 'closed', label: 'بسته‌شده', enLabel: 'Closed', tone: 'neutral' },
]);

export const SUPPORT_PRIORITIES = Object.freeze([
  { id: 'low', label: 'عادی', tone: 'neutral' },
  { id: 'medium', label: 'متوسط', tone: 'info' },
  { id: 'high', label: 'بالا', tone: 'warning' },
  { id: 'urgent', label: 'فوری', tone: 'danger' },
]);

export const SUPPORT_CATEGORIES = Object.freeze([
  'پشتیبانی فنی',
  'درخواست ارتقای پلن',
  'مالی و تمدید اشتراک',
  'راهنما و آموزش',
  'گزارش خطا',
]);

export const REQUEST_SOURCES = Object.freeze([
  { id: 'landing_page', label: 'فرم سایت' },
  { id: 'inbound_call', label: 'تماس تلفنی مستقیم' },
  { id: 'referral', label: 'معرفی گیم‌نت دیگر' },
  { id: 'social_dm', label: 'تلگرام و شبکه‌های اجتماعی' },
]);

const SALES_STATUS_MAP = Object.fromEntries(SALES_STATUSES.map((s) => [s.id, s]));
const PIPELINE_STAGE_MAP = Object.fromEntries(PIPELINE_STAGES.map((s) => [s.id, s]));
const CALL_OUTCOME_MAP = Object.fromEntries(CALL_OUTCOMES.map((s) => [s.id, s]));
const SUBSCRIPTION_STATUS_MAP = Object.fromEntries(SUBSCRIPTION_STATUSES.map((s) => [s.id, s]));
const PAYMENT_STATUS_MAP = Object.fromEntries(PAYMENT_STATUSES.map((s) => [s.id, s]));
const SUPPORT_STATUS_MAP = Object.fromEntries(SUPPORT_STATUSES.map((s) => [s.id, s]));
const SUPPORT_PRIORITY_MAP = Object.fromEntries(SUPPORT_PRIORITIES.map((s) => [s.id, s]));
const REQUEST_SOURCE_MAP = Object.fromEntries(REQUEST_SOURCES.map((s) => [s.id, s]));

export function getSalesStatusMeta(id) {
  return SALES_STATUS_MAP[id] || SALES_STATUSES[0];
}

export function getPipelineStageMeta(id) {
  return PIPELINE_STAGE_MAP[id] || PIPELINE_STAGES[0];
}

export function getCallOutcomeMeta(id) {
  return CALL_OUTCOME_MAP[id] || CALL_OUTCOMES[0];
}

export function getPlanMeta(id) {
  return SUBSCRIPTION_PLANS[id] || SUBSCRIPTION_PLANS.basic;
}

export function getSubscriptionStatusMeta(id) {
  return SUBSCRIPTION_STATUS_MAP[id] || SUBSCRIPTION_STATUSES[0];
}

export function getPaymentStatusMeta(id) {
  return PAYMENT_STATUS_MAP[id] || PAYMENT_STATUSES[0];
}

export function getSupportStatusMeta(id) {
  return SUPPORT_STATUS_MAP[id] || SUPPORT_STATUSES[0];
}

export function getSupportPriorityMeta(id) {
  return SUPPORT_PRIORITY_MAP[id] || SUPPORT_PRIORITIES[1];
}

export function getRequestSourceLabel(id) {
  return REQUEST_SOURCE_MAP[id]?.label || String(id || 'نامشخص');
}

export function getRoleMeta(roleId) {
  return INTERNAL_ROLES[roleId] || INTERNAL_ROLES.sales_rep;
}

export function hasRolePermission(roleId, permission) {
  const role = INTERNAL_ROLES[roleId];
  if (!role) return false;
  return role.permissions.includes(permission);
}

/**
 * Sanitizes phone numbers strictly for tel: links (only digits, leading +, spaces/dashes stripped).
 */
export function sanitizePhoneForDialer(phone) {
  const raw = String(phone ?? '').trim();
  const normalized = raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\d+]/g, '');
  if (!normalized || normalized === '+') return '';
  if (normalized.startsWith('+')) {
    return '+' + normalized.slice(1).replace(/\+/g, '');
  }
  return normalized.replace(/\+/g, '');
}

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;

/**
 * Normalizes a login username (converts Persian/Arabic numerals, trims, strips optional leading @, lowercases).
 */
export function normalizeUsername(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/^@+/, '')
    .toLowerCase();
}

/**
 * Checks whether a normalized username conforms to the strict Control Center login username policy.
 */
export function isValidUsername(raw) {
  const normalized = normalizeUsername(raw);
  return USERNAME_PATTERN.test(normalized);
}

/**
 * Validates and normalizes team member creation/update payloads (including unique username & optional password).
 */
export function validateTeamMemberInput(input = {}, existingTeam = [], editingId = null) {
  const errors = {};
  const name = String(input.name ?? '').trim().slice(0, 80);
  const title = String(input.title ?? '').trim().slice(0, 80);
  const email = String(input.email ?? '').trim().slice(0, 120);
  const role = INTERNAL_ROLES[input.role] ? input.role : 'sales_rep';
  const rawUsername = String(input.username ?? '').trim();
  const username = rawUsername ? normalizeUsername(rawUsername) : '';
  const password = String(input.password ?? '').trim();
  const active = input.active !== undefined ? Boolean(input.active) : true;
  const clearCustomPassword = Boolean(input.clearCustomPassword);

  if (name.length < 2) {
    errors.name = 'نام و نام خانوادگی عضو تیم را وارد کنید (حداقل ۲ کاراکتر).';
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'نشانی ایمیل سازمانی معتبر نیست.';
  }
  if (username) {
    if (!USERNAME_PATTERN.test(username)) {
      errors.username = 'نام کاربری باید ۳ تا ۳۲ کاراکتر و شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.';
    } else {
      const duplicate = (existingTeam || []).some(
        (m) => m.id !== editingId && normalizeUsername(m.username) === username
      );
      if (duplicate) {
        errors.username = 'این نام کاربری قبلاً برای عضو دیگری ثبت شده است.';
      }
    }
  }
  if (password && (password.length < 8 || password.length > 128)) {
    errors.password = 'رمز عبور اختصاصی باید بین ۸ تا ۱۲۸ کاراکتر باشد.';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalized: {
      name,
      title: title || INTERNAL_ROLES[role].label,
      email,
      role,
      username,
      password,
      active,
      clearCustomPassword,
    },
  };
}

const SAFE_LOGO_DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;
const MAX_LOGO_BYTES = 160 * 1024;
const ALLOWED_CONTACT_CHANNELS = new Set(['phone', 'telegram', 'whatsapp']);

/**
 * Verifies a client-supplied or stored logo data URL is strictly a raster PNG/JPEG/WebP image within size limits.
 */
export function isSafeLogoDataUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return false;
  const match = SAFE_LOGO_DATA_URL_PATTERN.exec(value);
  if (!match) return false;
  const approxBytes = Math.floor((match[2].length * 3) / 4);
  return approxBytes > 0 && approxBytes <= MAX_LOGO_BYTES;
}

/**
 * Validates and normalizes an incoming purchase / consultation request.
 */
export function validatePurchaseRequestInput(input = {}) {
  const errors = {};
  const customerName = String(input.customerName ?? '').trim().slice(0, 100);
  const centerName = String(input.centerName ?? '').trim().slice(0, 120);
  const city = String(input.city ?? '').trim().slice(0, 60);
  const phone = String(input.phone ?? '').trim().slice(0, 32);
  const dialable = sanitizePhoneForDialer(phone);
  const email = String(input.email ?? '').trim().slice(0, 140);
  const rawPlanId = String(input.planId ?? 'gold').trim().toLowerCase();
  const mappedPlanId = rawPlanId === 'standard' ? 'basic' : rawPlanId;
  const planId = SUBSCRIPTION_PLANS[mappedPlanId] ? mappedPlanId : 'gold';
  const source = REQUEST_SOURCE_MAP[input.source] ? input.source : 'landing_page';
  const stationCount = String(input.stationCount ?? '').trim().slice(0, 180);
  const contactChannel = ALLOWED_CONTACT_CHANNELS.has(String(input.contactChannel ?? '').trim())
    ? String(input.contactChannel).trim()
    : 'phone';
  const requestedFeatures = Array.isArray(input.requestedFeatures)
    ? [...new Set(input.requestedFeatures.map((x) => String(x ?? '').trim().slice(0, 48)).filter(Boolean))].slice(0, 10)
    : [];
  const internalNotes = String(input.internalNotes ?? '').trim().slice(0, 1200);
  const assignedTo = input.assignedTo ? String(input.assignedTo).trim().slice(0, 64) : '';
  const nextFollowUpAt = input.nextFollowUpAt ? String(input.nextFollowUpAt).trim() : '';
  const rawLogo = String(input.logoDataUrl ?? '').trim();
  let logoDataUrl = '';

  if (customerName.length < 2) {
    errors.customerName = 'نام و نام خانوادگی مشتری را وارد کنید.';
  }
  if (centerName.length < 2) {
    errors.centerName = 'نام گیم‌نت یا مجموعه را وارد کنید.';
  }
  if (dialable.length < 8) {
    errors.phone = 'شماره تماس معتبر وارد کنید.';
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'نشانی ایمیل معتبر نیست.';
  }
  if (rawLogo) {
    if (!isSafeLogoDataUrl(rawLogo)) {
      errors.logoDataUrl = 'لوگوی ارسالی معتبر نیست (فقط تصویر PNG، JPG یا WebP با حجم مجاز پذیرفته می‌شود).';
    } else {
      logoDataUrl = rawLogo;
    }
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalized: {
      customerName,
      centerName,
      city,
      phone,
      email,
      planId,
      source,
      stationCount,
      contactChannel,
      requestedFeatures,
      internalNotes,
      assignedTo,
      nextFollowUpAt,
      logoDataUrl,
    },
  };
}

/**
 * Validates a call result record before saving.
 */
export function validateCallLogInput(input = {}) {
  const errors = {};
  const customerId = String(input.customerId ?? '').trim();
  const outcome = CALL_OUTCOME_MAP[input.outcome] ? input.outcome : '';
  const calledAt = String(input.calledAt ?? '').trim();
  const summary = String(input.summary ?? '').trim().slice(0, 1200);
  const requirements = String(input.requirements ?? '').trim().slice(0, 800);
  const nextAction = String(input.nextAction ?? '').trim().slice(0, 400);
  const nextFollowUpAt = String(input.nextFollowUpAt ?? '').trim();
  const repId = String(input.repId ?? '').trim().slice(0, 64);

  if (!customerId) errors.customerId = 'مشتری مشخص نیست.';
  if (!outcome) errors.outcome = 'نتیجه تماس را انتخاب کنید.';
  if (!calledAt || Number.isNaN(Date.parse(calledAt))) {
    errors.calledAt = 'تاریخ و ساعت تماس معتبر نیست.';
  }
  if (summary.length < 3) {
    errors.summary = 'خلاصه مکالمه یا نتیجه تماس را بنویسید.';
  }
  if (nextFollowUpAt && Number.isNaN(Date.parse(nextFollowUpAt))) {
    errors.nextFollowUpAt = 'تاریخ پیگیری بعدی معتبر نیست.';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalized: {
      customerId,
      outcome,
      calledAt,
      summary,
      requirements,
      nextAction,
      nextFollowUpAt,
      repId,
    },
  };
}

/**
 * Enforces business rules when transitioning a sales opportunity across pipeline stages.
 * CRITICAL: Unverified payments can NEVER be moved to Won / Completed purchase.
 */
export function validatePipelineStageTransition({
  targetStage,
  paymentVerified = false,
  lossReason = '',
  roleId = 'sales_rep',
}) {
  if (!PIPELINE_STAGE_MAP[targetStage]) {
    return { ok: false, error: 'مرحله فروش انتخاب‌شده معتبر نیست.' };
  }
  if (!hasRolePermission(roleId, 'move_pipeline')) {
    return { ok: false, error: 'نقش فعلی شما مجوز تغییر مرحله فروش را ندارد.' };
  }
  if (targetStage === 'won') {
    if (!paymentVerified) {
      return {
        ok: false,
        requiresPaymentVerification: true,
        error: 'تا پیش از تایید رسمی پرداخت، امکان انتقال درخواست به مرحله «خرید موفق» وجود ندارد.',
      };
    }
    if (!hasRolePermission(roleId, 'verify_payment')) {
      return {
        ok: false,
        error: 'تایید نهایی پرداخت و ثبت خرید موفق فقط توسط مدیر فروش یا مدیر پلتفرم انجام می‌شود.',
      };
    }
  }
  if (targetStage === 'lost' && String(lossReason ?? '').trim().length < 4) {
    return {
      ok: false,
      requiresLossReason: true,
      error: 'برای بستن درخواست، ثبت دلیل انصراف مشتری الزامی است.',
    };
  }
  return {
    ok: true,
    nextStatus: PIPELINE_STAGE_MAP[targetStage].defaultStatus,
  };
}

/**
 * Categorizes a follow-up item cleanly into overdue / today / upcoming / completed.
 */
export function categorizeFollowUp(followUp, nowIso = new Date().toISOString()) {
  if (!followUp) return 'upcoming';
  if (followUp.status === 'completed') return 'completed';
  const scheduledMs = Date.parse(followUp.scheduledAt);
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(scheduledMs) || Number.isNaN(nowMs)) return 'upcoming';

  const nowDate = new Date(nowMs);
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;

  if (scheduledMs < nowMs) return 'overdue';
  if (scheduledMs >= startOfToday && scheduledMs <= endOfToday) return 'today';
  return 'upcoming';
}

/**
 * Filters and sorts purchase requests cleanly.
 */
export function filterAndSortRequests(requests = [], filters = {}) {
  const q = String(filters.search ?? '').trim().toLowerCase();
  const status = filters.status || 'all';
  const planId = filters.planId || 'all';
  const assignedTo = filters.assignedTo || 'all';
  const sortBy = filters.sortBy || 'newest';

  const filtered = requests.filter((req) => {
    if (status !== 'all' && req.salesStatus !== status) return false;
    if (planId !== 'all' && req.planId !== planId) return false;
    if (assignedTo === 'unassigned' && req.assignedTo) return false;
    if (assignedTo !== 'all' && assignedTo !== 'unassigned' && req.assignedTo !== assignedTo) return false;
    if (q) {
      const hay = [
        req.customerName,
        req.centerName,
        req.phone,
        req.email,
        req.id,
        req.internalNotes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'oldest') {
      return Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0);
    }
    if (sortBy === 'followup') {
      const aTime = a.nextFollowUpAt ? Date.parse(a.nextFollowUpAt) : Number.MAX_SAFE_INTEGER;
      const bTime = b.nextFollowUpAt ? Date.parse(b.nextFollowUpAt) : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    }
    if (sortBy === 'center') {
      return String(a.centerName || '').localeCompare(String(b.centerName || ''), 'fa');
    }
    return Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0);
  });
}

/**
 * Builds a unified, reverse-chronological activity timeline for a single customer across
 * inquiries, calls, follow-ups, subscription lifecycle changes, support tickets, and internal notes.
 */
export function buildCustomerTimeline(customerId, dataset = {}) {
  const events = [];
  const staffMap = Object.fromEntries((dataset.team || []).map((m) => [m.id, m.name]));

  for (const req of dataset.requests || []) {
    if (req.customerId !== customerId) continue;
    events.push({
      id: `tl-req-${req.id}`,
      at: req.createdAt,
      kind: 'inquiry',
      title: `ثبت درخواست خرید پلن ${getPlanMeta(req.planId).label}`,
      detail: `منبع: ${getRequestSourceLabel(req.source)} — وضعیت فعلی: ${getSalesStatusMeta(req.salesStatus).label}`,
      actor: req.assignedTo ? staffMap[req.assignedTo] || 'ارجاع‌شده' : 'فرم سایت',
      tone: 'accent',
    });
  }

  for (const call of dataset.calls || []) {
    if (call.customerId !== customerId) continue;
    const outcome = getCallOutcomeMeta(call.outcome);
    events.push({
      id: `tl-call-${call.id}`,
      at: call.calledAt,
      kind: 'call',
      title: `تماس ثبت‌شده — ${outcome.label}`,
      detail: [call.summary, call.requirements ? `نیازها: ${call.requirements}` : '', call.nextAction ? `اقدام بعدی: ${call.nextAction}` : '']
        .filter(Boolean)
        .join(' · '),
      actor: staffMap[call.repId] || 'کارشناس فروش',
      tone: outcome.tone,
    });
  }

  for (const fu of dataset.followUps || []) {
    if (fu.customerId !== customerId) continue;
    events.push({
      id: `tl-fu-${fu.id}`,
      at: fu.completedAt || fu.scheduledAt,
      kind: 'followup',
      title: fu.status === 'completed' ? 'پیگیری انجام شد' : 'پیگیری زمان‌بندی‌شده',
      detail: fu.note || `پیگیری برای پلن ${getPlanMeta(fu.planId).label}`,
      actor: staffMap[fu.assignedTo] || 'تیم فروش',
      tone: fu.status === 'completed' ? 'success' : 'warning',
    });
  }

  for (const sub of dataset.subscriptions || []) {
    if (sub.customerId !== customerId) continue;
    const st = getSubscriptionStatusMeta(sub.status);
    events.push({
      id: `tl-sub-${sub.id}`,
      at: sub.updatedAt || sub.createdAt,
      kind: 'subscription',
      title: `اشتراک ${getPlanMeta(sub.planId).label} — ${st.label}`,
      detail: `وضعیت پرداخت: ${getPaymentStatusMeta(sub.paymentStatus).label}`,
      actor: 'واحد اشتراک‌ها',
      tone: st.tone,
    });
  }

  for (const t of dataset.tickets || []) {
    if (t.customerId !== customerId) continue;
    const st = getSupportStatusMeta(t.status);
    events.push({
      id: `tl-tkt-${t.id}`,
      at: t.updatedAt || t.createdAt,
      kind: 'ticket',
      title: `تیکت پشتیبانی: ${t.subject}`,
      detail: `وضعیت: ${st.label} · اولویت: ${getSupportPriorityMeta(t.priority).label}`,
      actor: staffMap[t.assignedTo] || 'مرکز پشتیبانی',
      tone: st.tone,
    });
  }

  for (const act of dataset.activities || []) {
    if (act.customerId !== customerId) continue;
    events.push({
      id: `tl-act-${act.id}`,
      at: act.createdAt,
      kind: act.kind || 'note',
      title: act.title || 'یادداشت داخلی',
      detail: act.detail || '',
      actor: staffMap[act.actorId] || act.actorName || 'تیم داخلی',
      tone: act.tone || 'neutral',
    });
  }

  return events.sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0));
}

/**
 * Computes executive overview KPI metrics strictly from actual store records (zero invented stats).
 */
export function computeDashboardKpis(dataset = {}, nowIso = new Date().toISOString()) {
  const requests = dataset.requests || [];
  const followUps = dataset.followUps || [];
  const subscriptions = dataset.subscriptions || [];
  const tickets = dataset.tickets || [];

  const nowMs = Date.parse(nowIso);
  const nowDate = new Date(Number.isNaN(nowMs) ? Date.now() : nowMs);
  const monthStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1).getTime();

  const newRequests = requests.filter((r) => r.salesStatus === 'new_request').length;
  const awaitingFirstContact = requests.filter(
    (r) => (r.salesStatus === 'new_request' || r.salesStatus === 'assigned') && Number(r.contactAttempts || 0) === 0
  ).length;
  const unassignedRequests = requests.filter(
    (r) => !r.assignedTo && r.salesStatus !== 'won' && r.salesStatus !== 'lost'
  ).length;

  let overdueFollowUps = 0;
  let todayFollowUps = 0;
  let upcomingFollowUps = 0;
  let completedFollowUps = 0;
  for (const fu of followUps) {
    const bucket = categorizeFollowUp(fu, nowIso);
    if (bucket === 'overdue') overdueFollowUps += 1;
    else if (bucket === 'today') todayFollowUps += 1;
    else if (bucket === 'upcoming') upcomingFollowUps += 1;
    else if (bucket === 'completed') completedFollowUps += 1;
  }

  const activeSubscriptions = subscriptions.filter((s) => s.status === 'active').length;
  const expiringSubscriptions = subscriptions.filter((s) => s.status === 'expiring').length;
  const awaitingPaymentSubscriptions = subscriptions.filter((s) => s.status === 'awaiting_payment').length;

  const openTickets = tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length;
  const newTickets = tickets.filter((t) => t.status === 'new').length;
  const escalatedTickets = tickets.filter((t) => t.status === 'escalated').length;
  const needsSupportReplyCount = tickets.filter((t) => doesTicketNeedSupportAttention(t)).length;

  const monthlyWonCount = requests.filter(
    (r) => r.salesStatus === 'won' && Date.parse(r.closedAt || r.updatedAt || r.createdAt || 0) >= monthStart
  ).length;

  const pipelineCounts = PIPELINE_STAGES.map((stage) => ({
    ...stage,
    count: requests.filter((r) => (r.pipelineStage || getSalesStatusMeta(r.salesStatus).pipelineStage) === stage.id).length,
  }));

  const planDistribution = Object.values(SUBSCRIPTION_PLANS).map((plan) => ({
    ...plan,
    requestCount: requests.filter((r) => r.planId === plan.id).length,
    activeSubCount: subscriptions.filter((s) => s.planId === plan.id && (s.status === 'active' || s.status === 'expiring')).length,
  }));

  return {
    totalRequests: requests.length,
    newRequests,
    awaitingFirstContact,
    unassignedRequests,
    overdueFollowUps,
    todayFollowUps,
    upcomingFollowUps,
    completedFollowUps,
    activeSubscriptions,
    expiringSubscriptions,
    awaitingPaymentSubscriptions,
    openTickets,
    newTickets,
    escalatedTickets,
    needsSupportReplyCount,
    monthlyWonCount,
    pipelineCounts,
    planDistribution,
  };
}

/**
 * Validates a new support ticket submitted from a dedicated game-net tenant panel.
 */
export function validateTenantTicketInput(input = {}) {
  const errors = {};
  const subject = String(input.subject ?? '').trim().slice(0, 180);
  const description = String(input.description ?? '').trim().slice(0, 1500);
  const rawCategory = String(input.category ?? '').trim().slice(0, 80);
  const category = rawCategory || SUPPORT_CATEGORIES[0];
  const priority = SUPPORT_PRIORITY_MAP[input.priority] ? input.priority : 'medium';

  if (subject.length < 4) {
    errors.subject = 'موضوع تیکت باید حداقل ۴ کاراکتر باشد.';
  }
  if (description.length < 4) {
    errors.description = 'شرح مشکل یا درخواست را حداقل در ۴ کاراکتر توضیح دهید.';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalized: {
      subject,
      description,
      category,
      priority,
    },
  };
}

/**
 * Validates a customer follow-up message on an existing support ticket.
 */
export function validateTenantReplyInput(input = {}) {
  const errors = {};
  const body = String(input.body ?? '').trim().slice(0, 1500);
  if (body.length < 2) {
    errors.body = 'متن پیام باید حداقل ۲ کاراکتر باشد.';
  }
  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalized: { body },
  };
}

/**
 * Determines whether an open ticket currently needs support team attention
 * (new ticket, escalated, or the latest customer-visible message was sent by the customer).
 */
export function doesTicketNeedSupportAttention(ticket) {
  if (!ticket) return false;
  if (ticket.status === 'resolved' || ticket.status === 'closed') return false;
  if (ticket.status === 'new' || ticket.status === 'escalated') return true;
  const visibleMsgs = (ticket.messages || []).filter((m) => m && m.kind !== 'internal_note');
  if (visibleMsgs.length === 0) return true;
  return visibleMsgs[visibleMsgs.length - 1].kind === 'customer';
}

/**
 * Strips all internal staff notes and internal assignment metadata before returning a ticket
 * to a dedicated game-net customer panel.
 */
export function sanitizeTicketForCustomer(ticket) {
  if (!ticket) return null;
  const publicMessages = (ticket.messages || [])
    .filter((m) => m && m.kind !== 'internal_note')
    .map((m) => ({
      id: m.id,
      authorName: m.kind === 'reply' ? 'تیم پشتیبانی مترو گیم' : m.authorName || 'شما',
      kind: m.kind === 'reply' ? 'reply' : 'customer',
      body: String(m.body ?? ''),
      ...(m.attachment ? {attachment:m.attachment} : {}),
      createdAt: m.createdAt || ticket.createdAt,
    }));

  const lastPublic = publicMessages[publicMessages.length - 1] || null;
  const statusMeta = getSupportStatusMeta(ticket.status);
  const priorityMeta = getSupportPriorityMeta(ticket.priority);

  return {
    id: ticket.id,
    subject: ticket.subject,
    category: ticket.category || SUPPORT_CATEGORIES[0],
    status: ticket.status,
    statusLabel: statusMeta.label,
    statusTone: statusMeta.tone,
    priority: ticket.priority,
    priorityLabel: priorityMeta.label,
    priorityTone: priorityMeta.tone,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt || ticket.createdAt,
    hasUnreadSupportReply: Boolean(
      lastPublic?.kind === 'reply' && (!ticket.readReply || ticket.readReply !== lastPublic.id)
    ),
    canReply: ticket.status !== 'closed',
    messages: publicMessages,
  };
}

/**
 * Formats an ISO timestamp into readable Persian date/time with tabular numerals.
 */
export function formatPersianDateTime(iso, fallback = 'ثبت نشده') {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function formatPersianDate(iso, fallback = 'در انتظار تعیین') {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}
