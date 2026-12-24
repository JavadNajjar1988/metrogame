/**
 * Dedicated Game-Net Tenant Provisioning & Plan Entitlement Engine
 * Pure, framework-agnostic logic for slug generation, credential rules,
 * plan-level feature gating, and subscription lifecycle enforcement.
 */

export const TENANT_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,39}$/;

export const TENANT_FEATURES = Object.freeze({
  core: { id: 'core', label: 'مدیریت میزها، کنسول‌ها و بوفه' },
  finance: { id: 'finance', label: 'گزارش‌های مالی و بدهکاران' },
  loyalty: { id: 'loyalty', label: 'باشگاه مشتریان و اعتبار' },
  studio3d: { id: 'studio3d', label: 'طراح سه‌بعدی گیم‌نت من' },
  tournaments: { id: 'tournaments', label: 'تورنومنت‌های داخلی و چالش‌ها' },
  interCenterNetwork: { id: 'interCenterNetwork', label: 'شبکه رقابت بین گیم‌نت‌ها' },
  customPriority: { id: 'customPriority', label: 'پیکربندی اختصاصی و پشتیبانی ویژه' },
});

export const TENANT_PLAN_ENTITLEMENTS = Object.freeze({
  basic: Object.freeze({
    planId: 'basic',
    label: 'پلن عادی',
    shortLabel: 'عادی',
    features: Object.freeze(['core', 'finance']),
  }),
  silver: Object.freeze({
    planId: 'silver',
    label: 'پلن نقره‌ای',
    shortLabel: 'نقره‌ای',
    features: Object.freeze(['core', 'finance', 'loyalty', 'tournaments']),
  }),
  gold: Object.freeze({
    planId: 'gold',
    label: 'پلن طلایی',
    shortLabel: 'طلایی',
    features: Object.freeze(['core', 'finance', 'loyalty', 'studio3d', 'tournaments', 'interCenterNetwork']),
  }),
  ultimate: Object.freeze({
    planId: 'ultimate',
    label: 'پلن ویژه',
    shortLabel: 'ویژه',
    features: Object.freeze([
      'core',
      'finance',
      'loyalty',
      'studio3d',
      'tournaments',
      'interCenterNetwork',
      'customPriority',
    ]),
  }),
});

const PERSIAN_TRANSLIT_MAP = Object.freeze({
  آ: 'a',
  ا: 'a',
  أ: 'a',
  إ: 'e',
  ب: 'b',
  پ: 'p',
  ت: 't',
  ث: 's',
  ج: 'j',
  چ: 'ch',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'z',
  ر: 'r',
  ز: 'z',
  ژ: 'zh',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'z',
  ط: 't',
  ظ: 'z',
  ع: 'a',
  غ: 'gh',
  ف: 'f',
  ق: 'gh',
  ک: 'k',
  ك: 'k',
  گ: 'g',
  ل: 'l',
  م: 'm',
  ن: 'n',
  و: 'v',
  ه: 'h',
  ة: 'h',
  ی: 'y',
  ي: 'y',
  ئ: 'y',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
});

export function normalizeTenantPlanId(planId) {
  const raw = String(planId || '').trim().toLowerCase();
  if (raw === 'standard') return 'basic';
  if (Object.hasOwn(TENANT_PLAN_ENTITLEMENTS, raw)) return raw;
  return 'basic';
}

export function getPlanEntitlements(planId) {
  return TENANT_PLAN_ENTITLEMENTS[normalizeTenantPlanId(planId)];
}

export function canPlanAccessFeature(planId, featureId) {
  if (!featureId || featureId === 'core' || featureId === 'finance') return true;
  const entitlement = getPlanEntitlements(planId);
  return entitlement.features.includes(featureId);
}

export function getRequiredPlanLabelForFeature(featureId) {
  if (featureId === 'loyalty' || featureId === 'tournaments') return 'پلن نقره‌ای یا بالاتر';
  if (featureId === 'studio3d' || featureId === 'interCenterNetwork') return 'پلن طلایی یا ویژه';
  if (featureId === 'customPriority') return 'پلن ویژه';
  return 'پلن عادی';
}

export const INTER_CENTER_TOURNAMENT_ACTIONS = Object.freeze([
  'create_challenge',
  'accept_challenge',
  'propose_prize',
  'confirm_prize',
  'form_tournament',
  'delete_challenge',
  'create_direct_challenge',
  'accept_direct_challenge',
  'reject_direct_challenge',
  'propose_direct_changes',
  'confirm_direct_terms',
  'delete_direct_challenge',
]);

function readFormField(form, key) {
  if (!form) return '';
  if (typeof form.get === 'function') return String(form.get(key) ?? '').trim();
  if (typeof form === 'object' && form[key] !== undefined && form[key] !== null) {
    return String(form[key]).trim();
  }
  return '';
}

export function getFeatureForAction(actionName, form = null) {
  const name = String(actionName || '').trim();
  if (name === 'save_layout.php' || name === 'gamenet_layout.php') return 'studio3d';
  if (name === 'tournaments_api.php' || name === 'tournaments.php') {
    const subAction = readFormField(form, 'action');
    if (subAction) {
      if (INTER_CENTER_TOURNAMENT_ACTIONS.includes(subAction)) {
        return 'interCenterNetwork';
      }
      if (subAction === 'create') {
        const scope = readFormField(form, 'scope').toLowerCase();
        if (scope && scope !== 'internal' && scope !== 'local') {
          return 'interCenterNetwork';
        }
      }
    }
    return 'tournaments';
  }
  if (
    name === 'costomers.php' ||
    name === 'costumercharge.php' ||
    name === 'editCustomerCharge.php' ||
    name === 'delete_customer.php' ||
    name === 'loyalty_config.php' ||
    name === 'customer_loyalty.php' ||
    name === 'customerpay.php'
  ) {
    return 'loyalty';
  }
  return 'core';
}

export function getFeatureForDataFile(fileName) {
  const name = String(fileName || '').trim();
  if (name === 'gamenet_layout.json') return 'studio3d';
  if (name === 'tournaments.json' || name === 'tournament_teams.json') return 'tournaments';
  if (name === 'tournament_challenges.json' || name === 'tournament_direct_challenges.json') {
    return 'interCenterNetwork';
  }
  if (name === 'customer_data.json' || name === 'loyalty_config.json' || name === 'customerPay.json') {
    return 'loyalty';
  }
  return 'core';
}

export function isDataFileAllowedForPlan(planId, fileName) {
  return canPlanAccessFeature(planId, getFeatureForDataFile(fileName));
}

export function isActionAllowedForPlan(planId, actionName, form = null) {
  const feature = getFeatureForAction(actionName, form);
  return canPlanAccessFeature(planId, feature);
}

export function isTenantSubscriptionActive(subscriptionStatus) {
  const st = String(subscriptionStatus || '').trim();
  return st === 'active' || st === 'expiring';
}

export function isValidTenantSlug(slug) {
  const s = String(slug || '').trim().toLowerCase();
  if (!TENANT_SLUG_REGEX.test(s)) return false;
  if (s.includes('..') || s.includes('--') && s.length < 3) return false;
  const reserved = new Set(['api', 'assets', 'js', 'src', 'landing', 'control-center', 'login', 'admin', 'p', 'tenants']);
  return !reserved.has(s);
}

export function transliterateToSlugBase(centerName) {
  const cleaned = String(centerName || '')
    .trim()
    .replace(/[\u200c\u200f\u0640]/g, ' ');
  let out = '';
  for (const ch of cleaned) {
    if (Object.hasOwn(PERSIAN_TRANSLIT_MAP, ch)) {
      out += PERSIAN_TRANSLIT_MAP[ch];
    } else if (/[a-zA-Z0-9]/.test(ch)) {
      out += ch.toLowerCase();
    } else if (/[\s\-_./()+]+/.test(ch)) {
      out += '-';
    }
  }
  const normalized = out
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^(?:game-?net|gym-?nt|gymnt|klvb-?bazy)-?/i, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);

  if (normalized.length >= 3 && /^[a-z0-9]/.test(normalized)) {
    return normalized;
  }
  return 'gamenet';
}

export function generateUniqueTenantSlug(centerName, existingSlugs = []) {
  const taken = new Set(existingSlugs.map((s) => String(s || '').trim().toLowerCase()));
  const base = transliterateToSlugBase(centerName);
  let candidate = base;
  if (isValidTenantSlug(candidate) && !taken.has(candidate)) {
    return candidate;
  }
  for (let i = 2; i < 9999; i++) {
    candidate = `${base.slice(0, 32)}-${i}`;
    if (isValidTenantSlug(candidate) && !taken.has(candidate)) {
      return candidate;
    }
  }
  return `club-${Date.now().toString(36).slice(-6)}`;
}

export function generateTenantUsername(slug, existingUsernames = []) {
  const taken = new Set(existingUsernames.map((u) => String(u || '').trim().toLowerCase()));
  const cleanSlug = String(slug || 'gamenet')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const base = cleanSlug.length >= 3 ? cleanSlug : `club-${cleanSlug || '1'}`;
  if (!taken.has(base)) return base;
  for (let i = 2; i < 9999; i++) {
    const candidate = `${base.slice(0, 20)}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `club-${Date.now().toString(36).slice(-5)}`;
}

/**
 * Generates a human-readable yet high-entropy initial password using caller-supplied random bytes.
 * Never uses Math.random().
 */
export function buildInitialPasswordFromBytes(randomBytesBuf) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = randomBytesBuf instanceof Uint8Array ? randomBytesBuf : Uint8Array.from(randomBytesBuf || []);
  if (bytes.length < 12) {
    throw new Error('At least 12 random bytes are required to generate a secure password.');
  }
  let raw = '';
  for (let i = 0; i < 12; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `MG-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function buildEmptyTenantDataDefaults() {
  const nowIso = new Date().toISOString();
  return {
    'data.json': { consoles: [] },
    'Calender.json': [{ start: nowIso, end: nowIso }],
    'customer_data.json': {},
    'game_temporary.json': {},
    'buffet_temporary.json': {},
    'products.json': [],
    'reservations.json': [],
    'clickTime.json': [],
    'finishTime.json': [],
    'cashPay.json': [],
    'creditpay.json': [],
    'customerPay.json': [],
    'debtpay.json': [],
    'gamenet_layout.json': null,
    'loyalty_config.json': {
      enabled: true,
      thresholdHours: 10,
      discountPercent: 10,
      autoApply: true,
      label: 'تخفیف وفاداری',
    },
    'tournaments.json': [],
    'tournament_teams.json': [],
    'tournament_challenges.json': [],
    'tournament_direct_challenges.json': [],
  };
}
