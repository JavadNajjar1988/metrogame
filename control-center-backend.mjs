/**
 * Metro Game Control Center — Server-Side Backend & Secure API Router
 * Handles persistence (control-center-data.json), first-run passcode claim / env passcode auth,
 * Bearer session management, RBAC enforcement, and all CRM / Sales / Subscription / Support mutations.
 */

import { readFile, writeFile, rename, mkdir, access } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  INTERNAL_ROLES,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_STATUSES,
  PAYMENT_STATUSES,
  SUPPORT_STATUSES,
  SUPPORT_PRIORITIES,
  SALES_STATUSES,
  PIPELINE_STAGES,
  getSalesStatusMeta,
  getPipelineStageMeta,
  getCallOutcomeMeta,
  getPlanMeta,
  hasRolePermission,
  normalizeUsername,
  isValidUsername,
  isSafeLogoDataUrl,
  validateTeamMemberInput,
  validatePurchaseRequestInput,
  validateCallLogInput,
  validatePipelineStageTransition,
  validateTenantTicketInput,
  validateTenantReplyInput,
  sanitizeTicketForCustomer,
} from './JS/control-center-logic.mjs';
import {
  normalizeTenantPlanId,
  getPlanEntitlements,
  isTenantSubscriptionActive,
  isValidTenantSlug,
  generateUniqueTenantSlug,
  generateTenantUsername,
  buildInitialPasswordFromBytes,
  buildEmptyTenantDataDefaults,
} from './JS/tenant-provisioning.mjs';
import {
  PLAN_CATALOG,
  getPlanById,
  parseIdentifier,
  maskIdentifier,
  normalizePhone,
  normalizeEmail,
  isValidPhone,
  isValidEmail,
  normalizeOtpCode,
  isValidOtpCode,
  validateCustomerProfile,
  isProfileComplete,
  mergeProfileDefaults,
  normalizeCartItems,
  mergeCarts,
  calculateCartSummary,
  sanitizeReturnUrl,
  toControlCenterPlanId,
  fromControlCenterPlanId,
  formatToman,
} from './JS/auth-commerce.mjs';

const BASE_DIR = fileURLToPath(new URL('.', import.meta.url));
const TENANTS_ROOT = resolve(BASE_DIR, 'tenants');
const DATA_URL = new URL('./control-center-data.json', import.meta.url);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PUBLIC_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const PUBLIC_RATE_LIMIT_MAX = 15;
const AUTH_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const AUTH_RATE_LIMIT_MAX = 25;
const TENANT_SESSION_COOKIE = 'mg_tenant_session';
const STAFF_SESSION_COOKIE = 'mg_staff_session';
const CUSTOMER_SESSION_COOKIE = 'mg_customer_session';
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const DUMMY_SCRYPT_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_SCRYPT_HASH = scryptSync('dummy-control-center-timing-equalizer', DUMMY_SCRYPT_SALT, 64).toString('hex');

const sessions = new Map();
const tenantSessions = new Map();
const customerSessions = new Map();
const otpChallenges = new Map();
const otpRateHits = new Map();
const publicRateHits = new Map();
const authRateHits = new Map();
const tenantAuthRateHits = new Map();
const tenantTicketRateHits = new Map();
let writeQueue = Promise.resolve();

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
}

function nextSequentialId(items, prefix, minStart) {
  const escapedPrefix = String(prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escapedPrefix}-(\\d+)$`);
  let maxNum = minStart - 1;
  for (const item of items || []) {
    const m = String(item?.id || '').match(pattern);
    if (!m) continue;
    const n = Number.parseInt(m[1], 10);
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return `${prefix}-${maxNum + 1}`;
}

function getClientIp(request) {
  const fwd = String(request.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  if (fwd) return fwd;
  return String(request.socket?.remoteAddress || 'unknown').trim() || 'unknown';
}

function shiftHours(baseMs, hours) {
  return new Date(baseMs + hours * 3600 * 1000).toISOString();
}

function buildDemoSeedData() {
  const now = Date.now();

  const team = [
    { id: 'staff-1', name: 'آرش کریمی', username: 'admin', role: 'admin', title: 'مدیر پلتفرم', email: 'arash@metrogame.ir', active: true },
    { id: 'staff-2', name: 'سارا رادمنش', username: '', role: 'manager', title: 'مدیر فروش و پشتیبانی', email: 'sara@metrogame.ir', active: true },
    { id: 'staff-3', name: 'امیرحسین مرادی', username: '', role: 'sales_rep', title: 'کارشناس ارشد فروش', email: 'amir@metrogame.ir', active: true },
    { id: 'staff-4', name: 'نیلوفر شریفی', username: '', role: 'sales_rep', title: 'کارشناس مشاوره و فروش', email: 'niloufar@metrogame.ir', active: true },
    { id: 'staff-5', name: 'پویا حیدری', username: '', role: 'support_rep', title: 'کارشناس پشتیبانی فنی', email: 'pouya@metrogame.ir', active: true },
  ];

  const customers = [
    {
      id: 'cust-1',
      name: 'مهرداد رضایی',
      centerName: 'گیم‌نت آرنا پرو (تهرانپارس)',
      city: 'تهران',
      phone: '09124829104',
      email: 'mehrdad@arenapro.ir',
      stationCount: '۱۸ ایستگاه PS5 و PC + ۲ میز بیلیارد',
      assignedTo: '',
      createdAt: shiftHours(now, -3),
      lastContactAt: '',
      contactAttempts: 0,
      tags: ['ورودی سایت', 'مجموعه بزرگ'],
      isDemo: true,
    },
    {
      id: 'cust-2',
      name: 'کیوان فرهادی',
      centerName: 'گیم‌لند نئون (سعادت‌آباد)',
      city: 'تهران',
      phone: '09127351940',
      email: 'keyvan.f@gameland.ir',
      stationCount: '۱۲ ایستگاه PS5 و Xbox',
      assignedTo: 'staff-3',
      createdAt: shiftHours(now, -28),
      lastContactAt: shiftHours(now, -5),
      contactAttempts: 2,
      tags: ['پیگیری فوری', 'علاقه‌مند به پلن ویژه'],
      isDemo: true,
    },
    {
      id: 'cust-3',
      name: 'حسین طاهری',
      centerName: 'کلوب بازی پارس (اصفهان)',
      city: 'اصفهان',
      phone: '09133184022',
      email: '',
      stationCount: '۱۰ ایستگاه PS4/PS5 + بوفه فعال',
      assignedTo: 'staff-4',
      createdAt: shiftHours(now, -72),
      lastContactAt: shiftHours(now, -18),
      contactAttempts: 3,
      tags: ['دمو انجام شد', 'نیازمند گزارش بوفه'],
      isDemo: true,
    },
    {
      id: 'cust-4',
      name: 'شهاب نادری',
      centerName: 'آرنا ایکس مشهد',
      city: 'مشهد',
      phone: '09152048811',
      email: 'shahab@arenax.ir',
      stationCount: '۱۵ ایستگاه PC گیمینگ + ۸ کنسول',
      assignedTo: 'staff-3',
      createdAt: shiftHours(now, -120),
      lastContactAt: shiftHours(now, -8),
      contactAttempts: 4,
      tags: ['پیش‌فاکتور ارسال شد', 'آماده فعال‌سازی'],
      isDemo: true,
    },
    {
      id: 'cust-5',
      name: 'پدرام سلیمانی',
      centerName: 'گیم‌سنتر وکتور (شیراز)',
      city: 'شیراز',
      phone: '09171194530',
      email: 'pedram@vectorgc.ir',
      stationCount: '۱۶ ایستگاه ترکیبی + تورنومنت هفتگی',
      assignedTo: 'staff-3',
      createdAt: shiftHours(now, -520),
      lastContactAt: shiftHours(now, -40),
      contactAttempts: 5,
      tags: ['مشتری فعال', 'پلن ویژه'],
      isDemo: true,
    },
    {
      id: 'cust-6',
      name: 'فرزاد اکبری',
      centerName: 'باشگاه گیم پلاس (کرج)',
      city: 'کرج',
      phone: '09126610982',
      email: 'farzad@gameplus.ir',
      stationCount: '۸ ایستگاه PS5 + بوفه',
      assignedTo: 'staff-4',
      createdAt: shiftHours(now, -760),
      lastContactAt: shiftHours(now, -96),
      contactAttempts: 3,
      tags: ['نزدیک به تمدید', 'پلن طلایی'],
      isDemo: true,
    },
  ];

  const requests = [
    {
      id: 'REQ-1041',
      customerId: 'cust-1',
      customerName: 'مهرداد رضایی',
      centerName: 'گیم‌نت آرنا پرو (تهرانپارس)',
      phone: '09124829104',
      email: 'mehrdad@arenapro.ir',
      planId: 'ultimate',
      source: 'landing_page',
      salesStatus: 'new_request',
      pipelineStage: 'new_leads',
      assignedTo: '',
      createdAt: shiftHours(now, -3),
      updatedAt: shiftHours(now, -3),
      nextFollowUpAt: shiftHours(now, 2),
      contactAttempts: 0,
      lastContactOutcome: '',
      internalNotes: 'درخواست مشاوره از فرم سایت جهت مدیریت همزمان ۱۸ ایستگاه و برگزاری تورنومنت بین گیم‌نت‌ها.',
      paymentVerified: false,
      lossReason: '',
      isDemo: true,
    },
    {
      id: 'REQ-1040',
      customerId: 'cust-2',
      customerName: 'کیوان فرهادی',
      centerName: 'گیم‌لند نئون (سعادت‌آباد)',
      phone: '09127351940',
      email: 'keyvan.f@gameland.ir',
      planId: 'ultimate',
      source: 'landing_page',
      salesStatus: 'contact_attempted',
      pipelineStage: 'contacting',
      assignedTo: 'staff-3',
      createdAt: shiftHours(now, -28),
      updatedAt: shiftHours(now, -5),
      nextFollowUpAt: shiftHours(now, -2),
      contactAttempts: 2,
      lastContactOutcome: 'callback_requested',
      internalNotes: 'در تماس قبلی در حال راه‌اندازی سالن بود و خواست بعدازظهر مجدد تماس گرفته شود.',
      paymentVerified: false,
      lossReason: '',
      isDemo: true,
    },
    {
      id: 'REQ-1039',
      customerId: 'cust-3',
      customerName: 'حسین طاهری',
      centerName: 'کلوب بازی پارس (اصفهان)',
      phone: '09133184022',
      email: '',
      planId: 'gold',
      source: 'inbound_call',
      salesStatus: 'proposal_sent',
      pipelineStage: 'proposal',
      assignedTo: 'staff-4',
      createdAt: shiftHours(now, -72),
      updatedAt: shiftHours(now, -18),
      nextFollowUpAt: shiftHours(now, 3),
      contactAttempts: 3,
      lastContactOutcome: 'more_info',
      internalNotes: 'مقایسه امکانات پلن نقره‌ای و طلایی ارسال شد؛ مدیریت بوفه و باشگاه مشتریان اولویت اصلی ایشان است.',
      paymentVerified: false,
      lossReason: '',
      isDemo: true,
    },
    {
      id: 'REQ-1038',
      customerId: 'cust-4',
      customerName: 'شهاب نادری',
      centerName: 'آرنا ایکس مشهد',
      phone: '09152048811',
      email: 'shahab@arenax.ir',
      planId: 'ultimate',
      source: 'referral',
      salesStatus: 'awaiting_payment',
      pipelineStage: 'awaiting_payment',
      assignedTo: 'staff-3',
      createdAt: shiftHours(now, -120),
      updatedAt: shiftHours(now, -8),
      nextFollowUpAt: shiftHours(now, 4),
      contactAttempts: 4,
      lastContactOutcome: 'ready_to_purchase',
      internalNotes: 'مشتری پلن ویژه را تایید کرده و منتظر تایید نهایی واریز برای فعال‌سازی اشتراک است.',
      paymentVerified: false,
      lossReason: '',
      isDemo: true,
    },
    {
      id: 'REQ-1035',
      customerId: 'cust-5',
      customerName: 'پدرام سلیمانی',
      centerName: 'گیم‌سنتر وکتور (شیراز)',
      phone: '09171194530',
      email: 'pedram@vectorgc.ir',
      planId: 'ultimate',
      source: 'landing_page',
      salesStatus: 'won',
      pipelineStage: 'won',
      assignedTo: 'staff-3',
      createdAt: shiftHours(now, -520),
      updatedAt: shiftHours(now, -440),
      closedAt: shiftHours(now, -240),
      nextFollowUpAt: '',
      contactAttempts: 5,
      lastContactOutcome: 'ready_to_purchase',
      internalNotes: 'پرداخت تایید شد و اشتراک پلن ویژه با آموزش کامل پرسنل سالن فعال گردید.',
      paymentVerified: true,
      lossReason: '',
      isDemo: true,
    },
    {
      id: 'REQ-1032',
      customerId: 'cust-6',
      customerName: 'فرزاد اکبری',
      centerName: 'باشگاه گیم پلاس (کرج)',
      phone: '09126610982',
      email: 'farzad@gameplus.ir',
      planId: 'gold',
      source: 'social_dm',
      salesStatus: 'in_consultation',
      pipelineStage: 'consultation',
      assignedTo: 'staff-4',
      createdAt: shiftHours(now, -36),
      updatedAt: shiftHours(now, -12),
      nextFollowUpAt: shiftHours(now, 26),
      contactAttempts: 1,
      lastContactOutcome: 'interested',
      internalNotes: 'درخواست بررسی ارتقا از پلن طلایی به پلن ویژه همزمان با تمدید دوره پیش‌رو.',
      paymentVerified: false,
      lossReason: '',
      isDemo: true,
    },
  ];

  const calls = [
    {
      id: 'call-1',
      customerId: 'cust-2',
      requestId: 'REQ-1040',
      calledAt: shiftHours(now, -22),
      outcome: 'no_answer',
      summary: 'تماس اول گرفته شد، خط پاسخ نداد. پیامک معرفی مترو گیم ارسال شد.',
      requirements: 'مدیریت ۱۲ کنسول و گزارش درآمد شیفتی',
      nextAction: 'تماس مجدد روز بعد ساعت ۱۱',
      nextFollowUpAt: shiftHours(now, -5),
      repId: 'staff-3',
    },
    {
      id: 'call-2',
      customerId: 'cust-2',
      requestId: 'REQ-1040',
      calledAt: shiftHours(now, -5),
      outcome: 'callback_requested',
      summary: 'مشتری پاسخ داد اما در جلسه چیدمان سالن بود؛ خواست دو ساعت بعد برای معرفی پلن ویژه تماس بگیریم.',
      requirements: 'تعرفه متغیر تعداد دسته + تورنومنت آنلاین',
      nextAction: 'تماس تکمیلی و ارسال فایل معرفی امکانات پلن ویژه',
      nextFollowUpAt: shiftHours(now, -2),
      repId: 'staff-3',
    },
    {
      id: 'call-3',
      customerId: 'cust-3',
      requestId: 'REQ-1039',
      calledAt: shiftHours(now, -18),
      outcome: 'more_info',
      summary: 'دموی آنلاین بخش بوفه و بدهکاران ارائه شد. مشتری خواست جدول مقایسه نقره‌ای و طلایی ارسال شود.',
      requirements: 'اتصال فروش بوفه به فاکتور میز و کنترل موجودی',
      nextAction: 'پیگیری تصمیم نهایی پس از مطالعه پیشنهاد',
      nextFollowUpAt: shiftHours(now, 3),
      repId: 'staff-4',
    },
    {
      id: 'call-4',
      customerId: 'cust-4',
      requestId: 'REQ-1038',
      calledAt: shiftHours(now, -8),
      outcome: 'ready_to_purchase',
      summary: 'توافق روی پلن ویژه انجام شد. مشخصات پیش‌فاکتور ارسال گردید و مشتری اعلام کرد واریز را انجام می‌دهد.',
      requirements: 'استقرار برای ۲۳ ایستگاه و راه‌اندازی تورنومنت بین گیم‌نت‌ها',
      nextAction: 'بررسی و تایید رسید پرداخت برای فعال‌سازی اشتراک',
      nextFollowUpAt: shiftHours(now, 4),
      repId: 'staff-3',
    },
  ];

  const followUps = [
    {
      id: 'fu-1',
      customerId: 'cust-2',
      requestId: 'REQ-1040',
      planId: 'ultimate',
      scheduledAt: shiftHours(now, -2),
      assignedTo: 'staff-3',
      previousOutcome: 'callback_requested',
      salesStatus: 'contact_attempted',
      note: 'تماس مجدد طبق درخواست مشتری جهت بررسی امکانات پلن ویژه و هماهنگی دمو.',
      status: 'pending',
      completedAt: '',
    },
    {
      id: 'fu-2',
      customerId: 'cust-1',
      requestId: 'REQ-1041',
      planId: 'ultimate',
      scheduledAt: shiftHours(now, 2),
      assignedTo: '',
      previousOutcome: '',
      salesStatus: 'new_request',
      note: 'اولین تماس خوش‌آمدگویی و نیازسنجی درخواست جدید از فرم سایت.',
      status: 'pending',
      completedAt: '',
    },
    {
      id: 'fu-3',
      customerId: 'cust-3',
      requestId: 'REQ-1039',
      planId: 'gold',
      scheduledAt: shiftHours(now, 3),
      assignedTo: 'staff-4',
      previousOutcome: 'more_info',
      salesStatus: 'proposal_sent',
      note: 'پیگیری نظر مدیر کلوب بازی پارس درباره پیشنهاد پلن طلایی.',
      status: 'pending',
      completedAt: '',
    },
    {
      id: 'fu-4',
      customerId: 'cust-4',
      requestId: 'REQ-1038',
      planId: 'ultimate',
      scheduledAt: shiftHours(now, 4),
      assignedTo: 'staff-3',
      previousOutcome: 'ready_to_purchase',
      salesStatus: 'awaiting_payment',
      note: 'پیگیری واریز و تایید نهایی پرداخت جهت فعال‌سازی پلن ویژه.',
      status: 'pending',
      completedAt: '',
    },
    {
      id: 'fu-5',
      customerId: 'cust-6',
      requestId: 'REQ-1032',
      planId: 'gold',
      scheduledAt: shiftHours(now, 26),
      assignedTo: 'staff-4',
      previousOutcome: 'interested',
      salesStatus: 'in_consultation',
      note: 'هماهنگی جلسه آنلاین بررسی مزایای ارتقا به پلن ویژه پیش از تمدید.',
      status: 'pending',
      completedAt: '',
    },
    {
      id: 'fu-6',
      customerId: 'cust-5',
      requestId: 'REQ-1035',
      planId: 'ultimate',
      scheduledAt: shiftHours(now, -48),
      assignedTo: 'staff-3',
      previousOutcome: 'ready_to_purchase',
      salesStatus: 'won',
      note: 'تماس اطمینان از استقرار موفق و تحویل دسترسی پشتیبانی پس از خرید.',
      status: 'completed',
      completedAt: shiftHours(now, -46),
    },
  ];

  const subscriptions = [
    {
      id: 'SUB-201',
      customerId: 'cust-5',
      centerName: 'گیم‌سنتر وکتور (شیراز)',
      planId: 'ultimate',
      status: 'active',
      paymentStatus: 'verified',
      startDateLabel: '۱ آذر ۱۴۰۴',
      expirationDateLabel: '۱ دی ۱۴۰۴',
      renewalStatus: 'تمدید خودکار فعال',
      notes: 'دسترسی کامل به تمام بخش‌ها شامل شبکه تورنومنت بین گیم‌نت‌ها فعال است.',
      createdAt: shiftHours(now, -240),
      updatedAt: shiftHours(now, -240),
      isDemo: true,
    },
    {
      id: 'SUB-202',
      customerId: 'cust-6',
      centerName: 'باشگاه گیم پلاس (کرج)',
      planId: 'gold',
      status: 'expiring',
      paymentStatus: 'verified',
      startDateLabel: '۱۰ آبان ۱۴۰۴',
      expirationDateLabel: '۱۰ آذر ۱۴۰۴ (نزدیک به انقضا)',
      renewalStatus: 'در حال پیگیری تمدید و ارتقا به ویژه',
      notes: 'کارشناس فروش در حال ارائه پیشنهاد ارتقا به پلن ویژه همزمان با تمدید است.',
      createdAt: shiftHours(now, -740),
      updatedAt: shiftHours(now, -12),
      isDemo: true,
    },
    {
      id: 'SUB-203',
      customerId: 'cust-4',
      centerName: 'آرنا ایکس مشهد',
      planId: 'ultimate',
      status: 'awaiting_payment',
      paymentStatus: 'pending_verification',
      startDateLabel: 'در انتظار تایید واریز',
      expirationDateLabel: 'پس از فعال‌سازی',
      renewalStatus: 'ثبت‌نام اولیه',
      notes: 'پیش‌فاکتور ارسال شده؛ فعال‌سازی پس از تایید واریز انجام می‌شود.',
      createdAt: shiftHours(now, -8),
      updatedAt: shiftHours(now, -8),
      isDemo: true,
    },
    {
      id: 'SUB-204',
      customerId: 'cust-3',
      centerName: 'کلوب بازی پارس (اصفهان)',
      planId: 'gold',
      status: 'inquiry',
      paymentStatus: 'not_requested',
      startDateLabel: 'تعیین نشده',
      expirationDateLabel: 'تعیین نشده',
      renewalStatus: 'در مرحله بررسی پیشنهاد',
      notes: 'مشتری در مرحله بررسی پیشنهاد پلن طلایی است.',
      createdAt: shiftHours(now, -72),
      updatedAt: shiftHours(now, -18),
      isDemo: true,
    },
  ];

  const tickets = [
    {
      id: 'TKT-308',
      customerId: 'cust-5',
      centerName: 'گیم‌سنتر وکتور (شیراز)',
      subject: 'راهنمایی تنظیم چالش بین گیم‌نتی برای تورنومنت جمعه',
      category: 'شبکه تورنومنت',
      status: 'in_progress',
      priority: 'high',
      assignedTo: 'staff-5',
      createdAt: shiftHours(now, -6),
      updatedAt: shiftHours(now, -2),
      messages: [
        {
          id: 'tm-1',
          authorName: 'پدرام سلیمانی (مشتری)',
          kind: 'customer',
          body: 'سلام، برای ثبت تیم نماینده در تورنومنت فیفا بین دو گیم‌نت می‌خواستیم ترتیب مراحل تایید جایزه را دقیق‌تر راهنمایی بفرمایید.',
          createdAt: shiftHours(now, -6),
        },
        {
          id: 'tm-2',
          authorName: 'پویا حیدری',
          kind: 'internal_note',
          body: 'وضعیت اشتراک بررسی شد؛ پلن ویژه فعال است. راهنمای تصویری ثبت تیم و تایید جایزه در حال ارسال است.',
          createdAt: shiftHours(now, -3),
        },
        {
          id: 'tm-3',
          authorName: 'پویا حیدری',
          kind: 'reply',
          body: 'سلام آقای سلیمانی، دسترسی شبکه تورنومنت روی اشتراک ویژه شما فعال است. پس از ثبت تیم، درخواست چالش را ارسال کنید تا با تایید طرف مقابل، براکت خودکار ساخته شود.',
          createdAt: shiftHours(now, -2),
        },
      ],
      isDemo: true,
    },
    {
      id: 'TKT-307',
      customerId: 'cust-6',
      centerName: 'باشگاه گیم پلاس (کرج)',
      subject: 'تنظیم چاپگر حرارتی فاکتور بوفه در شیفت عصر',
      category: 'تنظیمات و تجهیزات',
      status: 'escalated',
      priority: 'urgent',
      assignedTo: 'staff-5',
      createdAt: shiftHours(now, -14),
      updatedAt: shiftHours(now, -4),
      messages: [
        {
          id: 'tm-4',
          authorName: 'فرزاد اکبری (مشتری)',
          kind: 'customer',
          body: 'عرض فاکتور در پرینتر ۸۰ میلی‌متری کمی حاشیه اضافه می‌اندازد. لطفا راهنمایی بفرمایید.',
          createdAt: shiftHours(now, -14),
        },
        {
          id: 'tm-5',
          authorName: 'پویا حیدری',
          kind: 'internal_note',
          body: 'به دلیل نیاز به بررسی درایور چاپگر مشتری، تیکت برای هماهنگی ریموت به سطح تخصصی ارجاع شد.',
          createdAt: shiftHours(now, -4),
        },
      ],
      isDemo: true,
    },
    {
      id: 'TKT-306',
      customerId: 'cust-5',
      centerName: 'گیم‌سنتر وکتور (شیراز)',
      subject: 'افزودن حساب صندوقدار دوم برای شیفت شب',
      category: 'دسترسی و حساب کاربری',
      status: 'awaiting_customer',
      priority: 'medium',
      assignedTo: 'staff-5',
      createdAt: shiftHours(now, -30),
      updatedAt: shiftHours(now, -15),
      messages: [
        {
          id: 'tm-6',
          authorName: 'پدرام سلیمانی (مشتری)',
          kind: 'customer',
          body: 'لطفاً راهنمای تعریف اپراتور شیفت شب با محدودیت دسترسی به گزارش‌های مالی را ارسال کنید.',
          createdAt: shiftHours(now, -30),
        },
        {
          id: 'tm-7',
          authorName: 'پویا حیدری',
          kind: 'reply',
          body: 'مراحل تنظیم سطح دسترسی برای شما ارسال شد. لطفاً پس از بررسی، تایید بفرمایید که دسترسی شیفت شب بدون مشکل عمل می‌کند.',
          createdAt: shiftHours(now, -15),
        },
      ],
      isDemo: true,
    },
    {
      id: 'TKT-304',
      customerId: 'cust-6',
      centerName: 'باشگاه گیم پلاس (کرج)',
      subject: 'آموزش تنظیم تخفیف پلکانی باشگاه مشتریان',
      category: 'آموزش نرم‌افزار',
      status: 'resolved',
      priority: 'low',
      assignedTo: 'staff-5',
      createdAt: shiftHours(now, -160),
      updatedAt: shiftHours(now, -145),
      messages: [
        {
          id: 'tm-8',
          authorName: 'فرزاد اکبری (مشتری)',
          kind: 'customer',
          body: 'نحوه تعریف پاداش ۲۴ ساعت بازی با تخفیف ۲۰ درصد را توضیح می‌دهید؟',
          createdAt: shiftHours(now, -160),
        },
        {
          id: 'tm-9',
          authorName: 'پویا حیدری',
          kind: 'reply',
          body: 'تنظیمات باشگاه مشتریان با راهنمایی تلفنی انجام و تست شد. در صورت نیاز مجدد در خدمتیم.',
          createdAt: shiftHours(now, -145),
        },
      ],
      isDemo: true,
    },
  ];

  const activities = [
    {
      id: 'act-1',
      customerId: 'cust-2',
      kind: 'assignment',
      title: 'ارجاع درخواست به کارشناس فروش',
      detail: 'درخواست REQ-1040 به امیرحسین مرادی ارجاع داده شد.',
      actorId: 'staff-2',
      createdAt: shiftHours(now, -26),
      tone: 'neutral',
    },
    {
      id: 'act-2',
      customerId: 'cust-4',
      kind: 'note',
      title: 'یادداشت داخلی پیش از تایید پرداخت',
      detail: 'مشتری خواستار شروع آموزش پرسنل بلافاصله پس از تایید رسید واریز شد.',
      actorId: 'staff-3',
      createdAt: shiftHours(now, -7),
      tone: 'info',
    },
  ];

  return {
    meta: {
      seededWithDemoData: true,
      createdAt: new Date(now).toISOString(),
    },
    auth: {
      passcodeHash: null,
      passcodeSalt: null,
      claimedAt: null,
    },
    team,
    customers,
    requests,
    calls,
    followUps,
    subscriptions,
    tenants: [],
    tickets,
    activities,
  };
}

async function readStore() {
  try {
    const raw = await readFile(DATA_URL, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid store');
    parsed.auth ||= { passcodeHash: null, passcodeSalt: null, claimedAt: null };
    parsed.meta ||= { seededWithDemoData: true };
    parsed.team ||= [];
    for (const member of parsed.team) {
      if (typeof member.username !== 'string') member.username = '';
      if (typeof member.active !== 'boolean') member.active = member.active !== false;
    }
    // Seamless migration for legacy stores where no admin username was configured yet
    const hasAdminWithUsername = parsed.team.some(
      (m) => m.role === 'admin' && m.active !== false && normalizeUsername(m.username)
    );
    if (!hasAdminWithUsername) {
      const primaryAdmin = parsed.team.find((m) => m.role === 'admin' && m.active !== false) || parsed.team[0];
      if (primaryAdmin) {
        const defaultTaken = parsed.team.some(
          (m) => m.id !== primaryAdmin.id && normalizeUsername(m.username) === 'admin'
        );
        primaryAdmin.username = defaultTaken ? `admin.${primaryAdmin.id}` : 'admin';
      }
    }
    parsed.customers ||= [];
    parsed.requests ||= [];
    parsed.calls ||= [];
    parsed.followUps ||= [];
    parsed.subscriptions ||= [];
    parsed.tenants ||= [];
    parsed.tickets ||= [];
    parsed.activities ||= [];
    parsed.customerAccounts ||= [];
    parsed.orders ||= [];
    return parsed;
  } catch (err) {
    if (err.code === 'ENOENT') {
      const seeded = buildDemoSeedData();
      await atomicWriteStore(seeded);
      return seeded;
    }
    throw err;
  }
}

async function atomicWriteStore(store) {
  const tempUrl = new URL(`./control-center-data.${process.pid}.${Date.now()}.tmp`, import.meta.url);
  await writeFile(tempUrl, JSON.stringify(store, null, 2), 'utf8');
  await rename(tempUrl, DATA_URL);
}

function mutateStore(mutator) {
  const task = writeQueue.then(async () => {
    const store = await readStore();
    const result = await mutator(store);
    await atomicWriteStore(store);
    return result;
  });
  writeQueue = task.catch(() => {});
  return task;
}

function hashPasscode(passcode, saltHex = randomBytes(16).toString('hex')) {
  const derived = scryptSync(String(passcode), saltHex, 64).toString('hex');
  return { salt: saltHex, hash: derived };
}

function safeEqualStrings(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function verifyPasscode(store, passcode) {
  const envPass = String(process.env.CONTROL_CENTER_PASSCODE ?? '').trim();
  if (envPass) {
    return safeEqualStrings(passcode, envPass);
  }
  if (!store.auth?.passcodeHash || !store.auth?.passcodeSalt) {
    return false;
  }
  const { hash } = hashPasscode(passcode, store.auth.passcodeSalt);
  return safeEqualStrings(hash, store.auth.passcodeHash);
}

function verifyStaffPassword(store, staffMember, passcode) {
  if (!staffMember || staffMember.active === false || !normalizeUsername(staffMember.username)) {
    // Equalize timing when username does not exist or has no login access
    const { hash } = hashPasscode(passcode, DUMMY_SCRYPT_SALT);
    safeEqualStrings(hash, DUMMY_SCRYPT_HASH);
    return false;
  }
  // If the manager defined a dedicated password for this staff member, verify against their personal scrypt hash.
  if (staffMember.passwordHash && staffMember.passwordSalt) {
    const { hash } = hashPasscode(passcode, staffMember.passwordSalt);
    if (safeEqualStrings(hash, staffMember.passwordHash)) {
      return true;
    }
    // Allow env-configured master passcode override for platform admin deployments
    const envPass = String(process.env.CONTROL_CENTER_PASSCODE ?? '').trim();
    if (staffMember.role === 'admin' && envPass) {
      return safeEqualStrings(passcode, envPass);
    }
    return false;
  }
  // Otherwise, members with a manager-defined username authenticate with the panel passcode.
  return verifyPasscode(store, passcode);
}

function getAuthMode(store) {
  const envPass = String(process.env.CONTROL_CENTER_PASSCODE ?? '').trim();
  if (envPass) return 'env_configured';
  if (store.auth?.passcodeHash && store.auth?.passcodeSalt) return 'claimed';
  return 'needs_claim';
}

function createSession(staffMember) {
  const token = randomBytes(32).toString('hex');
  const session = {
    token,
    staffId: staffMember.id,
    username: staffMember.username || '',
    role: staffMember.role,
    name: staffMember.name,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(token, session);
  return session;
}

function revokeSessionsForStaff(staffId, exceptToken = null) {
  for (const [token, sess] of sessions.entries()) {
    if (sess.staffId === staffId && token !== exceptToken) {
      sessions.delete(token);
    }
  }
}

export function getStaffSessionFromRequest(request) {
  const authHeader = String(request.headers?.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookies = parseCookies(request);
  const cookieToken = String(cookies[STAFF_SESSION_COOKIE] || '').trim();
  const token = bearerToken || cookieToken;
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return { ...session, authSource: bearerToken ? 'bearer' : 'cookie' };
}

function getSessionFromRequest(request) {
  return getStaffSessionFromRequest(request);
}

export function getCustomerSessionFromRequest(request) {
  const cookies = parseCookies(request);
  const token = String(cookies[CUSTOMER_SESSION_COOKIE] || '').trim();
  if (!token) return null;
  const session = customerSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    customerSessions.delete(token);
    return null;
  }
  return session;
}

function sanitizeTeamMember(m) {
  return {
    id: m.id,
    name: m.name,
    username: m.username || '',
    role: m.role,
    title: m.title,
    email: m.email,
    active: m.active !== false,
    hasCustomPassword: Boolean(m.passwordHash && m.passwordSalt),
  };
}

function sanitizeTenantForClient(t) {
  const planId = normalizeTenantPlanId(t.planId);
  const entitlements = getPlanEntitlements(planId);
  return {
    id: t.id,
    customerId: t.customerId,
    subscriptionId: t.subscriptionId || '',
    slug: t.slug,
    panelUrl: `/p/${t.slug}`,
    username: t.username,
    centerName: t.centerName,
    city: t.city || '',
    logoDataUrl: isSafeLogoDataUrl(t.logoDataUrl) ? t.logoDataUrl : '',
    planId,
    planLabel: entitlements.label,
    entitlements: entitlements.features,
    status: t.status || 'active',
    isActive: isTenantSubscriptionActive(t.status),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    lastLoginAt: t.lastLoginAt || '',
  };
}

export function resolveTenantDirectory(slug) {
  const clean = String(slug || '').trim().toLowerCase();
  if (!isValidTenantSlug(clean)) {
    throw Object.assign(new Error('شناسه پنل اختصاصی معتبر نیست.'), { status: 400 });
  }
  const targetDir = resolve(TENANTS_ROOT, clean);
  if (!targetDir.startsWith(TENANTS_ROOT + sep)) {
    throw Object.assign(new Error('مسیر ذخیره‌سازی پنل مجاز نیست.'), { status: 400 });
  }
  return targetDir;
}

async function initializeTenantWorkspaceFiles(slug) {
  const tenantDir = resolveTenantDirectory(slug);
  await mkdir(tenantDir, { recursive: true });
  const defaults = buildEmptyTenantDataDefaults();
  for (const [filename, value] of Object.entries(defaults)) {
    const filePath = resolve(tenantDir, filename);
    if (!filePath.startsWith(tenantDir + sep)) continue;
    try {
      await access(filePath);
    } catch {
      await writeFile(filePath, JSON.stringify(value), 'utf8');
    }
  }
  return tenantDir;
}

function revokeTenantSessions(tenantId) {
  for (const [token, sess] of tenantSessions.entries()) {
    if (sess.tenantId === tenantId) {
      tenantSessions.delete(token);
    }
  }
}

async function provisionOrSyncTenantForSubscription(store, sub, actorName, actorId) {
  store.tenants ||= [];
  const cust = store.customers.find((c) => c.id === sub.customerId) || null;
  const nowIso = new Date().toISOString();
  const planId = normalizeTenantPlanId(sub.planId);
  let tenant =
    store.tenants.find((t) => t.customerId === sub.customerId) ||
    store.tenants.find((t) => t.subscriptionId === sub.id) ||
    null;

  if (tenant) {
    tenant.subscriptionId = sub.id;
    tenant.planId = planId;
    tenant.status = sub.status;
    tenant.centerName = cust?.centerName || sub.centerName || tenant.centerName;
    tenant.city = cust?.city || tenant.city || '';
    if (cust && isSafeLogoDataUrl(cust.logoDataUrl)) {
      tenant.logoDataUrl = cust.logoDataUrl;
    }
    tenant.updatedAt = nowIso;
    sub.tenantId = tenant.id;
    sub.tenantSlug = tenant.slug;
    sub.panelUrl = `/p/${tenant.slug}`;

    if (!isTenantSubscriptionActive(sub.status)) {
      revokeTenantSessions(tenant.id);
    } else {
      await initializeTenantWorkspaceFiles(tenant.slug);
    }
    return {
      tenant: sanitizeTenantForClient(tenant),
      created: false,
      initialPassword: null,
    };
  }

  if (sub.status !== 'active') {
    return null;
  }

  const existingSlugs = store.tenants.map((t) => t.slug);
  const existingUsernames = store.tenants.map((t) => t.username);
  const slug = generateUniqueTenantSlug(cust?.centerName || sub.centerName || 'gamenet', existingSlugs);
  const username = generateTenantUsername(slug, existingUsernames);
  const initialPassword = buildInitialPasswordFromBytes(randomBytes(16));
  const { salt, hash } = hashPasscode(initialPassword);

  await initializeTenantWorkspaceFiles(slug);

  tenant = {
    id: uid('ten'),
    customerId: sub.customerId,
    subscriptionId: sub.id,
    slug,
    username,
    passwordSalt: salt,
    passwordHash: hash,
    centerName: cust?.centerName || sub.centerName || 'گیم‌نت اختصاصی',
    city: cust?.city || '',
    logoDataUrl: cust && isSafeLogoDataUrl(cust.logoDataUrl) ? cust.logoDataUrl : '',
    planId,
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
    lastLoginAt: '',
  };
  store.tenants.unshift(tenant);

  sub.tenantId = tenant.id;
  sub.tenantSlug = tenant.slug;
  sub.panelUrl = `/p/${tenant.slug}`;

  store.activities.unshift({
    id: uid('act'),
    customerId: sub.customerId,
    kind: 'subscription',
    title: 'ساخت خودکار پنل اختصاصی گیم‌نت',
    detail: `پنل اختصاصی در نشانی /p/${slug} با نام کاربری ${username} و ${getPlanEntitlements(planId).label} آماده شد (توسط ${actorName}).`,
    actorId: actorId || 'system',
    createdAt: nowIso,
    tone: 'success',
  });

  return {
    tenant: sanitizeTenantForClient(tenant),
    created: true,
    initialPassword,
  };
}

/**
 * Shared idempotent activation pipeline for both:
 * 1) Manual support/sales activation button in /control-center ("فعال‌سازی")
 * 2) Future automatic payment gateway webhook callback (autoActivatePaidOrder)
 */
async function activateRequestAndProvisionPanel(store, reqItem, { actorName = 'سیستم پرداخت خودکار', actorId = 'system', sourceLabel = 'تایید دستی پشتیبانی' } = {}) {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const planId = normalizeTenantPlanId(reqItem.planId);
  const ccPlanId = toControlCenterPlanId(planId);

  reqItem.paymentVerified = true;
  reqItem.pipelineStage = 'won';
  reqItem.salesStatus = 'won';
  reqItem.closedAt = reqItem.closedAt || nowIso;
  reqItem.updatedAt = nowIso;

  store.subscriptions ||= [];
  store.orders ||= [];
  store.customerAccounts ||= [];
  store.activities ||= [];

  const matchedOrder =
    store.orders.find((o) => o.requestId === reqItem.id) ||
    store.orders.find(
      (o) =>
        !o.requestId &&
        o.customerId === reqItem.customerId &&
        o.status === 'awaiting_support' &&
        Array.isArray(o.items) &&
        o.items.length === 1 &&
        normalizeTenantPlanId(o.items[0].planId) === planId
    ) ||
    null;

  const matchedItem =
    matchedOrder?.items?.find((i) => normalizeTenantPlanId(i.planId) === planId) ||
    matchedOrder?.items?.[0] ||
    null;
  const durationMonths = Math.min(120, Math.max(1, Number.parseInt(matchedItem?.quantity, 10) || 1));

  let sub =
    store.subscriptions.find((s) => s.requestId === reqItem.id) ||
    (matchedOrder?.subscriptionIds?.length
      ? store.subscriptions.find((s) => matchedOrder.subscriptionIds.includes(s.id))
      : null) ||
    store.subscriptions.find(
      (s) => s.customerId === reqItem.customerId && s.planId === ccPlanId && s.status !== 'cancelled'
    ) ||
    store.subscriptions.find((s) => s.customerId === reqItem.customerId && s.status !== 'cancelled') ||
    null;

  const startLabel = new Intl.DateTimeFormat('fa-IR').format(new Date(nowMs));
  const endLabel = new Intl.DateTimeFormat('fa-IR').format(
    new Date(nowMs + durationMonths * 30 * 24 * 3600 * 1000)
  );
  const termNote = durationMonths > 1 ? ` (${durationMonths} ماهه)` : '';

  if (!sub) {
    sub = {
      id: nextSequentialId(store.subscriptions, 'SUB', 205),
      requestId: reqItem.id,
      customerId: reqItem.customerId,
      centerName: reqItem.centerName,
      planId: ccPlanId,
      status: 'active',
      paymentStatus: 'verified',
      startDateLabel: startLabel,
      expirationDateLabel: endLabel,
      renewalStatus: durationMonths > 1 ? `فعال · ${durationMonths} ماهه` : 'فعال',
      notes: `فعال‌سازی ${sourceLabel} برای ${getPlanEntitlements(planId).label}${termNote}.`,
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemo: false,
    };
    store.subscriptions.unshift(sub);
  } else {
    sub.requestId = reqItem.id;
    sub.planId = ccPlanId;
    sub.status = 'active';
    sub.paymentStatus = 'verified';
    sub.startDateLabel = startLabel;
    sub.expirationDateLabel = endLabel;
    sub.renewalStatus = durationMonths > 1 ? `فعال · ${durationMonths} ماهه` : 'فعال';
    sub.notes = `فعال‌سازی ${sourceLabel} برای ${getPlanEntitlements(planId).label}${termNote}.`;
    sub.updatedAt = nowIso;
  }

  const provisionedPanel = await provisionOrSyncTenantForSubscription(store, sub, actorName, actorId);

  if (provisionedPanel?.tenant) {
    const t = provisionedPanel.tenant;
    reqItem.tenantId = t.id;
    reqItem.tenantSlug = t.slug;
    reqItem.panelUrl = t.panelUrl;

    // Strictly activate only the order belonging to THIS request (never unrelated unpaid orders!)
    if (matchedOrder) {
      matchedOrder.status = 'active';
      matchedOrder.tenantId = t.id;
      matchedOrder.tenantSlug = t.slug;
      matchedOrder.panelUrl = t.panelUrl;
      matchedOrder.activatedAt = nowIso;
    }

    const account = store.customerAccounts.find((a) => a.customerId === reqItem.customerId);
    if (account) {
      account.tenantId = t.id;
      account.tenantSlug = t.slug;
      account.activePlanId = planId;
      account.updatedAt = nowIso;
    }
  }

  store.activities.unshift({
    id: uid('act'),
    customerId: reqItem.customerId,
    kind: 'subscription',
    title: `فعال‌سازی ${getPlanEntitlements(planId).label} (${sourceLabel})`,
    detail: provisionedPanel?.tenant
      ? `پنل اختصاصی در نشانی ${provisionedPanel.tenant.panelUrl} با امکانات دقیق ${getPlanEntitlements(planId).label} فعال شد (توسط ${actorName}).`
      : `اشتراک برای ${reqItem.centerName} فعال شد.`,
    actorId: actorId || 'system',
    createdAt: nowIso,
    tone: 'success',
  });

  return { provisionedPanel, subscription: sub, request: reqItem };
}

/**
 * Ready-to-connect hook for future online payment gateway webhooks (e.g. ZarinPal/bank callback).
 * Call once payment is cryptographically verified by the gateway to auto-activate the exact purchased plan.
 */
export async function autoActivatePaidOrder(orderId, paymentRef = '') {
  return mutateStore(async (store) => {
    const order = (store.orders || []).find((o) => o.id === orderId);
    if (!order) {
      throw Object.assign(new Error('سفارش مورد نظر یافت نشد.'), { status: 404 });
    }
    const reqItem =
      (store.requests || []).find((r) => r.id === order.requestId) ||
      (store.requests || []).find((r) => r.customerId === order.customerId);
    if (!reqItem) {
      throw Object.assign(new Error('درخواست متناظر با سفارش یافت نشد.'), { status: 404 });
    }
    order.paymentRef = String(paymentRef || '').trim().slice(0, 120);
    return activateRequestAndProvisionPanel(store, reqItem, {
      actorName: 'درگاه پرداخت آنلاین',
      actorId: 'payment-gateway',
      sourceLabel: order.paymentRef ? `پرداخت خودکار (${order.paymentRef})` : 'پرداخت خودکار',
    });
  });
}

function issueTenantSessionToken(tenant) {
  const token = randomBytes(32).toString('hex');
  tenantSessions.set(token, {
    token,
    tenantId: tenant.id,
    slug: tenant.slug,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function findSubscriptionForTenant(store, tenant) {
  if (!tenant) return null;
  const subs = store.subscriptions || [];
  return (
    (tenant.subscriptionId && subs.find((s) => s.id === tenant.subscriptionId)) ||
    subs.find((s) => s.customerId === tenant.customerId && isTenantSubscriptionActive(s.status)) ||
    subs.find((s) => s.customerId === tenant.customerId) ||
    null
  );
}

function findActiveTenantForCustomer(store, customerId) {
  if (!customerId) return null;
  const tenant = (store.tenants || []).find((t) => t.customerId === customerId);
  if (!tenant) return null;
  const sub = findSubscriptionForTenant(store, tenant);
  const effectiveStatus = sub?.status || tenant.status || 'active';
  if (!isTenantSubscriptionActive(effectiveStatus)) return null;
  return { tenant, sub, effectiveStatus };
}

function sanitizeStoreForClient(store, session) {
  const currentStaff =
    store.team.find((m) => m.id === session.staffId) ||
    { id: session.staffId, name: session.name, username: session.username || '', role: session.role, title: 'عضو تیم', email: '', active: true };

  return {
    meta: {
      seededWithDemoData: Boolean(store.meta?.seededWithDemoData),
      authMode: getAuthMode(store),
    },
    currentUser: {
      id: currentStaff.id,
      name: currentStaff.name,
      username: currentStaff.username || '',
      role: currentStaff.role,
      title: currentStaff.title,
      email: currentStaff.email,
      permissions: INTERNAL_ROLES[currentStaff.role]?.permissions || [],
    },
    team: store.team.map(sanitizeTeamMember),
    customers: store.customers,
    requests: store.requests,
    calls: store.calls,
    followUps: store.followUps,
    subscriptions: store.subscriptions,
    tenants: (store.tenants || []).map(sanitizeTenantForClient),
    tickets: store.tickets,
    activities: store.activities,
  };
}

async function readJsonBody(request, maxBytes = 128 * 1024) {
  const contentType = String(request.headers['content-type'] || '');
  if (!/^application\/json(?:;|$)/i.test(contentType)) {
    throw Object.assign(new Error('نوع محتوا باید application/json باشد.'), { status: 415 });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) {
      request.resume();
      throw Object.assign(new Error('حجم داده ارسالی بیش از حد مجاز است.'), { status: 413 });
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Body must be a JSON object');
    }
    return parsed;
  } catch {
    throw Object.assign(new Error('قالب JSON ارسالی معتبر نیست.'), { status: 400 });
  }
}

function sendJson(response, status, body, extraHeaders = {}) {
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(payload.byteLength),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  }).end(payload);
}

function checkSlidingRateLimit(storeMap, key, windowMs, maxHits) {
  const now = Date.now();
  const hits = (storeMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxHits) {
    return false;
  }
  hits.push(now);
  storeMap.set(key, hits);
  return true;
}

function checkPublicRateLimit(request) {
  const ip = getClientIp(request);
  return checkSlidingRateLimit(publicRateHits, `ip:${ip}`, PUBLIC_RATE_LIMIT_WINDOW_MS, 150);
}

function checkAuthRateLimit(request, identifierKey = '') {
  const ip = getClientIp(request);
  const normId = String(identifierKey || '').trim().toLowerCase();
  if (normId) {
    if (!checkSlidingRateLimit(authRateHits, `id:${ip}:${normId}`, AUTH_RATE_LIMIT_WINDOW_MS, 12)) {
      return false;
    }
    // Generous global IP cap so random probes cannot lock out legitimate staff or customers sharing NAT/proxy
    return checkSlidingRateLimit(authRateHits, `ip:${ip}`, AUTH_RATE_LIMIT_WINDOW_MS, 250);
  }
  return checkSlidingRateLimit(authRateHits, `ip:${ip}`, AUTH_RATE_LIMIT_WINDOW_MS, AUTH_RATE_LIMIT_MAX);
}

function checkTenantAuthRateLimit(request, usernameKey = '') {
  const ip = getClientIp(request);
  const normUser = String(usernameKey || '').trim().toLowerCase();
  if (normUser) {
    if (!checkSlidingRateLimit(tenantAuthRateHits, `id:${ip}:${normUser}`, AUTH_RATE_LIMIT_WINDOW_MS, 12)) {
      return false;
    }
    return checkSlidingRateLimit(tenantAuthRateHits, `ip:${ip}`, AUTH_RATE_LIMIT_WINDOW_MS, 200);
  }
  return checkSlidingRateLimit(tenantAuthRateHits, `ip:${ip}`, AUTH_RATE_LIMIT_WINDOW_MS, 200);
}

function checkTenantTicketRateLimit(tenantId) {
  const key = String(tenantId || 'unknown');
  const now = Date.now();
  const hits = (tenantTicketRateHits.get(key) || []).filter((ts) => now - ts < PUBLIC_RATE_LIMIT_WINDOW_MS);
  if (hits.length >= 12) {
    return false;
  }
  hits.push(now);
  tenantTicketRateHits.set(key, hits);
  return true;
}

const CONTACT_CHANNEL_LABELS = Object.freeze({
  phone: 'تماس تلفنی',
  telegram: 'تلگرام',
  whatsapp: 'واتساپ',
});

const REQUESTED_FEATURE_LABELS = Object.freeze({
  buffet: 'بوفه و فروش خوراکی',
  loyalty: 'باشگاه مشتریان و کیف پول',
  studio3d: 'طراحی سه‌بعدی سالن',
  tournament: 'تورنومنت بین گیم‌نت‌ها',
  pos: 'چاپگر فیش / کارت‌خوان',
});

function verifyRasterLogoMagicBytes(dataUrl) {
  if (!dataUrl) return true;
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!match) return false;
  const format = match[1];
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length < 12 || buf.length > 160 * 1024) return false;
  if (format === 'png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (format === 'jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (format === 'webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function createPurchaseInquiryRecord(store, normalized, actorName = 'ورودی سامانه') {
  const nowIso = new Date().toISOString();
  const featureLabels = (normalized.requestedFeatures || [])
    .map((id) => REQUESTED_FEATURE_LABELS[id] || id)
    .filter(Boolean);
  const channelLabel = CONTACT_CHANNEL_LABELS[normalized.contactChannel] || 'تماس تلفنی';
  const enrichedNoteParts = [];
  if (normalized.internalNotes) enrichedNoteParts.push(normalized.internalNotes);
  if (featureLabels.length) enrichedNoteParts.push(`امکانات مورد نیاز: ${featureLabels.join('، ')}`);
  if (normalized.contactChannel && normalized.contactChannel !== 'phone') {
    enrichedNoteParts.push(`روش ترجیحی ارتباط: ${channelLabel}`);
  }
  const combinedNotes = enrichedNoteParts.join(' · ');

  let customer = store.customers.find(
    (c) => c.phone === normalized.phone || (c.centerName === normalized.centerName && c.name === normalized.customerName)
  );
  if (!customer) {
    customer = {
      id: uid('cust'),
      name: normalized.customerName,
      centerName: normalized.centerName,
      city: normalized.city || '',
      phone: normalized.phone,
      email: normalized.email,
      stationCount: normalized.stationCount || 'در انتظار تکمیل اطلاعات سالن',
      contactChannel: normalized.contactChannel || 'phone',
      requestedFeatures: featureLabels,
      logoDataUrl: normalized.logoDataUrl || '',
      assignedTo: normalized.assignedTo || '',
      createdAt: nowIso,
      lastContactAt: '',
      contactAttempts: 0,
      tags: [
        normalized.source === 'landing_page' ? 'ورودی سایت' : 'درخواست جدید',
        ...(normalized.logoDataUrl ? ['دارای لوگو'] : []),
      ],
      isDemo: false,
    };
    store.customers.unshift(customer);
  } else {
    if (normalized.email && !customer.email) customer.email = normalized.email;
    if (normalized.city && !customer.city) customer.city = normalized.city;
    if (normalized.stationCount) customer.stationCount = normalized.stationCount;
    if (normalized.contactChannel) customer.contactChannel = normalized.contactChannel;
    if (featureLabels.length) customer.requestedFeatures = featureLabels;
    if (normalized.logoDataUrl) customer.logoDataUrl = normalized.logoDataUrl;
  }

  const assigned = Boolean(normalized.assignedTo);
  const reqRecord = {
    id: nextSequentialId(store.requests, 'REQ', 1042),
    customerId: customer.id,
    customerName: normalized.customerName,
    centerName: normalized.centerName,
    city: normalized.city || '',
    phone: normalized.phone,
    email: normalized.email,
    planId: normalized.planId,
    source: normalized.source,
    stationCount: normalized.stationCount || '',
    contactChannel: normalized.contactChannel || 'phone',
    requestedFeatures: featureLabels,
    logoDataUrl: normalized.logoDataUrl || '',
    salesStatus: assigned ? 'assigned' : 'new_request',
    pipelineStage: 'new_leads',
    assignedTo: normalized.assignedTo || '',
    createdAt: nowIso,
    updatedAt: nowIso,
    nextFollowUpAt: normalized.nextFollowUpAt || shiftHours(Date.now(), 2),
    contactAttempts: 0,
    lastContactOutcome: '',
    internalNotes: combinedNotes,
    paymentVerified: false,
    lossReason: '',
    isDemo: false,
  };
  store.requests.unshift(reqRecord);

  // Create initial follow-up so no purchase request is ever forgotten
  const initialFollowUp = {
    id: uid('fu'),
    customerId: customer.id,
    requestId: reqRecord.id,
    planId: reqRecord.planId,
    scheduledAt: reqRecord.nextFollowUpAt,
    assignedTo: reqRecord.assignedTo,
    previousOutcome: '',
    salesStatus: reqRecord.salesStatus,
    note: 'اولین تماس و نیازسنجی برای درخواست خرید ثبت‌شده.',
    status: 'pending',
    completedAt: '',
  };
  store.followUps.unshift(initialFollowUp);

  // Also register inquiry-level subscription tracking entry if none exists for customer
  if (!store.subscriptions.some((s) => s.customerId === customer.id)) {
    store.subscriptions.unshift({
      id: nextSequentialId(store.subscriptions, 'SUB', 205),
      requestId: reqRecord.id,
      customerId: customer.id,
      centerName: customer.centerName,
      planId: reqRecord.planId,
      status: 'inquiry',
      paymentStatus: 'not_requested',
      startDateLabel: 'تعیین نشده',
      expirationDateLabel: 'تعیین نشده',
      renewalStatus: 'درخواست اولیه',
      notes: 'ثبت‌شده همزمان با درخواست خرید اولیه.',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemo: false,
    });
  }

  store.activities.unshift({
    id: uid('act'),
    customerId: customer.id,
    kind: 'inquiry',
    title: `ثبت درخواست خرید ${reqRecord.id} (پلن ${getPlanMeta(reqRecord.planId).label})`,
    detail: normalized.internalNotes || 'درخواست خرید جدید وارد صف بررسی شد.',
    actorName,
    createdAt: nowIso,
    tone: 'accent',
  });

  return { request: reqRecord, customer };
}

export async function handleControlCenterApi(request, response, pathname) {
  const method = request.method;

  // 1. Auth status (public metadata only — never leaks staff lists, hashes, or customer records)
  if (pathname === '/api/control-center/auth/status' && method === 'GET') {
    const store = await readStore();
    const session = getSessionFromRequest(request);
    return sendJson(response, 200, {
      authMode: getAuthMode(store),
      authenticated: Boolean(session),
    });
  }

  // 2. First-run admin claim (atomically locks once claimed or when env passcode is configured)
  if (pathname === '/api/control-center/auth/claim' && method === 'POST') {
    if (!checkAuthRateLimit(request)) {
      return sendJson(response, 429, { error: 'تعداد تلاش‌های ورود بیش از حد مجاز است. چند دقیقه دیگر تلاش کنید.' });
    }
    const body = await readJsonBody(request);
    const passcode = String(body.passcode ?? '').trim();
    const requestedUsername = String(body.username ?? '').trim() || 'admin';
    const normalizedUsername = normalizeUsername(requestedUsername);

    if (!isValidUsername(normalizedUsername)) {
      return sendJson(response, 400, {
        error: 'نام کاربری مدیر باید ۳ تا ۳۲ کاراکتر و شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.',
      });
    }
    if (passcode.length < 8 || passcode.length > 128) {
      return sendJson(response, 400, { error: 'رمز عبور داخلی باید حداقل ۸ کاراکتر باشد.' });
    }
    const result = await mutateStore((store) => {
      if (getAuthMode(store) !== 'needs_claim') {
        throw Object.assign(new Error('رمز عبور مدیریت قبلاً تنظیم شده است. لطفاً با نام کاربری و رمز عبور وارد شوید.'), { status: 409 });
      }
      const { salt, hash } = hashPasscode(passcode);
      store.auth = {
        passcodeSalt: salt,
        passcodeHash: hash,
        claimedAt: new Date().toISOString(),
      };
      const adminStaff = store.team.find((m) => m.role === 'admin' && m.active !== false) || store.team[0];
      if (!adminStaff) {
        throw Object.assign(new Error('حساب کاربری مدیر در سامانه یافت نشد.'), { status: 500 });
      }
      adminStaff.username = normalizedUsername;
      const session = createSession(adminStaff);
      return { token: session.token, state: sanitizeStoreForClient(store, session) };
    });
    return sendJson(response, 201, result, {
      'Set-Cookie': buildNamedSessionCookie(STAFF_SESSION_COOKIE, result.token, request, false),
    });
  }

  // 3. Login strictly with manager-defined username + verified password
  if (pathname === '/api/control-center/auth/login' && method === 'POST') {
    const body = await readJsonBody(request);
    const username = normalizeUsername(body.username);
    const passcode = String(body.passcode ?? '').trim();

    if (!username || !passcode) {
      return sendJson(response, 400, { error: 'نام کاربری و رمز عبور را وارد کنید.' });
    }
    if (!checkAuthRateLimit(request, username)) {
      return sendJson(response, 429, { error: 'تعداد تلاش‌های ورود بیش از حد مجاز است. چند دقیقه دیگر تلاش کنید.' });
    }

    const store = await readStore();
    if (getAuthMode(store) === 'needs_claim') {
      return sendJson(response, 409, { error: 'ابتدا باید نام کاربری مدیر و رمز عبور اولیه مرکز کنترل را تعریف کنید.' });
    }

    const envSalesUser = normalizeUsername(process.env.SALES_USERNAME || '');
    const envSalesPass = String(process.env.SALES_PASSWORD ?? '');
    const isEnvSalesMatch =
      Boolean(envSalesUser && envSalesPass) &&
      username === envSalesUser &&
      safeEqualStrings(passcode, envSalesPass);

    let staff = store.team.find(
      (m) => m.active !== false && normalizeUsername(m.username) === username
    );

    if (isEnvSalesMatch) {
      if (!staff) {
        staff = {
          id: 'staff-sales-env',
          name: 'تیم فروش و پشتیبانی',
          username: envSalesUser,
          role: 'manager',
          title: 'فروش و پشتیبانی',
          email: 'sales@metrogame.ir',
          active: true,
        };
      }
    } else if (!verifyStaffPassword(store, staff, passcode)) {
      return sendJson(response, 401, { error: 'نام کاربری یا رمز عبور نادرست است.' });
    }

    const session = createSession(staff);
    return sendJson(
      response,
      200,
      {
        token: session.token,
        redirectTo: '/control-center',
        state: sanitizeStoreForClient(store, session),
      },
      {
        'Set-Cookie': buildNamedSessionCookie(STAFF_SESSION_COOKIE, session.token, request, false),
      }
    );
  }

  // 4. Public inquiry submission (from Landing Page or external web forms)
  if (pathname === '/api/control-center/public/inquiries' && method === 'POST') {
    if (!checkPublicRateLimit(request)) {
      return sendJson(response, 429, { error: 'تعداد درخواست‌ها بیش از حد مجاز است. دقایقی دیگر تلاش کنید.' });
    }
    const body = await readJsonBody(request, 280 * 1024);
    const check = validatePurchaseRequestInput({ ...body, source: body.source || 'landing_page' });
    if (!check.ok) {
      const firstError = Object.values(check.errors)[0] || 'اطلاعات فرم درخواست ناقص یا نامعتبر است.';
      return sendJson(response, 400, { error: firstError, errors: check.errors });
    }
    if (check.normalized.logoDataUrl && !verifyRasterLogoMagicBytes(check.normalized.logoDataUrl)) {
      return sendJson(response, 400, {
        error: 'فایل لوگوی ارسالی معتبر نیست. فقط تصویر واقعی PNG، JPG یا WebP پذیرفته می‌شود.',
      });
    }
    const created = await mutateStore((store) => createPurchaseInquiryRecord(store, check.normalized, 'فرم سایت'));
    return sendJson(response, 201, {
      ok: true,
      requestId: created.request.id,
      message: 'درخواست شما در صف بررسی تیم فروش مترو گیم ثبت شد.',
    });
  }

  // ---- AUTHENTICATION & RBAC BARRIER FOR ALL INTERNAL CONTROL CENTER ENDPOINTS ----
  const session = getSessionFromRequest(request);
  if (!session) {
    const customerSession = getCustomerSessionFromRequest(request);
    const tenantCtx = await getActiveTenantContext(request);
    if (customerSession || tenantCtx) {
      return sendJson(response, 403, {
        error: 'دسترسی غیرمجاز: حساب کاربری شما اجازه دسترسی به داشبورد فروش و پشتیبانی را ندارد.',
      });
    }
    return sendJson(response, 401, { error: 'برای دسترسی به مرکز کنترل باید وارد حساب کاربری داخلی شوید.' });
  }
  if (session.authSource === 'cookie' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    if (!verifySameOriginRequest(request)) {
      return sendJson(response, 403, { error: 'درخواست از مبدا غیرمجاز مسدود شد.' });
    }
  }

  // 5. Logout
  if (pathname === '/api/control-center/auth/logout' && method === 'POST') {
    sessions.delete(session.token);
    return sendJson(
      response,
      200,
      { ok: true },
      { 'Set-Cookie': buildNamedSessionCookie(STAFF_SESSION_COOKIE, '', request, true) }
    );
  }

  // 6. Switch active internal staff profile (Platform Admin Only — server-enforced RBAC)
  if (pathname === '/api/control-center/auth/switch-staff' && method === 'POST') {
    if (!hasRolePermission(session.role, 'manage_settings')) {
      return sendJson(response, 403, { error: 'تغییر پروفایل کارشناس فقط برای مدیر پلتفرم مجاز است.' });
    }
    const body = await readJsonBody(request);
    const staffId = String(body.staffId ?? '').trim();
    const store = await readStore();
    const staff = store.team.find((m) => m.id === staffId && m.active !== false);
    if (!staff) {
      return sendJson(response, 404, { error: 'عضو تیم مورد نظر یافت نشد.' });
    }
    session.staffId = staff.id;
    session.username = staff.username || '';
    session.role = staff.role;
    session.name = staff.name;
    return sendJson(response, 200, { state: sanitizeStoreForClient(store, session) });
  }

  // 7. Full Control Center State
  if (pathname === '/api/control-center/state' && method === 'GET') {
    const store = await readStore();
    return sendJson(response, 200, sanitizeStoreForClient(store, session));
  }

  // 8. Create Purchase Request internally
  if (pathname === '/api/control-center/requests' && method === 'POST') {
    if (!hasRolePermission(session.role, 'manage_requests')) {
      return sendJson(response, 403, { error: 'نقش شما مجوز ثبت درخواست خرید جدید ندارد.' });
    }
    const body = await readJsonBody(request);
    const check = validatePurchaseRequestInput(body);
    if (!check.ok) {
      return sendJson(response, 400, { error: 'لطفاً فیلدهای الزامی درخواست خرید را تکمیل کنید.', errors: check.errors });
    }
    const updatedState = await mutateStore((store) => {
      createPurchaseInquiryRecord(store, check.normalized, session.name);
      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 201, { state: updatedState });
  }

  // 9. Update Purchase Request (status, pipeline stage, assignment, notes, payment verification)
  const reqMatch = pathname.match(/^\/api\/control-center\/requests\/([\w-]+)$/);
  if (reqMatch && method === 'PATCH') {
    const requestId = reqMatch[1];
    const body = await readJsonBody(request);

    const updatedState = await mutateStore(async (store) => {
      const reqItem = store.requests.find((r) => r.id === requestId);
      if (!reqItem) throw Object.assign(new Error('درخواست خرید یافت نشد.'), { status: 404 });

      const nowIso = new Date().toISOString();
      const customer = store.customers.find((c) => c.id === reqItem.customerId);

      // Assignment change
      if (body.assignedTo !== undefined && body.assignedTo !== reqItem.assignedTo) {
        if (!hasRolePermission(session.role, 'assign_owner')) {
          throw Object.assign(new Error('تغییر مسئول درخواست فقط برای مدیر فروش یا مدیر پلتفرم مجاز است.'), { status: 403 });
        }
        const nextStaff = body.assignedTo ? store.team.find((m) => m.id === body.assignedTo) : null;
        if (body.assignedTo && !nextStaff) {
          throw Object.assign(new Error('کارشناس انتخاب‌شده معتبر نیست.'), { status: 400 });
        }
        reqItem.assignedTo = nextStaff ? nextStaff.id : '';
        if (customer && nextStaff) customer.assignedTo = nextStaff.id;
        if (reqItem.salesStatus === 'new_request' && nextStaff) {
          reqItem.salesStatus = 'assigned';
        }
        store.activities.unshift({
          id: uid('act'),
          customerId: reqItem.customerId,
          kind: 'assignment',
          title: nextStaff ? `ارجاع درخواست به ${nextStaff.name}` : 'لغو ارجاع درخواست',
          detail: `درخواست ${reqItem.id} توسط ${session.name} به‌روزرسانی شد.`,
          actorId: session.staffId,
          createdAt: nowIso,
          tone: 'neutral',
        });
      }

      // Payment verification flag (requires verify_payment permission)
      if (body.paymentVerified !== undefined && Boolean(body.paymentVerified) !== Boolean(reqItem.paymentVerified)) {
        if (!hasRolePermission(session.role, 'verify_payment')) {
          throw Object.assign(new Error('تایید پرداخت فقط توسط مدیر فروش یا مدیر پلتفرم انجام می‌شود.'), { status: 403 });
        }
        reqItem.paymentVerified = Boolean(body.paymentVerified);
        const sub = store.subscriptions.find((s) => s.customerId === reqItem.customerId);
        if (sub) {
          sub.paymentStatus = reqItem.paymentVerified ? 'verified' : 'pending_verification';
          sub.updatedAt = nowIso;
        }
        store.activities.unshift({
          id: uid('act'),
          customerId: reqItem.customerId,
          kind: 'subscription',
          title: reqItem.paymentVerified ? 'تایید رسمی پرداخت ثبت شد' : 'وضعیت تایید پرداخت لغو شد',
          detail: `توسط ${session.name} برای درخواست ${reqItem.id}`,
          actorId: session.staffId,
          createdAt: nowIso,
          tone: reqItem.paymentVerified ? 'success' : 'warning',
        });
      }

      // Pipeline stage transition or explicit sales status transition
      const requestedStage = body.pipelineStage;
      const requestedStatus = body.salesStatus;
      if (requestedStage !== undefined || requestedStatus !== undefined) {
        const targetStage = requestedStage || getSalesStatusMeta(requestedStatus).pipelineStage;
        const targetStatus = requestedStatus || getPipelineStageMeta(targetStage).defaultStatus;
        if (!SALES_STATUSES.some((s) => s.id === targetStatus)) {
          throw Object.assign(new Error('وضعیت فروش معتبر نیست.'), { status: 400 });
        }
        if (!PIPELINE_STAGES.some((s) => s.id === targetStage)) {
          throw Object.assign(new Error('مرحله فروش معتبر نیست.'), { status: 400 });
        }

        const effectivePaymentVerified =
          body.paymentVerified !== undefined ? Boolean(body.paymentVerified) : Boolean(reqItem.paymentVerified);
        const lossReason = body.lossReason !== undefined ? String(body.lossReason).trim().slice(0, 400) : reqItem.lossReason;

        const transition = validatePipelineStageTransition({
          targetStage,
          paymentVerified: effectivePaymentVerified,
          lossReason,
          roleId: session.role,
        });
        if (!transition.ok) {
          throw Object.assign(new Error(transition.error), { status: 400 });
        }

        const prevStatusLabel = getSalesStatusMeta(reqItem.salesStatus).label;
        reqItem.pipelineStage = targetStage;
        reqItem.salesStatus = targetStatus;
        if (targetStage === 'lost') {
          reqItem.lossReason = lossReason;
          reqItem.closedAt = nowIso;
        }
        let provisionedPanel = null;
        if (targetStage === 'won') {
          const activated = await activateRequestAndProvisionPanel(store, reqItem, {
            actorName: session.name,
            actorId: session.staffId,
            sourceLabel: 'تایید و فعال‌سازی پشتیبانی',
          });
          provisionedPanel = activated.provisionedPanel;
        } else if (targetStage === 'awaiting_payment') {
          const sub = store.subscriptions.find((s) => s.customerId === reqItem.customerId);
          if (sub && sub.status === 'inquiry') {
            sub.status = 'awaiting_payment';
            sub.paymentStatus = 'pending_verification';
            sub.updatedAt = nowIso;
          }
        }

        const nextStatusLabel = getSalesStatusMeta(targetStatus).label;
        store.activities.unshift({
          id: uid('act'),
          customerId: reqItem.customerId,
          kind: 'status',
          title: `تغییر وضعیت فروش: ${prevStatusLabel} ← ${nextStatusLabel}`,
          detail: targetStage === 'lost' ? `دلیل بسته شدن: ${lossReason}` : `توسط ${session.name}`,
          actorId: session.staffId,
          createdAt: nowIso,
          tone: getSalesStatusMeta(targetStatus).tone,
        });
        reqItem._lastProvisionedPanel = provisionedPanel;
      }

      if (body.planId !== undefined) {
        if (!body.planId || !SUBSCRIPTION_PLANS[body.planId]) {
          throw Object.assign(new Error('پلن انتخاب‌شده معتبر نیست.'), { status: 400 });
        }
        reqItem.planId = body.planId;
      }
      if (body.internalNotes !== undefined) {
        reqItem.internalNotes = String(body.internalNotes).trim().slice(0, 1200);
      }
      if (body.nextFollowUpAt !== undefined) {
        reqItem.nextFollowUpAt = String(body.nextFollowUpAt).trim();
      }

      reqItem.updatedAt = nowIso;
      const provisionedPanel = reqItem._lastProvisionedPanel || null;
      delete reqItem._lastProvisionedPanel;
      return { state: sanitizeStoreForClient(store, session), provisionedPanel };
    });

    return sendJson(response, 200, updatedState);
  }

  // 9b. One-click Activate Request & Provision Exact Purchased Plan Panel
  const reqActivateMatch = pathname.match(/^\/api\/control-center\/requests\/([\w-]+)\/activate$/);
  if (reqActivateMatch && method === 'POST') {
    if (!hasRolePermission(session.role, 'verify_payment')) {
      return sendJson(response, 403, { error: 'فعال‌سازی پنل فقط توسط مدیر فروش یا مدیر پلتفرم انجام می‌شود.' });
    }
    const requestId = reqActivateMatch[1];
    const result = await mutateStore(async (store) => {
      const reqItem = (store.requests || []).find((r) => r.id === requestId);
      if (!reqItem) {
        throw Object.assign(new Error('درخواست خرید یافت نشد.'), { status: 404 });
      }
      if (reqItem.salesStatus === 'lost') {
        throw Object.assign(new Error('درخواست‌های بسته شده (از دست رفته) قابل فعال‌سازی نیستند.'), { status: 400 });
      }
      const activated = await activateRequestAndProvisionPanel(store, reqItem, {
        actorName: session.name,
        actorId: session.staffId,
        sourceLabel: 'فعال‌سازی توسط پشتیبانی',
      });
      return {
        ok: true,
        state: sanitizeStoreForClient(store, session),
        provisionedPanel: activated.provisionedPanel,
      };
    });
    return sendJson(response, 200, result);
  }

  // 10. Log Call Result (and optional auto follow-up + status update)
  if (pathname === '/api/control-center/calls' && method === 'POST') {
    if (!hasRolePermission(session.role, 'log_calls')) {
      return sendJson(response, 403, { error: 'نقش شما مجوز ثبت نتیجه تماس ندارد.' });
    }
    const body = await readJsonBody(request);
    const check = validateCallLogInput({
      ...body,
      repId: body.repId || session.staffId,
    });
    if (!check.ok) {
      return sendJson(response, 400, { error: 'لطفاً جزئیات نتیجه تماس را به درستی وارد کنید.', errors: check.errors });
    }

    const updatedState = await mutateStore((store) => {
      const cust = store.customers.find((c) => c.id === check.normalized.customerId);
      if (!cust) throw Object.assign(new Error('مشتری یافت نشد.'), { status: 404 });

      const linkedReq =
        store.requests.find((r) => r.id === body.requestId) ||
        store.requests.find((r) => r.customerId === cust.id && r.salesStatus !== 'won' && r.salesStatus !== 'lost') ||
        store.requests.find((r) => r.customerId === cust.id);

      const callRecord = {
        id: uid('call'),
        customerId: cust.id,
        requestId: linkedReq?.id || '',
        calledAt: check.normalized.calledAt,
        outcome: check.normalized.outcome,
        summary: check.normalized.summary,
        requirements: check.normalized.requirements,
        nextAction: check.normalized.nextAction,
        nextFollowUpAt: check.normalized.nextFollowUpAt,
        repId: check.normalized.repId || session.staffId,
      };
      store.calls.unshift(callRecord);

      cust.contactAttempts = Number(cust.contactAttempts || 0) + 1;
      cust.lastContactAt = callRecord.calledAt;
      if (!cust.assignedTo && callRecord.repId) cust.assignedTo = callRecord.repId;

      if (linkedReq) {
        linkedReq.contactAttempts = Number(linkedReq.contactAttempts || 0) + 1;
        linkedReq.lastContactOutcome = callRecord.outcome;
        linkedReq.updatedAt = new Date().toISOString();
        if (!linkedReq.assignedTo && callRecord.repId) linkedReq.assignedTo = callRecord.repId;

        // Apply optional suggested status unless already won/lost (never auto-won!)
        if (body.applyStatus && SALES_STATUSES.some((s) => s.id === body.applyStatus) && body.applyStatus !== 'won') {
          linkedReq.salesStatus = body.applyStatus;
          linkedReq.pipelineStage = getSalesStatusMeta(body.applyStatus).pipelineStage;
        } else if (linkedReq.salesStatus === 'new_request' || linkedReq.salesStatus === 'assigned') {
          const suggested = getCallOutcomeMeta(callRecord.outcome).suggestsStatus;
          if (suggested && suggested !== 'won' && suggested !== 'lost') {
            linkedReq.salesStatus = suggested;
            linkedReq.pipelineStage = getSalesStatusMeta(suggested).pipelineStage;
          }
        }
        if (callRecord.nextFollowUpAt) {
          linkedReq.nextFollowUpAt = callRecord.nextFollowUpAt;
        }
      }

      if (callRecord.nextFollowUpAt) {
        store.followUps.unshift({
          id: uid('fu'),
          customerId: cust.id,
          requestId: linkedReq?.id || '',
          planId: linkedReq?.planId || 'gold',
          scheduledAt: callRecord.nextFollowUpAt,
          assignedTo: callRecord.repId || linkedReq?.assignedTo || session.staffId,
          previousOutcome: callRecord.outcome,
          salesStatus: linkedReq?.salesStatus || 'contact_attempted',
          note: callRecord.nextAction || callRecord.summary,
          status: 'pending',
          completedAt: '',
        });
      }

      return sanitizeStoreForClient(store, session);
    });

    return sendJson(response, 201, { state: updatedState });
  }

  // 11. Schedule Follow-up
  if (pathname === '/api/control-center/followups' && method === 'POST') {
    if (!hasRolePermission(session.role, 'manage_followups')) {
      return sendJson(response, 403, { error: 'نقش شما مجوز ثبت پیگیری ندارد.' });
    }
    const body = await readJsonBody(request);
    const customerId = String(body.customerId ?? '').trim();
    const scheduledAt = String(body.scheduledAt ?? '').trim();
    const note = String(body.note ?? '').trim().slice(0, 600);
    if (!customerId || !scheduledAt || Number.isNaN(Date.parse(scheduledAt))) {
      return sendJson(response, 400, { error: 'مشتری و تاریخ پیگیری معتبر الزامی است.' });
    }
    const updatedState = await mutateStore((store) => {
      const cust = store.customers.find((c) => c.id === customerId);
      if (!cust) throw Object.assign(new Error('مشتری یافت نشد.'), { status: 404 });
      const linkedReq = store.requests.find((r) => r.customerId === customerId);
      const fu = {
        id: uid('fu'),
        customerId,
        requestId: linkedReq?.id || '',
        planId: body.planId && SUBSCRIPTION_PLANS[body.planId] ? body.planId : linkedReq?.planId || 'gold',
        scheduledAt,
        assignedTo: String(body.assignedTo || linkedReq?.assignedTo || session.staffId),
        previousOutcome: linkedReq?.lastContactOutcome || '',
        salesStatus: linkedReq?.salesStatus || 'contact_attempted',
        note: note || 'پیگیری زمان‌بندی‌شده با مشتری',
        status: 'pending',
        completedAt: '',
      };
      store.followUps.unshift(fu);
      if (linkedReq) {
        linkedReq.nextFollowUpAt = scheduledAt;
        linkedReq.updatedAt = new Date().toISOString();
      }
      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 201, { state: updatedState });
  }

  // 12. Update Follow-up (complete, reschedule, add note, reassign)
  const fuMatch = pathname.match(/^\/api\/control-center\/followups\/([\w-]+)$/);
  if (fuMatch && method === 'PATCH') {
    if (!hasRolePermission(session.role, 'manage_followups')) {
      return sendJson(response, 403, { error: 'نقش شما مجوز ویرایش پیگیری ندارد.' });
    }
    const fuId = fuMatch[1];
    const body = await readJsonBody(request);
    const updatedState = await mutateStore((store) => {
      const fu = store.followUps.find((f) => f.id === fuId);
      if (!fu) throw Object.assign(new Error('پیگیری یافت نشد.'), { status: 404 });

      const nowIso = new Date().toISOString();
      if (body.status === 'completed') {
        fu.status = 'completed';
        fu.completedAt = nowIso;
      } else if (body.status === 'pending') {
        fu.status = 'pending';
        fu.completedAt = '';
      }
      if (body.scheduledAt && !Number.isNaN(Date.parse(body.scheduledAt))) {
        fu.scheduledAt = body.scheduledAt;
        fu.status = 'pending';
        fu.completedAt = '';
        const reqItem = store.requests.find((r) => r.id === fu.requestId || r.customerId === fu.customerId);
        if (reqItem) reqItem.nextFollowUpAt = body.scheduledAt;
      }
      if (body.note !== undefined) {
        fu.note = String(body.note).trim().slice(0, 600);
      }
      if (body.assignedTo !== undefined && body.assignedTo !== fu.assignedTo) {
        if (!hasRolePermission(session.role, 'assign_owner')) {
          throw Object.assign(new Error('تغییر مسئول پیگیری فقط برای مدیر مجاز است.'), { status: 403 });
        }
        fu.assignedTo = String(body.assignedTo).trim();
      }
      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 200, { state: updatedState });
  }

  // 13. Add Internal Note to Customer CRM Timeline
  const noteMatch = pathname.match(/^\/api\/control-center\/customers\/([\w-]+)\/notes$/);
  if (noteMatch && method === 'POST') {
    const customerId = noteMatch[1];
    const body = await readJsonBody(request);
    const note = String(body.note ?? '').trim().slice(0, 1200);
    if (note.length < 2) {
      return sendJson(response, 400, { error: 'متن یادداشت داخلی را وارد کنید.' });
    }
    const updatedState = await mutateStore((store) => {
      const cust = store.customers.find((c) => c.id === customerId);
      if (!cust) throw Object.assign(new Error('مشتری یافت نشد.'), { status: 404 });
      store.activities.unshift({
        id: uid('act'),
        customerId,
        kind: 'note',
        title: String(body.title || 'یادداشت داخلی تیم').trim().slice(0, 120),
        detail: note,
        actorId: session.staffId,
        createdAt: new Date().toISOString(),
        tone: 'neutral',
      });
      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 201, { state: updatedState });
  }

  // 14. Update Subscription
  const subMatch = pathname.match(/^\/api\/control-center\/subscriptions\/([\w-]+)$/);
  if (subMatch && method === 'PATCH') {
    if (!hasRolePermission(session.role, 'manage_subscriptions')) {
      return sendJson(response, 403, { error: 'ویرایش اشتراک‌ها فقط برای مدیر فروش یا مدیر پلتفرم مجاز است.' });
    }
    const subId = subMatch[1];
    const body = await readJsonBody(request);
    const updatedState = await mutateStore(async (store) => {
      const sub = store.subscriptions.find((s) => s.id === subId);
      if (!sub) throw Object.assign(new Error('اشتراک یافت نشد.'), { status: 404 });

      if (body.paymentStatus !== undefined && !PAYMENT_STATUSES.some((p) => p.id === body.paymentStatus)) {
        throw Object.assign(new Error('وضعیت پرداخت ارسالی معتبر نیست.'), { status: 400 });
      }
      if (body.status !== undefined && !SUBSCRIPTION_STATUSES.some((s) => s.id === body.status)) {
        throw Object.assign(new Error('وضعیت اشتراک ارسالی معتبر نیست.'), { status: 400 });
      }
      if (body.planId !== undefined && !SUBSCRIPTION_PLANS[body.planId]) {
        throw Object.assign(new Error('پلن انتخاب‌شده معتبر نیست.'), { status: 400 });
      }

      const nextPaymentStatus =
        body.paymentStatus !== undefined ? body.paymentStatus : sub.paymentStatus;
      const nextStatus = body.status !== undefined ? body.status : sub.status;

      if (nextStatus === 'active' && nextPaymentStatus !== 'verified') {
        throw Object.assign(new Error('برای فعال‌سازی اشتراک، ابتدا باید وضعیت پرداخت «تاییدشده» باشد.'), { status: 400 });
      }

      if (body.planId !== undefined) sub.planId = body.planId;
      sub.paymentStatus = nextPaymentStatus;
      sub.status = nextStatus;
      if (body.startDateLabel !== undefined) sub.startDateLabel = String(body.startDateLabel).trim().slice(0, 120);
      if (body.expirationDateLabel !== undefined) sub.expirationDateLabel = String(body.expirationDateLabel).trim().slice(0, 120);
      if (body.renewalStatus !== undefined) sub.renewalStatus = String(body.renewalStatus).trim().slice(0, 120);
      if (body.notes !== undefined) sub.notes = String(body.notes).trim().slice(0, 800);
      sub.updatedAt = new Date().toISOString();

      const provisionedPanel = await provisionOrSyncTenantForSubscription(store, sub, session.name, session.staffId);

      store.activities.unshift({
        id: uid('act'),
        customerId: sub.customerId,
        kind: 'subscription',
        title: `به‌روزرسانی اشتراک ${getPlanMeta(sub.planId).label}`,
        detail: `وضعیت اشتراک: ${SUBSCRIPTION_STATUSES.find((s) => s.id === sub.status)?.label} · پرداخت: ${PAYMENT_STATUSES.find((p) => p.id === sub.paymentStatus)?.label}`,
        actorId: session.staffId,
        createdAt: sub.updatedAt,
        tone: sub.status === 'active' ? 'success' : 'warning',
      });
      return { state: sanitizeStoreForClient(store, session), provisionedPanel };
    });
    return sendJson(response, 200, updatedState);
  }

  // 14b. Reset Dedicated Tenant Panel Password (Manager/Admin Only — Returns One-Time New Password)
  const tenantResetMatch = pathname.match(/^\/api\/control-center\/tenants\/([\w-]+)\/reset-password$/);
  if (tenantResetMatch && method === 'POST') {
    if (!hasRolePermission(session.role, 'manage_subscriptions')) {
      return sendJson(response, 403, { error: 'بازنشانی رمز پنل اختصاصی فقط برای مدیر فروش یا مدیر پلتفرم مجاز است.' });
    }
    const tenantId = tenantResetMatch[1];
    const result = await mutateStore(async (store) => {
      store.tenants ||= [];
      const tenant = store.tenants.find((t) => t.id === tenantId);
      if (!tenant) {
        throw Object.assign(new Error('پنل اختصاصی مورد نظر یافت نشد.'), { status: 404 });
      }
      const nextPassword = buildInitialPasswordFromBytes(randomBytes(16));
      const { salt, hash } = hashPasscode(nextPassword);
      tenant.passwordSalt = salt;
      tenant.passwordHash = hash;
      tenant.updatedAt = new Date().toISOString();
      revokeTenantSessions(tenant.id);

      store.activities.unshift({
        id: uid('act'),
        customerId: tenant.customerId,
        kind: 'subscription',
        title: 'تولید رمز عبور جدید برای پنل اختصاصی',
        detail: `توسط ${session.name} برای پنل /p/${tenant.slug} (نشست‌های قبلی لغو شدند).`,
        actorId: session.staffId,
        createdAt: tenant.updatedAt,
        tone: 'warning',
      });

      return {
        state: sanitizeStoreForClient(store, session),
        provisionedPanel: {
          tenant: sanitizeTenantForClient(tenant),
          created: false,
          passwordReset: true,
          initialPassword: nextPassword,
        },
      };
    });
    return sendJson(response, 200, result);
  }

  // 15. Create Support Ticket
  if (pathname === '/api/control-center/tickets' && method === 'POST') {
    if (!hasRolePermission(session.role, 'manage_tickets')) {
      return sendJson(response, 403, { error: 'نقش شما مجوز ثبت تیکت پشتیبانی ندارد.' });
    }
    const body = await readJsonBody(request);
    const subject = String(body.subject ?? '').trim().slice(0, 180);
    const description = String(body.description ?? '').trim().slice(0, 1500);
    const customerId = String(body.customerId ?? '').trim();
    const priority = SUPPORT_PRIORITIES.some((p) => p.id === body.priority) ? body.priority : 'medium';
    const category = String(body.category || 'پشتیبانی فنی').trim().slice(0, 80);

    if (subject.length < 4 || description.length < 4) {
      return sendJson(response, 400, { error: 'عنوان و شرح تیکت پشتیبانی را کامل وارد کنید.' });
    }

    const updatedState = await mutateStore((store) => {
      const cust = store.customers.find((c) => c.id === customerId);
      const nowIso = new Date().toISOString();
      const ticket = {
        id: `TKT-${309 + store.tickets.length}`,
        customerId: cust?.id || '',
        centerName: cust?.centerName || String(body.centerName || 'مجموعه ثبت‌نشده').trim().slice(0, 120),
        subject,
        category,
        status: 'new',
        priority,
        assignedTo: String(body.assignedTo || (session.role === 'support_rep' ? session.staffId : 'staff-5')),
        createdAt: nowIso,
        updatedAt: nowIso,
        messages: [
          {
            id: uid('tm'),
            authorName: cust ? `${cust.name} (مشتری)` : session.name,
            kind: 'customer',
            body: description,
            createdAt: nowIso,
          },
        ],
        isDemo: false,
      };
      store.tickets.unshift(ticket);
      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 201, { state: updatedState });
  }

  // 16. Update Support Ticket (status, priority, assignment)
  const ticketMatch = pathname.match(/^\/api\/control-center\/tickets\/([\w-]+)$/);
  if (ticketMatch && method === 'PATCH') {
    if (!hasRolePermission(session.role, 'manage_tickets')) {
      return sendJson(response, 403, { error: 'نقش شما مجوز مدیریت تیکت ندارد.' });
    }
    const ticketId = ticketMatch[1];
    const body = await readJsonBody(request);
    const updatedState = await mutateStore((store) => {
      const ticket = store.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw Object.assign(new Error('تیکت پشتیبانی یافت نشد.'), { status: 404 });

      if (body.status && SUPPORT_STATUSES.some((s) => s.id === body.status)) {
        if (body.status === 'escalated' && !hasRolePermission(session.role, 'escalate_tickets')) {
          throw Object.assign(new Error('مجوز ارجاع تیکت به تیم فنی ندارید.'), { status: 403 });
        }
        ticket.status = body.status;
      }
      if (body.priority && SUPPORT_PRIORITIES.some((p) => p.id === body.priority)) {
        ticket.priority = body.priority;
      }
      if (body.assignedTo !== undefined) {
        ticket.assignedTo = String(body.assignedTo).trim();
      }
      ticket.updatedAt = new Date().toISOString();
      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 200, { state: updatedState });
  }

  // 17. Add Reply or Internal Note to Support Ticket
  const ticketMsgMatch = pathname.match(/^\/api\/control-center\/tickets\/([\w-]+)\/messages$/);
  if (ticketMsgMatch && method === 'POST') {
    if (!hasRolePermission(session.role, 'manage_tickets')) {
      return sendJson(response, 403, { error: 'نقش شما مجوز پاسخ به تیکت ندارد.' });
    }
    const ticketId = ticketMsgMatch[1];
    const body = await readJsonBody(request);
    const text = String(body.body ?? '').trim().slice(0, 1500);
    const kind = body.kind === 'internal_note' ? 'internal_note' : 'reply';
    if (text.length < 2) {
      return sendJson(response, 400, { error: 'متن پیام یا یادداشت را وارد کنید.' });
    }
    const updatedState = await mutateStore((store) => {
      const ticket = store.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw Object.assign(new Error('تیکت یافت نشد.'), { status: 404 });
      const nowIso = new Date().toISOString();
      ticket.messages.push({
        id: uid('tm'),
        authorName: session.name,
        kind,
        body: text,
        createdAt: nowIso,
      });
      if (kind === 'reply' && (ticket.status === 'new' || ticket.status === 'in_progress')) {
        ticket.status = 'awaiting_customer';
      }
      ticket.updatedAt = nowIso;
      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 201, { state: updatedState });
  }

  // 18. Team Member Management (Admin Only — Create Member with Username & Optional Dedicated Password)
  if (pathname === '/api/control-center/team' && method === 'POST') {
    if (!hasRolePermission(session.role, 'manage_settings')) {
      return sendJson(response, 403, { error: 'افزودن عضو جدید به تیم فقط برای مدیر پلتفرم مجاز است.' });
    }
    const body = await readJsonBody(request);
    const updatedState = await mutateStore((store) => {
      const check = validateTeamMemberInput(body, store.team, null);
      if (!check.ok) {
        const firstError = Object.values(check.errors)[0] || 'اطلاعات عضو تیم معتبر نیست.';
        throw Object.assign(new Error(firstError), { status: 400, errors: check.errors });
      }
      const member = {
        id: uid('staff'),
        name: check.normalized.name,
        username: check.normalized.username,
        role: check.normalized.role,
        title: check.normalized.title,
        email: check.normalized.email || 'team@metrogame.ir',
        active: check.normalized.active,
      };
      if (check.normalized.password) {
        const { salt, hash } = hashPasscode(check.normalized.password);
        member.passwordSalt = salt;
        member.passwordHash = hash;
      }
      store.team.push(member);
      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 201, { state: updatedState });
  }

  // 19. Team Member Update (Admin Only — Define/Edit Username, Password, Role, Active Status)
  const teamMatch = pathname.match(/^\/api\/control-center\/team\/([\w-]+)$/);
  if (teamMatch && method === 'PATCH') {
    if (!hasRolePermission(session.role, 'manage_settings')) {
      return sendJson(response, 403, { error: 'ویرایش دسترسی و نام کاربری اعضا فقط برای مدیر پلتفرم مجاز است.' });
    }
    const memberId = teamMatch[1];
    const body = await readJsonBody(request);
    const updatedState = await mutateStore((store) => {
      const member = store.team.find((m) => m.id === memberId);
      if (!member) {
        throw Object.assign(new Error('عضو تیم مورد نظر یافت نشد.'), { status: 404 });
      }
      const mergedInput = {
        name: body.name !== undefined ? body.name : member.name,
        username: body.username !== undefined ? body.username : member.username,
        role: body.role !== undefined ? body.role : member.role,
        title: body.title !== undefined ? body.title : member.title,
        email: body.email !== undefined ? body.email : member.email,
        active: body.active !== undefined ? body.active : member.active !== false,
        password: body.password ?? '',
        clearCustomPassword: Boolean(body.clearCustomPassword),
      };
      const check = validateTeamMemberInput(mergedInput, store.team, member.id);
      if (!check.ok) {
        const firstError = Object.values(check.errors)[0] || 'اطلاعات ویرایش عضو تیم معتبر نیست.';
        throw Object.assign(new Error(firstError), { status: 400, errors: check.errors });
      }

      // Guard against self-lockout or removing the last active admin username
      if (member.id === session.staffId) {
        if (!check.normalized.active) {
          throw Object.assign(new Error('نمی‌توانید حساب کاربری فعال خودتان را غیرفعال کنید.'), { status: 400 });
        }
        if (check.normalized.role !== 'admin') {
          throw Object.assign(new Error('نمی‌توانید نقش مدیریت خودتان را لغو کنید.'), { status: 400 });
        }
      }
      const remainingActiveAdminsWithUsername = store.team.filter((m) => {
        if (m.id === member.id) {
          return check.normalized.role === 'admin' && check.normalized.active && Boolean(check.normalized.username);
        }
        return m.role === 'admin' && m.active !== false && Boolean(normalizeUsername(m.username));
      });
      if (remainingActiveAdminsWithUsername.length === 0) {
        throw Object.assign(new Error('باید حداقل یک مدیر فعال با نام کاربری معتبر در سامانه باقی بماند.'), { status: 400 });
      }

      const credentialsChanged =
        member.username !== check.normalized.username ||
        (member.active !== false) !== check.normalized.active ||
        member.role !== check.normalized.role ||
        Boolean(check.normalized.password) ||
        check.normalized.clearCustomPassword;

      member.name = check.normalized.name;
      member.username = check.normalized.username;
      member.role = check.normalized.role;
      member.title = check.normalized.title;
      member.email = check.normalized.email;
      member.active = check.normalized.active;

      if (check.normalized.password) {
        const { salt, hash } = hashPasscode(check.normalized.password);
        member.passwordSalt = salt;
        member.passwordHash = hash;
      } else if (check.normalized.clearCustomPassword) {
        delete member.passwordSalt;
        delete member.passwordHash;
      }

      if (member.id === session.staffId) {
        session.name = member.name;
        session.username = member.username;
        session.role = member.role;
      }
      if (credentialsChanged) {
        revokeSessionsForStaff(member.id, member.id === session.staffId ? session.token : null);
      }

      return sanitizeStoreForClient(store, session);
    });
    return sendJson(response, 200, { state: updatedState });
  }

  return sendJson(response, 404, { error: 'مسیر API در مرکز کنترل یافت نشد.' });
}

/* ============================================================================
   DEDICATED TENANT AUTH, COOKIE SESSION & ISOLATION CONTEXT API
   ============================================================================ */

function parseCookies(request) {
  const header = String(request.headers?.cookie || '');
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(request) {
  const proto = String(request.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  return Boolean(request.socket?.encrypted);
}

function buildNamedSessionCookie(cookieName, token, request, clear = false) {
  const secure = isHttpsRequest(request);
  const parts = [
    `${cookieName}=${clear ? '' : encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    clear ? 'Max-Age=0' : `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function buildTenantSessionCookie(token, request, clear = false) {
  return buildNamedSessionCookie(TENANT_SESSION_COOKIE, token, request, clear);
}

export function verifySameOriginRequest(request) {
  const host = String(request.headers?.['x-forwarded-host'] || request.headers?.host || '').split(',')[0].trim().toLowerCase();
  const origin = String(request.headers?.origin || '').trim();
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

export async function getActiveTenantContext(request) {
  const cookies = parseCookies(request);
  const cookieToken = String(cookies[TENANT_SESSION_COOKIE] || '').trim();
  const authHeader = String(request.headers?.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = cookieToken || bearerToken;
  if (!token) return null;

  const sess = tenantSessions.get(token);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    tenantSessions.delete(token);
    return null;
  }

  const store = await readStore();
  const tenant = (store.tenants || []).find((t) => t.id === sess.tenantId);
  if (!tenant) {
    tenantSessions.delete(token);
    return null;
  }

  const sub = findSubscriptionForTenant(store, tenant);
  const effectiveStatus = sub?.status || tenant.status || 'active';
  const effectivePlanId = normalizeTenantPlanId(sub?.planId || tenant.planId);
  const cust = (store.customers || []).find((c) => c.id === tenant.customerId);
  const logoDataUrl =
    (cust && isSafeLogoDataUrl(cust.logoDataUrl) ? cust.logoDataUrl : '') ||
    (isSafeLogoDataUrl(tenant.logoDataUrl) ? tenant.logoDataUrl : '');

  if (!isTenantSubscriptionActive(effectiveStatus)) {
    tenantSessions.delete(token);
    return {
      suspended: true,
      status: effectiveStatus,
      slug: tenant.slug,
      centerName: cust?.centerName || tenant.centerName,
    };
  }

  const dataDir = resolveTenantDirectory(tenant.slug);
  const entitlements = getPlanEntitlements(effectivePlanId);
  return {
    suspended: false,
    token,
    tenantId: tenant.id,
    customerId: tenant.customerId,
    slug: tenant.slug,
    username: tenant.username,
    centerName: cust?.centerName || tenant.centerName,
    city: cust?.city || tenant.city || '',
    logoDataUrl,
    planId: effectivePlanId,
    planLabel: entitlements.label,
    entitlements: entitlements.features,
    status: effectiveStatus,
    panelUrl: `/p/${tenant.slug}`,
    dataDir,
  };
}

export async function getPublicTenantBySlug(slug) {
  const clean = String(slug || '').trim().toLowerCase();
  if (!isValidTenantSlug(clean)) return null;
  const store = await readStore();
  const tenant = (store.tenants || []).find((t) => t.slug === clean);
  if (!tenant) return null;
  const sub = findSubscriptionForTenant(store, tenant);
  const cust = (store.customers || []).find((c) => c.id === tenant.customerId);
  const planId = normalizeTenantPlanId(sub?.planId || tenant.planId);
  const status = sub?.status || tenant.status || 'active';
  return {
    slug: tenant.slug,
    centerName: cust?.centerName || tenant.centerName,
    city: cust?.city || tenant.city || '',
    logoDataUrl:
      (cust && isSafeLogoDataUrl(cust.logoDataUrl) ? cust.logoDataUrl : '') ||
      (isSafeLogoDataUrl(tenant.logoDataUrl) ? tenant.logoDataUrl : ''),
    planId,
    planLabel: getPlanEntitlements(planId).label,
    status,
    isActive: isTenantSubscriptionActive(status),
  };
}

export async function handleTenantApi(request, response, pathname) {
  const method = request.method || 'GET';

  if (pathname === '/api/tenant/public-info' && method === 'GET') {
    const parsedUrl = new URL(request.url, 'http://localhost');
    const slug = parsedUrl.searchParams.get('slug') || '';
    const info = await getPublicTenantBySlug(slug);
    if (!info) {
      return sendJson(response, 404, { error: 'پنل اختصاصی با این نشانی یافت نشد.' });
    }
    return sendJson(response, 200, { tenant: info });
  }

  if (pathname === '/api/tenant/me' && method === 'GET') {
    const ctx = await getActiveTenantContext(request);
    if (!ctx) {
      return sendJson(response, 200, { authenticated: false, tenant: null });
    }
    if (ctx.suspended) {
      response.setHeader('Set-Cookie', buildTenantSessionCookie('', request, true));
      return sendJson(response, 200, {
        authenticated: false,
        suspended: true,
        error: 'اشتراک این پنل اختصاصی در حال حاضر غیرفعال یا معلق شده است. لطفاً با پشتیبانی تماس بگیرید.',
        tenant: null,
      });
    }
    return sendJson(response, 200, {
      authenticated: true,
      tenant: {
        id: ctx.tenantId,
        slug: ctx.slug,
        username: ctx.username,
        centerName: ctx.centerName,
        city: ctx.city,
        logoDataUrl: ctx.logoDataUrl,
        planId: ctx.planId,
        planLabel: ctx.planLabel,
        entitlements: ctx.entitlements,
        status: ctx.status,
        panelUrl: ctx.panelUrl,
      },
    });
  }

  if (pathname === '/api/tenant/login' && method === 'POST') {
    if (!verifySameOriginRequest(request)) {
      return sendJson(response, 403, { error: 'درخواست ورود از مبدا غیرمجاز مسدود شد.' });
    }
    const body = await readJsonBody(request);
    const username = normalizeUsername(body.username);
    const password = String(body.password ?? '').trim();
    const expectedSlug = String(body.slug ?? '').trim().toLowerCase();

    if (!username || !password) {
      return sendJson(response, 400, { error: 'نام کاربری و رمز عبور الزامی است.' });
    }
    if (!checkTenantAuthRateLimit(request, username)) {
      return sendJson(response, 429, { error: 'تعداد تلاش‌های ورود بیش از حد مجاز است. چند دقیقه دیگر تلاش کنید.' });
    }

    const store = await readStore();
    const tenant = (store.tenants || []).find((t) => normalizeUsername(t.username) === username);

    // Constant-time verification even when user does not exist
    const candidateHash = scryptSync(
      password,
      tenant?.passwordSalt || DUMMY_SCRYPT_SALT,
      64
    ).toString('hex');
    const targetHash = tenant?.passwordHash || DUMMY_SCRYPT_HASH;
    const matched =
      Boolean(tenant) &&
      candidateHash.length === targetHash.length &&
      timingSafeEqual(Buffer.from(candidateHash, 'hex'), Buffer.from(targetHash, 'hex'));

    if (!matched) {
      return sendJson(response, 401, { error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }

    if (expectedSlug && tenant.slug !== expectedSlug) {
      return sendJson(response, 403, { error: 'این نام کاربری مربوط به پنل اختصاصی انتخاب‌شده نیست.' });
    }

    const sub = findSubscriptionForTenant(store, tenant);
    const effectiveStatus = sub?.status || tenant.status || 'active';
    if (!isTenantSubscriptionActive(effectiveStatus)) {
      return sendJson(response, 403, {
        error: 'اشتراک این گیم‌نت در حال حاضر غیرفعال یا معلق است. برای فعال‌سازی مجدد با تیم پشتیبانی تماس بگیرید.',
      });
    }

    await initializeTenantWorkspaceFiles(tenant.slug);
    await mutateStore((s) => {
      const target = (s.tenants || []).find((t) => t.id === tenant.id);
      if (target) target.lastLoginAt = new Date().toISOString();
    });

    const token = randomBytes(32).toString('hex');
    tenantSessions.set(token, {
      token,
      tenantId: tenant.id,
      slug: tenant.slug,
      expiresAt: Date.now() + SESSION_TTL_MS,
    });

    const cust = (store.customers || []).find((c) => c.id === tenant.customerId);
    const planId = normalizeTenantPlanId(sub?.planId || tenant.planId);
    const entitlements = getPlanEntitlements(planId);

    response.setHeader('Set-Cookie', buildTenantSessionCookie(token, request, false));
    return sendJson(response, 200, {
      ok: true,
      tenant: {
        id: tenant.id,
        slug: tenant.slug,
        username: tenant.username,
        centerName: cust?.centerName || tenant.centerName,
        city: cust?.city || tenant.city || '',
        logoDataUrl:
          (cust && isSafeLogoDataUrl(cust.logoDataUrl) ? cust.logoDataUrl : '') ||
          (isSafeLogoDataUrl(tenant.logoDataUrl) ? tenant.logoDataUrl : ''),
        planId,
        planLabel: entitlements.label,
        entitlements: entitlements.features,
        status: effectiveStatus,
        panelUrl: `/p/${tenant.slug}`,
      },
    });
  }

  if (pathname === '/api/tenant/logout' && method === 'POST') {
    if (!verifySameOriginRequest(request)) {
      return sendJson(response, 403, { error: 'درخواست خروج از مبدا غیرمجاز مسدود شد.' });
    }
    const cookies = parseCookies(request);
    const cookieToken = String(cookies[TENANT_SESSION_COOKIE] || '').trim();
    if (cookieToken) tenantSessions.delete(cookieToken);
    response.setHeader('Set-Cookie', buildTenantSessionCookie('', request, true));
    return sendJson(response, 200, { ok: true });
  }

  // ---- TENANT TWO-WAY SUPPORT TICKETS API ----
  if (pathname === '/api/tenant/tickets' && method === 'GET') {
    const ctx = await getActiveTenantContext(request);
    if (!ctx || ctx.suspended) {
      return sendJson(response, 401, { error: 'برای مشاهده تیکت‌های پشتیبانی باید وارد پنل اختصاصی شوید.' });
    }
    const store = await readStore();
    const myTickets = (store.tickets || [])
      .filter((t) => t.customerId === ctx.customerId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((t) => sanitizeTicketForCustomer(t));

    const unreadRepliesCount = myTickets.filter((t) => t.hasUnreadSupportReply).length;
    const openCount = myTickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length;

    return sendJson(response, 200, {
      tickets: myTickets,
      unreadRepliesCount,
      openCount,
    });
  }

  if (pathname === '/api/tenant/tickets' && method === 'POST') {
    if (!verifySameOriginRequest(request)) {
      return sendJson(response, 403, { error: 'درخواست ثبت تیکت از مبدا غیرمجاز مسدود شد.' });
    }
    const ctx = await getActiveTenantContext(request);
    if (!ctx || ctx.suspended) {
      return sendJson(response, 401, { error: 'برای ثبت تیکت پشتیبانی باید وارد پنل اختصاصی شوید.' });
    }
    if (!checkTenantTicketRateLimit(ctx.tenantId)) {
      return sendJson(response, 429, { error: 'تعداد ارسال تیکت در دقیقه بیش از حد مجاز است. دقایقی دیگر تلاش کنید.' });
    }
    const body = await readJsonBody(request);
    const check = validateTenantTicketInput(body);
    if (!check.ok) {
      const firstError = Object.values(check.errors)[0] || 'اطلاعات تیکت پشتیبانی کامل نیست.';
      return sendJson(response, 400, { error: firstError, errors: check.errors });
    }

    const createdTicket = await mutateStore((store) => {
      store.tickets ||= [];
      store.activities ||= [];
      const nowIso = new Date().toISOString();
      const defaultSupportRep =
        (store.team || []).find((m) => m.active !== false && m.role === 'support_rep')?.id || '';
      const existingNums = store.tickets
        .map((t) => Number.parseInt(String(t.id || '').replace(/^TKT-/i, ''), 10))
        .filter((n) => Number.isFinite(n));
      const nextNum = Math.max(309, ...(existingNums.length ? existingNums : [308])) + 1;
      const ticket = {
        id: `TKT-${nextNum}`,
        customerId: ctx.customerId,
        centerName: ctx.centerName,
        subject: check.normalized.subject,
        category: check.normalized.category,
        status: 'new',
        priority: check.normalized.priority,
        assignedTo: defaultSupportRep,
        source: 'tenant_panel',
        createdAt: nowIso,
        updatedAt: nowIso,
        messages: [
          {
            id: uid('tm'),
            authorName: `${ctx.centerName} (مدیر گیم‌نت)`,
            kind: 'customer',
            body: check.normalized.description,
            createdAt: nowIso,
          },
        ],
        isDemo: false,
      };
      store.tickets.unshift(ticket);
      store.activities.unshift({
        id: uid('act'),
        customerId: ctx.customerId,
        kind: 'ticket',
        title: `تیکت جدید از پنل اختصاصی: ${ticket.subject}`,
        detail: `کد تیکت: ${ticket.id} · دسته‌بندی: ${ticket.category}`,
        actorId: '',
        actorName: ctx.centerName,
        createdAt: nowIso,
        tone: ticket.priority === 'urgent' || ticket.priority === 'high' ? 'warning' : 'accent',
      });
      return sanitizeTicketForCustomer(ticket);
    });

    return sendJson(response, 201, { ok: true, ticket: createdTicket });
  }

  const tenantTicketMsgMatch = pathname.match(/^\/api\/tenant\/tickets\/([\w-]+)\/messages$/);
  if (tenantTicketMsgMatch && method === 'POST') {
    if (!verifySameOriginRequest(request)) {
      return sendJson(response, 403, { error: 'درخواست ارسال پیام از مبدا غیرمجاز مسدود شد.' });
    }
    const ctx = await getActiveTenantContext(request);
    if (!ctx || ctx.suspended) {
      return sendJson(response, 401, { error: 'برای ارسال پیام باید وارد پنل اختصاصی شوید.' });
    }
    if (!checkTenantTicketRateLimit(ctx.tenantId)) {
      return sendJson(response, 429, { error: 'تعداد ارسال پیام در دقیقه بیش از حد مجاز است. کمی صبر کنید.' });
    }
    const ticketId = tenantTicketMsgMatch[1];
    const body = await readJsonBody(request);
    const check = validateTenantReplyInput(body);
    if (!check.ok) {
      const firstError = Object.values(check.errors)[0] || 'متن پیام را وارد کنید.';
      return sendJson(response, 400, { error: firstError, errors: check.errors });
    }

    const updatedTicket = await mutateStore((store) => {
      const ticket = (store.tickets || []).find(
        (t) => t.id === ticketId && t.customerId === ctx.customerId
      );
      if (!ticket) {
        throw Object.assign(new Error('تیکت پشتیبانی یافت نشد.'), { status: 404 });
      }
      if (ticket.status === 'closed') {
        throw Object.assign(new Error('این تیکت بسته شده است. لطفاً تیکت جدیدی ثبت کنید.'), { status: 409 });
      }
      const nowIso = new Date().toISOString();
      ticket.messages ||= [];
      ticket.messages.push({
        id: uid('tm'),
        authorName: `${ctx.centerName} (مدیر گیم‌نت)`,
        kind: 'customer',
        body: check.normalized.body,
        createdAt: nowIso,
      });
      if (ticket.status === 'awaiting_customer' || ticket.status === 'resolved') {
        ticket.status = 'in_progress';
      }
      ticket.updatedAt = nowIso;
      return sanitizeTicketForCustomer(ticket);
    });

    return sendJson(response, 201, { ok: true, ticket: updatedTicket });
  }

  return sendJson(response, 404, { error: 'مسیر API پنل اختصاصی یافت نشد.' });
}

/* ============================================================================
   CUSTOMER AUTHENTICATION (OTP), PROFILE, CART & CHECKOUT API (/api/customer/*)
   Completely separated from internal sales & support staff authentication.
   ============================================================================ */

function checkOtpRateLimit(key, maxHits = 12) {
  return checkSlidingRateLimit(otpRateHits, key, AUTH_RATE_LIMIT_WINDOW_MS, maxHits);
}

function sanitizeCustomerAccount(account, store) {
  if (!account) return null;
  const fullName = `${account.firstName || ''} ${account.lastName || ''}`.trim();
  const subs = (store.subscriptions || [])
    .filter((s) => account.customerId && s.customerId === account.customerId)
    .map((s) => {
      const planId = fromControlCenterPlanId(s.planId);
      const catalogPlan = PLAN_CATALOG.find((p) => p.id === planId) || PLAN_CATALOG[0];
      return {
        id: s.id,
        planId,
        planLabel: catalogPlan.title,
        status: s.status,
        paymentStatus: s.paymentStatus,
        startDateLabel: s.startDateLabel || 'در انتظار فعال‌سازی',
        expirationDateLabel: s.expirationDateLabel || 'تعیین نشده',
        renewalStatus: s.renewalStatus || '',
        notes: s.notes || '',
        createdAt: s.createdAt,
      };
    });

  const orders = (store.orders || [])
    .filter((o) => o.customerAccountId === account.id)
    .map((o) => ({
      id: o.id,
      items: o.items,
      subtotal: o.subtotal,
      total: o.total,
      totalFormatted: formatToman(o.total),
      currency: o.currency || 'تومان',
      status: o.status,
      paymentMethod: o.paymentMethod,
      createdAt: o.createdAt,
    }));

  const tenant = (store.tenants || []).find(
    (t) => account.customerId && t.customerId === account.customerId
  );
  const tenantSub = tenant ? findSubscriptionForTenant(store, tenant) : null;
  const tenantStatus = tenant ? tenantSub?.status || tenant.status || 'active' : '';
  const hasActiveTenant = Boolean(tenant && isTenantSubscriptionActive(tenantStatus));
  const tenantPlanId = tenant ? normalizeTenantPlanId(tenantSub?.planId || tenant.planId) : '';
  const tenantPlanLabel = tenantPlanId ? getPlanEntitlements(tenantPlanId).label : '';

  return {
    id: account.id,
    customerId: account.customerId || '',
    role: 'customer',
    firstName: account.firstName || '',
    lastName: account.lastName || '',
    fullName,
    centerName: account.centerName || '',
    phone: account.phone || '',
    email: account.email || '',
    city: account.city || '',
    logoDataUrl: isSafeLogoDataUrl(account.logoDataUrl) ? account.logoDataUrl : '',
    preferredContact: account.preferredContact || 'phone',
    verifiedMethods: Array.isArray(account.verifiedMethods) ? account.verifiedMethods : [],
    profileComplete: isProfileComplete(account),
    cart: calculateCartSummary(account.cartItems || []),
    subscriptions: subs,
    orders,
    dashboardUrl: hasActiveTenant ? '/api/customer/enter-panel' : '/profile.html',
    panelUrl: tenant ? `/p/${tenant.slug}` : '',
    panelEnterUrl: hasActiveTenant ? '/api/customer/enter-panel' : '',
    hasDedicatedTenant: Boolean(tenant),
    hasActiveTenant,
    tenantSlug: tenant?.slug || '',
    tenantPlanId,
    tenantPlanLabel,
    tenantStatus,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

function syncCustomerRecordFromAccount(store, account, nowIso) {
  store.customers ||= [];
  let customer =
    (account.customerId && store.customers.find((c) => c.id === account.customerId)) ||
    (account.phone && store.customers.find((c) => c.phone === account.phone)) ||
    (account.email && store.customers.find((c) => String(c.email || '').toLowerCase() === account.email.toLowerCase()));

  const fullName = `${account.firstName || ''} ${account.lastName || ''}`.trim() || 'مشتری جدید';
  if (!customer) {
    customer = {
      id: uid('cust'),
      name: fullName,
      centerName: account.centerName || 'در انتظار تکمیل اطلاعات',
      city: account.city || '',
      phone: account.phone || '',
      email: account.email || '',
      stationCount: 'در انتظار تکمیل اطلاعات سالن',
      contactChannel: account.preferredContact || 'phone',
      requestedFeatures: [],
      logoDataUrl: isSafeLogoDataUrl(account.logoDataUrl) ? account.logoDataUrl : '',
      assignedTo: '',
      createdAt: nowIso,
      lastContactAt: '',
      contactAttempts: 0,
      tags: ['حساب مشتری سایت', ...(account.logoDataUrl ? ['دارای لوگو'] : [])],
      isDemo: false,
    };
    store.customers.unshift(customer);
  } else {
    customer.name = fullName;
    if (account.centerName) customer.centerName = account.centerName;
    if (account.city) customer.city = account.city;
    if (account.phone) customer.phone = account.phone;
    if (account.email) customer.email = account.email;
    if (account.preferredContact) customer.contactChannel = account.preferredContact;
    if (account.logoDataUrl !== undefined) {
      customer.logoDataUrl = isSafeLogoDataUrl(account.logoDataUrl) ? account.logoDataUrl : '';
    }
  }
  account.customerId = customer.id;
  return customer;
}

export async function handleCustomerApi(request, response, pathname) {
  const method = request.method;

  // 1. Current customer session & profile
  if (pathname === '/api/customer/me' && method === 'GET') {
    const sess = getCustomerSessionFromRequest(request);
    if (!sess) {
      return sendJson(response, 200, { authenticated: false });
    }
    const store = await readStore();
    const account = (store.customerAccounts || []).find((a) => a.id === sess.accountId);
    if (!account) {
      customerSessions.delete(sess.token);
      return sendJson(
        response,
        200,
        { authenticated: false },
        { 'Set-Cookie': buildNamedSessionCookie(CUSTOMER_SESSION_COOKIE, '', request, true) }
      );
    }
    const sanitized = sanitizeCustomerAccount(account, store);
    return sendJson(response, 200, {
      authenticated: true,
      role: 'customer',
      profileComplete: sanitized.profileComplete,
      customer: sanitized,
    });
  }

  // 2. Request OTP (mobile phone OR email)
  if (pathname === '/api/customer/otp/request' && method === 'POST') {
    const body = await readJsonBody(request);
    const parsed = parseIdentifier(body.identifier);
    if (!parsed.ok) {
      return sendJson(response, 400, { error: parsed.error });
    }
    const ip = getClientIp(request);
    // Strict limit per phone/email identifier; generous limit per IP so concurrent users behind shared NAT/proxy aren't blocked
    if (!checkOtpRateLimit(`id:${parsed.value}`, 12) || !checkOtpRateLimit(`ip:${ip}`, 150)) {
      return sendJson(response, 429, {
        error: 'تعداد درخواست‌های کد تایید بیش از حد مجاز است. چند دقیقه دیگر تلاش کنید.',
      });
    }

    const code = String(randomInt(100000, 1000000));
    const { salt, hash } = hashPasscode(code);
    const challengeKey = `${parsed.method}:${parsed.value}`;
    otpChallenges.set(challengeKey, {
      method: parsed.method,
      identifier: parsed.value,
      codeSalt: salt,
      codeHash: hash,
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
    });

    const providerConfigured = Boolean(String(process.env.OTP_PROVIDER || '').trim());
    const payload = {
      ok: true,
      method: parsed.method,
      identifier: parsed.value,
      maskedIdentifier: maskIdentifier(parsed.method, parsed.value),
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
      devMode: !providerConfigured,
      message: providerConfigured
        ? parsed.method === 'phone'
          ? 'کد تایید ۶ رقمی به شماره موبایل شما پیامک شد.'
          : 'کد تایید ۶ رقمی به نشانی ایمیل شما ارسال شد.'
        : 'در حالت توسعه، کد تایید به‌صورت شبیه‌سازی‌شده نمایش داده شده است (سرویس پیامک/ایمیل متصل نیست).',
    };
    if (!providerConfigured) {
      payload.devOtp = code;
    }
    return sendJson(response, 200, payload);
  }

  // 3. Verify OTP → login existing customer OR create new customer account
  if (pathname === '/api/customer/otp/verify' && method === 'POST') {
    const body = await readJsonBody(request);
    const parsed = parseIdentifier(body.identifier);
    if (!parsed.ok) {
      return sendJson(response, 400, { error: parsed.error });
    }
    const otp = normalizeOtpCode(body.code);
    if (!isValidOtpCode(otp)) {
      return sendJson(response, 400, { error: 'کد تایید باید دقیقاً ۶ رقم باشد.' });
    }

    const challengeKey = `${parsed.method}:${parsed.value}`;
    const challenge = otpChallenges.get(challengeKey);
    if (!challenge) {
      return sendJson(response, 400, { error: 'کد تایید فعالی یافت نشد. ابتدا کد جدید دریافت کنید.' });
    }
    if (Date.now() > challenge.expiresAt) {
      otpChallenges.delete(challengeKey);
      return sendJson(response, 400, { error: 'کد تایید منقضی شده است. لطفاً کد جدید دریافت کنید.' });
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      otpChallenges.delete(challengeKey);
      return sendJson(response, 429, { error: 'تعداد تلاش‌های اشتباه بیش از حد مجاز است. کد جدید دریافت کنید.' });
    }

    const { hash } = hashPasscode(otp, challenge.codeSalt);
    if (!safeEqualStrings(hash, challenge.codeHash)) {
      challenge.attempts += 1;
      const remaining = Math.max(0, challenge.maxAttempts - challenge.attempts);
      return sendJson(response, 401, {
        error: remaining > 0
          ? `کد تایید اشتباه است. (${remaining} تلاش باقی‌مانده)`
          : 'کد تایید اشتباه بود و باطل شد. لطفاً کد جدید دریافت کنید.',
      });
    }

    otpChallenges.delete(challengeKey);
    const safeReturn = sanitizeReturnUrl(body.returnUrl, '');
    const localCartItems = normalizeCartItems(body.cartItems || []);

    const outcome = await mutateStore((store) => {
      store.customerAccounts ||= [];
      const nowIso = new Date().toISOString();
      let account = store.customerAccounts.find((a) =>
        parsed.method === 'phone'
          ? a.phone === parsed.value
          : String(a.email || '').toLowerCase() === parsed.value
      );
      let isNewUser = false;
      if (!account) {
        isNewUser = true;
        const defaults = mergeProfileDefaults({}, parsed.method, parsed.value);
        account = {
          id: uid('cacc'),
          customerId: '',
          role: 'customer',
          ...defaults,
          verifiedMethods: [parsed.method],
          cartItems: localCartItems,
          createdAt: nowIso,
          updatedAt: nowIso,
          lastLoginAt: nowIso,
        };
        store.customerAccounts.unshift(account);
      } else {
        account.lastLoginAt = nowIso;
        account.updatedAt = nowIso;
        account.verifiedMethods ||= [];
        if (!account.verifiedMethods.includes(parsed.method)) {
          account.verifiedMethods.push(parsed.method);
        }
        if (localCartItems.length > 0) {
          account.cartItems = mergeCarts(account.cartItems || [], localCartItems);
        }
        const merged = mergeProfileDefaults(account, parsed.method, parsed.value);
        Object.assign(account, merged);
      }

      const sanitized = sanitizeCustomerAccount(account, store);
      return { accountId: account.id, isNewUser, profileComplete: sanitized.profileComplete, customer: sanitized };
    });

    const token = randomBytes(32).toString('hex');
    customerSessions.set(token, {
      token,
      accountId: outcome.accountId,
      role: 'customer',
      expiresAt: Date.now() + SESSION_TTL_MS,
    });

    const storeForTenant = await readStore();
    const activeTenantInfo = findActiveTenantForCustomer(storeForTenant, outcome.customer?.customerId);
    const cookies = [buildNamedSessionCookie(CUSTOMER_SESSION_COOKIE, token, request, false)];
    if (activeTenantInfo) {
      await initializeTenantWorkspaceFiles(activeTenantInfo.tenant.slug);
      const tToken = issueTenantSessionToken(activeTenantInfo.tenant);
      cookies.push(buildTenantSessionCookie(tToken, request, false));
    }

    const nextRedirect = !outcome.profileComplete
      ? ''
      : safeReturn || (activeTenantInfo ? '/' : '/landing#pricing');

    return sendJson(
      response,
      200,
      {
        ok: true,
        authenticated: true,
        isNewUser: outcome.isNewUser,
        profileComplete: outcome.profileComplete,
        customer: outcome.customer,
        redirectTo: nextRedirect,
      },
      {
        'Set-Cookie': cookies,
      }
    );
  }

  // 3b. Direct SSO entry into customer's activated dedicated panel (no second password login)
  if (pathname === '/api/customer/enter-panel' && method === 'GET') {
    const sess = getCustomerSessionFromRequest(request);
    if (!sess) {
      return response.writeHead(302, { Location: '/login.html?return=%2Fapi%2Fcustomer%2Fenter-panel' }).end();
    }
    const store = await readStore();
    const account = (store.customerAccounts || []).find((a) => a.id === sess.accountId);
    const activeTenantInfo = account ? findActiveTenantForCustomer(store, account.customerId) : null;
    if (!activeTenantInfo) {
      return response.writeHead(302, { Location: '/profile.html' }).end();
    }
    await initializeTenantWorkspaceFiles(activeTenantInfo.tenant.slug);
    await mutateStore((liveStore) => {
      const target = (liveStore.tenants || []).find((t) => t.id === activeTenantInfo.tenant.id);
      if (target) target.lastLoginAt = new Date().toISOString();
    });
    const tToken = issueTenantSessionToken(activeTenantInfo.tenant);
    return response
      .writeHead(302, {
        Location: '/',
        'Set-Cookie': buildTenantSessionCookie(tToken, request, false),
        'Cache-Control': 'no-store',
      })
      .end();
  }

  // ---- AUTH BARRIER FOR PROTECTED CUSTOMER ENDPOINTS ----
  const session = getCustomerSessionFromRequest(request);
  if (!session) {
    return sendJson(response, 401, { error: 'برای انجام این عملیات ابتدا وارد حساب کاربری مشتری شوید.' });
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !verifySameOriginRequest(request)) {
    return sendJson(response, 403, { error: 'درخواست از مبدا غیرمجاز مسدود شد.' });
  }

  // 4. Customer logout
  if (pathname === '/api/customer/logout' && method === 'POST') {
    customerSessions.delete(session.token);
    return sendJson(
      response,
      200,
      { ok: true },
      { 'Set-Cookie': buildNamedSessionCookie(CUSTOMER_SESSION_COOKIE, '', request, true) }
    );
  }

  // 5. Save / update customer profile
  if (pathname === '/api/customer/profile' && method === 'POST') {
    const body = await readJsonBody(request, 360 * 1024);
    const check = validateCustomerProfile(body);
    if (!check.ok) {
      const firstError = Object.values(check.errors)[0] || 'اطلاعات پروفایل ناقص است.';
      return sendJson(response, 400, { error: firstError, errors: check.errors });
    }
    if (check.normalized.logoDataUrl && !verifyRasterLogoMagicBytes(check.normalized.logoDataUrl)) {
      return sendJson(response, 400, {
        error: 'فایل لوگو معتبر نیست. فقط تصویر واقعی PNG، JPG یا WebP مجاز است.',
      });
    }

    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
    if (rawPassword && (rawPassword.length < 6 || rawPassword.length > 128)) {
      return sendJson(response, 400, {
        error: 'رمز عبور حساب کاربری باید بین ۶ تا ۱۲۸ کاراکتر باشد.',
      });
    }

    const safeReturn = sanitizeReturnUrl(body.returnUrl, '');
    const updated = await mutateStore((store) => {
      const account = (store.customerAccounts || []).find((a) => a.id === session.accountId);
      if (!account) {
        throw Object.assign(new Error('حساب کاربری یافت نشد.'), { status: 404 });
      }
      const nowIso = new Date().toISOString();
      account.firstName = check.normalized.firstName;
      account.lastName = check.normalized.lastName;
      account.centerName = check.normalized.centerName;
      account.phone = check.normalized.phone;
      account.email = check.normalized.email;
      account.city = check.normalized.city;
      account.preferredContact = check.normalized.preferredContact;
      if (body.removeLogo) {
        account.logoDataUrl = '';
      } else if (check.normalized.logoDataUrl) {
        account.logoDataUrl = check.normalized.logoDataUrl;
      }
      if (rawPassword) {
        const { salt, hash } = hashPasscode(rawPassword);
        account.passwordSalt = salt;
        account.passwordHash = hash;
      }
      account.updatedAt = nowIso;

      syncCustomerRecordFromAccount(store, account, nowIso);
      return sanitizeCustomerAccount(account, store);
    });

    const fallbackDest = updated.hasDedicatedTenant
      ? updated.dashboardUrl
      : '/landing#pricing';

    return sendJson(response, 200, {
      ok: true,
      profileComplete: updated.profileComplete,
      customer: updated,
      redirectTo: safeReturn || fallbackDest,
    });
  }

  // 6. Get / replace customer cart
  if (pathname === '/api/customer/cart' && method === 'GET') {
    const store = await readStore();
    const account = (store.customerAccounts || []).find((a) => a.id === session.accountId);
    if (!account) return sendJson(response, 404, { error: 'حساب کاربری یافت نشد.' });
    return sendJson(response, 200, { cart: calculateCartSummary(account.cartItems || []) });
  }

  if (pathname === '/api/customer/cart' && method === 'PUT') {
    const body = await readJsonBody(request);
    const items = normalizeCartItems(body.items || []);
    const cart = await mutateStore((store) => {
      const account = (store.customerAccounts || []).find((a) => a.id === session.accountId);
      if (!account) throw Object.assign(new Error('حساب کاربری یافت نشد.'), { status: 404 });
      account.cartItems = items;
      account.updatedAt = new Date().toISOString();
      return calculateCartSummary(account.cartItems);
    });
    return sendJson(response, 200, { ok: true, cart });
  }

  // 7. Direct Plan Purchase / Support Callback Request (idempotent per customer + plan)
  if (pathname === '/api/customer/checkout' && method === 'POST') {
    const body = await readJsonBody(request);
    const requestedPlanId = String(body.planId || '').trim().toLowerCase();
    const result = await mutateStore((store) => {
      const account = (store.customerAccounts || []).find((a) => a.id === session.accountId);
      if (!account) {
        throw Object.assign(new Error('حساب کاربری یافت نشد.'), { status: 404 });
      }
      if (!isProfileComplete(account)) {
        throw Object.assign(new Error('لطفاً پیش از ادامه، اطلاعات پروفایل خود را تکمیل کنید.'), {
          status: 400,
          code: 'PROFILE_INCOMPLETE',
        });
      }

      let incomingItems = [];
      let sourceKind = 'checkout_direct';
      if (requestedPlanId) {
        const directPlan = getPlanById(requestedPlanId);
        if (!directPlan) {
          throw Object.assign(new Error('پلن انتخاب‌شده معتبر نیست.'), { status: 400 });
        }
        incomingItems = [{ planId: directPlan.id, quantity: 1 }];
      } else if (Array.isArray(body.items) && body.items.length > 0) {
        incomingItems = normalizeCartItems(body.items);
        sourceKind = 'checkout_cart';
      } else if (Array.isArray(account.cartItems) && account.cartItems.length > 0) {
        incomingItems = normalizeCartItems(account.cartItems);
        sourceKind = 'checkout_cart';
      }

      const summary = calculateCartSummary(incomingItems);
      if (summary.items.length === 0) {
        throw Object.assign(new Error('ابتدا یک پلن اشتراک انتخاب کنید.'), { status: 400 });
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const customer = syncCustomerRecordFromAccount(store, account, nowIso);

      store.orders ||= [];
      store.subscriptions ||= [];
      store.requests ||= [];
      store.activities ||= [];

      // Idempotency guard: avoid duplicating direct purchase requests on page refresh (30 min window)
      if (sourceKind === 'checkout_direct' && summary.items.length === 1) {
        const targetItem = summary.items[0];
        const targetCcPlanId = toControlCenterPlanId(targetItem.planId);
        const dedupeWindowMs = 30 * 60 * 1000;
        const existingOrder = store.orders.find((o) => {
          if (o.customerAccountId !== account.id) return false;
          if (o.paymentMethod !== 'support_callback') return false;
          if (o.status !== 'awaiting_support') return false;
          const age = nowMs - Date.parse(o.createdAt || '');
          if (!Number.isFinite(age) || age > dedupeWindowMs) return false;
          return Array.isArray(o.items) && o.items.length === 1 && o.items[0].planId === targetItem.planId;
        });
        if (existingOrder) {
          const existingReq = store.requests.find(
            (r) =>
              r.id === existingOrder.requestId ||
              (r.customerId === customer.id &&
                r.planId === targetCcPlanId &&
                r.salesStatus === 'awaiting_payment')
          );
          return {
            duplicate: true,
            order: existingOrder,
            requestId: existingOrder.requestId || existingReq?.id || '',
            customer: sanitizeCustomerAccount(account, store),
          };
        }
      }

      const orderId = nextSequentialId(store.orders, 'ORD', 5001);
      const subscriptionIds = [];
      let firstRequestId = '';

      for (const item of summary.items) {
        const ccPlanId = toControlCenterPlanId(item.planId);
        const reqId = nextSequentialId(store.requests, 'REQ', 1042);
        const subId = nextSequentialId(store.subscriptions, 'SUB', 205);
        const startLabel = new Intl.DateTimeFormat('fa-IR').format(new Date(nowMs));
        const endDate = new Date(nowMs + item.quantity * 30 * 24 * 3600 * 1000);
        const endLabel = new Intl.DateTimeFormat('fa-IR').format(endDate);

        store.subscriptions.unshift({
          id: subId,
          requestId: reqId,
          customerId: customer.id,
          centerName: customer.centerName,
          planId: ccPlanId,
          status: 'awaiting_payment',
          paymentStatus: 'pending_verification',
          startDateLabel: startLabel,
          expirationDateLabel: endLabel,
          renewalStatus: `${item.termLabel} · در انتظار تماس پشتیبانی`,
          notes: `ثبت‌شده از خرید مستقیم پلن (${orderId}) — پشتیبانی به زودی با شما تماس خواهد گرفت.`,
          createdAt: nowIso,
          updatedAt: nowIso,
          isDemo: false,
        });
        subscriptionIds.push(subId);

        if (!firstRequestId) firstRequestId = reqId;
        store.requests.unshift({
          id: reqId,
          customerId: customer.id,
          customerName: customer.name,
          centerName: customer.centerName,
          city: customer.city || '',
          phone: customer.phone,
          email: customer.email || '',
          planId: ccPlanId,
          source: sourceKind,
          stationCount: customer.stationCount || '',
          contactChannel: customer.contactChannel || 'phone',
          requestedFeatures: [],
          logoDataUrl: customer.logoDataUrl || '',
          salesStatus: 'awaiting_payment',
          pipelineStage: 'awaiting_payment',
          assignedTo: '',
          createdAt: nowIso,
          updatedAt: nowIso,
          nextFollowUpAt: shiftHours(nowMs, 2),
          contactAttempts: 0,
          lastContactOutcome: '',
          internalNotes: `درخواست خرید مستقیم پلن ${item.title} (${orderId}) · مبلغ ماهانه: ${item.lineTotalFormatted} — در انتظار تماس پشتیبانی`,
          paymentVerified: false,
          lossReason: '',
          isDemo: false,
        });
      }

      const order = {
        id: orderId,
        requestId: firstRequestId,
        customerAccountId: account.id,
        customerId: customer.id,
        items: summary.items,
        subtotal: summary.subtotal,
        total: summary.total,
        totalFormatted: summary.totalFormatted,
        currency: summary.currency,
        status: 'awaiting_support',
        paymentMethod: 'support_callback',
        subscriptionIds,
        createdAt: nowIso,
      };
      store.orders.unshift(order);

      store.activities.unshift({
        id: uid('act'),
        customerId: customer.id,
        kind: 'subscription',
        title: `درخواست خرید مستقیم ${orderId} (${summary.totalFormatted})`,
        detail: `پلن: ${summary.items.map((i) => `${i.title} (${i.termLabel})`).join('، ')} — در انتظار تماس پشتیبانی`,
        actorName: customer.name,
        createdAt: nowIso,
        tone: 'info',
      });

      account.cartItems = [];
      account.updatedAt = nowIso;

      return {
        duplicate: false,
        order,
        requestId: firstRequestId,
        customer: sanitizeCustomerAccount(account, store),
      };
    });

    return sendJson(response, result.duplicate ? 200 : 201, {
      ok: true,
      duplicate: result.duplicate,
      requestId: result.requestId,
      order: result.order,
      customer: result.customer,
      message: 'پشتیبانی به زودی با شما تماس خواهد گرفت.',
    });
  }

  return sendJson(response, 404, { error: 'مسیر API حساب مشتری یافت نشد.' });
}

/* ============================================================================
   UNIFIED LOGIN ENDPOINT (POST /api/auth/login)
   Routes staff -> /control-center, customers -> checkout/profile, tenants -> /
   with strictly separated HttpOnly cookies per role.
   ============================================================================ */
export async function handleUnifiedLoginApi(request, response) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return sendJson(response, 405, { error: 'روش درخواست مجاز نیست.' });
  }
  const body = await readJsonBody(request);
  const rawIdentifier = String(body.username ?? body.identifier ?? '').trim();
  const password = String(body.password ?? body.passcode ?? '').trim();
  const safeReturn = sanitizeReturnUrl(body.returnUrl, '');
  const localCartItems = normalizeCartItems(body.cartItems || []);

  if (!rawIdentifier || !password) {
    return sendJson(response, 400, {
      error: 'نام کاربری (یا موبایل / ایمیل) و رمز عبور را وارد کنید.',
    });
  }
  const rateKey = normalizeUsername(rawIdentifier) || normalizePhone(rawIdentifier) || rawIdentifier.toLowerCase();
  if (!checkAuthRateLimit(request, rateKey)) {
    return sendJson(response, 429, {
      error: 'تعداد تلاش‌های ورود بیش از حد مجاز است. چند دقیقه دیگر تلاش کنید.',
    });
  }

  const store = await readStore();
  const usernameKey = normalizeUsername(rawIdentifier);

  // 1. Check internal Sales & Support / Staff accounts first
  if (getAuthMode(store) !== 'needs_claim' && usernameKey) {
    const envSalesUser = normalizeUsername(process.env.SALES_USERNAME || '');
    const envSalesPass = String(process.env.SALES_PASSWORD ?? '');
    const isEnvSalesMatch =
      Boolean(envSalesUser && envSalesPass) &&
      usernameKey === envSalesUser &&
      safeEqualStrings(password, envSalesPass);

    let staff = store.team.find(
      (m) => m.active !== false && normalizeUsername(m.username) === usernameKey
    );

    if (isEnvSalesMatch) {
      if (!staff) {
        staff = {
          id: 'staff-sales-env',
          name: 'تیم فروش و پشتیبانی',
          username: envSalesUser,
          role: 'manager',
          title: 'فروش و پشتیبانی',
          email: 'sales@metrogame.ir',
          active: true,
        };
      }
      const session = createSession(staff);
      return sendJson(
        response,
        200,
        {
          ok: true,
          role: 'staff',
          redirectTo: '/control-center',
        },
        {
          'Set-Cookie': [
            buildNamedSessionCookie(STAFF_SESSION_COOKIE, session.token, request, false),
            buildNamedSessionCookie(CUSTOMER_SESSION_COOKIE, '', request, true),
            buildNamedSessionCookie(TENANT_SESSION_COOKIE, '', request, true),
          ],
        }
      );
    }

    if (staff && verifyStaffPassword(store, staff, password)) {
      const session = createSession(staff);
      return sendJson(
        response,
        200,
        {
          ok: true,
          role: 'staff',
          redirectTo: '/control-center',
        },
        {
          'Set-Cookie': [
            buildNamedSessionCookie(STAFF_SESSION_COOKIE, session.token, request, false),
            buildNamedSessionCookie(CUSTOMER_SESSION_COOKIE, '', request, true),
            buildNamedSessionCookie(TENANT_SESSION_COOKIE, '', request, true),
          ],
        }
      );
    }
  }

  // 2. Check registered customer accounts (phone or email + password)
  const normPhone = isValidPhone(rawIdentifier) ? normalizePhone(rawIdentifier) : '';
  const normEmail = isValidEmail(rawIdentifier) ? normalizeEmail(rawIdentifier) : '';
  const customerAcc = (store.customerAccounts || []).find(
    (a) =>
      (normPhone && a.phone === normPhone) ||
      (normEmail && String(a.email || '').toLowerCase() === normEmail)
  );
  if (customerAcc && customerAcc.passwordHash && customerAcc.passwordSalt) {
    const { hash } = hashPasscode(password, customerAcc.passwordSalt);
    if (safeEqualStrings(hash, customerAcc.passwordHash)) {
      const updated = await mutateStore((liveStore) => {
        const acc = (liveStore.customerAccounts || []).find((a) => a.id === customerAcc.id);
        if (!acc) return null;
        acc.lastLoginAt = new Date().toISOString();
        acc.updatedAt = acc.lastLoginAt;
        if (localCartItems.length > 0) {
          acc.cartItems = mergeCarts(acc.cartItems || [], localCartItems);
        }
        return sanitizeCustomerAccount(acc, liveStore);
      });
      if (updated) {
        const token = randomBytes(32).toString('hex');
        customerSessions.set(token, {
          token,
          accountId: updated.id,
          role: 'customer',
          expiresAt: Date.now() + SESSION_TTL_MS,
        });
        const liveStoreCheck = await readStore();
        const activeTenantInfo = findActiveTenantForCustomer(liveStoreCheck, updated.customerId);
        const cookies = [
          buildNamedSessionCookie(CUSTOMER_SESSION_COOKIE, token, request, false),
          buildNamedSessionCookie(STAFF_SESSION_COOKIE, '', request, true),
        ];
        if (activeTenantInfo) {
          await initializeTenantWorkspaceFiles(activeTenantInfo.tenant.slug);
          const tToken = issueTenantSessionToken(activeTenantInfo.tenant);
          cookies.push(buildTenantSessionCookie(tToken, request, false));
        } else {
          cookies.push(buildNamedSessionCookie(TENANT_SESSION_COOKIE, '', request, true));
        }

        const fallbackDest = activeTenantInfo ? '/' : '/landing#pricing';
        const nextRedirect = !updated.profileComplete ? '' : safeReturn || fallbackDest;
        return sendJson(
          response,
          200,
          {
            ok: true,
            role: 'customer',
            profileComplete: updated.profileComplete,
            customer: updated,
            redirectTo: nextRedirect,
          },
          {
            'Set-Cookie': cookies,
          }
        );
      }
    }
  }

  // 3. Check legacy dedicated tenant panel accounts (username + password)
  if (usernameKey) {
    const tenant = (store.tenants || []).find(
      (t) => normalizeUsername(t.username) === usernameKey
    );
    if (tenant && tenant.passwordHash && tenant.passwordSalt) {
      const { hash } = hashPasscode(password, tenant.passwordSalt);
      if (safeEqualStrings(hash, tenant.passwordHash)) {
        const sub = findSubscriptionForTenant(store, tenant);
        if (!isTenantSubscriptionActive(sub?.status || tenant.status || 'active')) {
          return sendJson(response, 403, { error: 'اشتراک این پنل اختصاصی غیرفعال یا معلق شده است.' });
        }
        const token = randomBytes(32).toString('hex');
        tenantSessions.set(token, {
          token,
          tenantId: tenant.id,
          expiresAt: Date.now() + SESSION_TTL_MS,
        });
        return sendJson(
          response,
          200,
          {
            ok: true,
            role: 'tenant',
            redirectTo: '/',
          },
          {
            'Set-Cookie': [
              buildNamedSessionCookie(TENANT_SESSION_COOKIE, token, request, false),
              buildNamedSessionCookie(STAFF_SESSION_COOKIE, '', request, true),
              buildNamedSessionCookie(CUSTOMER_SESSION_COOKIE, '', request, true),
            ],
          }
        );
      }
    }
  }

  // Equalize timing when no account matched
  const { hash: dummyHash } = hashPasscode(password, DUMMY_SCRYPT_SALT);
  safeEqualStrings(dummyHash, DUMMY_SCRYPT_HASH);
  return sendJson(response, 401, {
    error: 'نام کاربری / شماره / ایمیل یا رمز عبور نادرست است.',
  });
}

