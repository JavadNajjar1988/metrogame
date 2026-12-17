import {notifyReply} from './notifications.mjs';
import {createHmac} from 'node:crypto';
import {runWithDataDir, readSnapshot, readData} from './backend.mjs';
import {insertAttachment, workspace, readDocument, sessionStore} from './database.mjs';
import {bill, effective, view} from './billing.mjs';
import {roles, otp, newSecret, recoveryHash, allowed} from './access.mjs';
import { databaseEnabled, readControl, saveControl, transaction } from './database.mjs';
import { pathToFileURL } from 'node:url';
/**
 * Metro Game Control Center — Server-Side Backend & Secure API Router
 * Handles persistence (control-center-data.json), first-run passcode claim / env passcode auth,
 * Bearer session management, RBAC enforcement, and all CRM / Sales / Subscription / Support mutations.
 */

import { readFile, writeFile, rename, mkdir, access } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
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

const BASE_DIR = process.env.METROGAME_DATA_DIR || fileURLToPath(new URL('.', import.meta.url));
const TENANTS_ROOT = resolve(BASE_DIR, 'tenants');
const DATA_URL = pathToFileURL(resolve(BASE_DIR, 'control-center-data.json'));
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PUBLIC_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const PUBLIC_RATE_LIMIT_MAX = 15;
const AUTH_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const AUTH_RATE_LIMIT_MAX = 25;
const TENANT_SESSION_COOKIE = 'mg_tenant_session';
const DUMMY_SCRYPT_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_SCRYPT_HASH = scryptSync('dummy-control-center-timing-equalizer', DUMMY_SCRYPT_SALT, 64).toString('hex');

const sessions = new Map();
const tenantSessions = new Map();
const publicRateHits = new Map();
const authRateHits = new Map();
const tenantAuthRateHits = new Map();
const tenantTicketRateHits = new Map();
let writeQueue = Promise.resolve();

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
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
    const parsed = databaseEnabled ? await readControl() : JSON.parse(await readFile(DATA_URL, 'utf8'));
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
    return parsed;
  } catch (err) {
    if (!databaseEnabled && err.code === 'ENOENT') {
      const seeded = buildDemoSeedData();
      await atomicWriteStore(seeded);
      return seeded;
    }
    throw err;
  }
}

async function atomicWriteStore(store) {
  const tempUrl = new URL(`./control-center-data.${process.pid}.${Date.now()}.tmp`, DATA_URL);
  await writeFile(tempUrl, JSON.stringify(store, null, 2), 'utf8');
  // Windows may briefly lock the destination during a concurrent read.
  for(let attempt=0;;attempt++){
    try { return await rename(tempUrl, DATA_URL); }
    catch(error){
      if(attempt>=5 || !['EPERM','EBUSY'].includes(error.code)) throw error;
      await new Promise(resolve=>setTimeout(resolve,10*2**attempt));
    }
  }
}


async function attach(store,ticket,file) {
  if(file == null) return;
  const venue=store.tenants.find(t=>t.customerId===ticket.customerId);
  if(!venue) deny('پیوست فقط برای مجموعه دارای پنل فعال است.',400);
  const name=String(file.name||'').replace(/[^\p{L}\p{N}_. -]/gu,'_').slice(-100);
  const bytes=Buffer.from(typeof file.data==='string'?file.data:'','base64');
  const signature=bytes.subarray(0,8).toString('hex');
  if(bytes.length>524288 || bytes.toString('base64')!==file.data ||
    !((/\.png$/i.test(name)&&signature==='89504e470d0a1a0a') ||
      (/\.jpe?g$/i.test(name)&&signature.startsWith('ffd8ff')) ||
      (/\.pdf$/i.test(name)&&signature.startsWith('255044462d'))))
    deny('تصویر یا سند معتبر تا ۵۱۲ کیلوبایت انتخاب کنید.',400);
  let total=bytes.length;
  for(const t of store.tickets) if(t.customerId===ticket.customerId)
    for(const m of t.messages||[]) total+=m.attachment?.size||0;
  if(total>64*1024*1024) deny('ظرفیت پیوست‌های این مجموعه تکمیل شده است.',413);
  const id=uid('attachment');
  if(databaseEnabled) await insertAttachment(venue.id,id,file.data);
  else (store.attachmentData ||= {})[id]=file.data;
  ticket.messages.at(-1).attachment={id,name,size:bytes.length};
}

async function downloadFile(response,id,ctx) {
  const store=await readStore();
  for(const ticket of store.tickets){
    if(ctx && (ticket.customerId!==ctx.customerId || ticket.isDemo)) continue;
    const message=ticket.messages.find(m=>m.attachment?.id===id);
    if(!message || (ctx && message.kind==='internal_note')) continue;
    const venue=store.tenants.find(t=>t.customerId===ticket.customerId);
    if(!venue || (ctx && venue.id!==ctx.tenantId)) break;
    const data=databaseEnabled ? await workspace(venue.id,()=>readDocument(id)) : store.attachmentData[id];
    response.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'private, no-store',
      'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(message.attachment.name),
      'Content-Security-Policy':'sandbox','X-Content-Type-Options':'nosniff'});
    return response.end(Buffer.from(data,'base64'));
  }
  deny('پیوست پیدا نشد.',404);
}

function mutateStore(mutator) {
  if (databaseEnabled) return transaction(async () => {
    const store = await readStore();
    const result = await mutator(store);
    await saveControl(store);
    return result;
  });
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
    return false;
  }
  return staffMember.role === 'admin' && staffMember.id === (store.auth.primaryId || 'staff-1') &&
    verifyPasscode(store, passcode);
}

function getAuthMode(store) {
  const envPass = String(process.env.CONTROL_CENTER_PASSCODE ?? '').trim();
  if (envPass) return 'env_configured';
  if (store.auth?.passcodeHash && store.auth?.passcodeSalt) return 'claimed';
  return 'needs_claim';
}

const pending = new Map();
function challenge(member) {
  if (member.otpSecret) return {requiresOtp:true};
  let item = pending.get(member.id);
  if (!item || item.until < Date.now()) {
    item = {secret:newSecret(), until:Date.now()+600000};
    pending.set(member.id,item);
  }
  return {requiresOtp:true, setupKey:item.secret};
}
function deny(message='دسترسی مجاز نیست.', status=403) {
  throw Object.assign(new Error(message), {status});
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

function getSessionFromRequest(request) {
  const authHeader = String(request.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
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
  if (databaseEnabled) return;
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

function sanitizeStoreForClient(store, session) {
  // Exclude the starter records and their linked activity without deleting stored data.
  const demos=new Set(store.customers.filter(c=>c.isDemo).map(c=>c.id));
  const live=row=>!row.isDemo&&!demos.has(row.customerId);
  const currentStaff =
    store.team.find((m) => m.id === session.staffId) ||
    { id: session.staffId, name: session.name, username: session.username || '', role: session.role, title: 'عضو تیم', email: '', active: true };

  return {
    meta: {
      seededWithDemoData: false,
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
    rates:store.rates||{},
    otherSessions: [...sessions.values()].filter(x=>x.staffId===session.staffId && x.token!==session.token && x.expiresAt>Date.now()).length,
    loginHistory: (store.loginHistory || []).filter(x=>session.role==='admin'||x.id===session.staffId),
    team: store.team.map(sanitizeTeamMember),
    customers: store.customers.filter(live),
    requests: session.role !== 'support_rep' ? store.requests.filter(live) : [],
    calls: session.role !== 'finance' ? store.calls.filter(live) : [],
    followUps: session.role !== 'finance' ? store.followUps.filter(live) : [],
    subscriptions: store.subscriptions.filter(live).map(sub=>view(sub,hasRolePermission(session.role,'verify_payment'))),
    tenants: hasRolePermission(session.role,'manage_subscriptions') ? (store.tenants || []).map(t=>sanitizeTenantForClient({...t,status:effective(store.subscriptions.find(s=>s.id===t.subscriptionId))})) : [],
    notices: store.notices || [],
    tickets: hasRolePermission(session.role,'manage_tickets') ? store.tickets.filter(live) : [],
    activities: ['admin','manager'].includes(session.role) ? store.activities.filter(live) : [],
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

function sendJson(response, status, body) {
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(payload.byteLength),
    'Cache-Control': 'no-store',
  }).end(payload);
}

function checkPublicRateLimit(request) {
  const ip = String(process.env.TRUST_PROXY === '1' && request.headers['x-real-ip'] || request.socket?.remoteAddress || 'unknown');
  const now = Date.now();
  const hits = (publicRateHits.get(ip) || []).filter((ts) => now - ts < PUBLIC_RATE_LIMIT_WINDOW_MS);
  if (hits.length >= PUBLIC_RATE_LIMIT_MAX) {
    return false;
  }
  hits.push(now);
  publicRateHits.set(ip, hits);
  return true;
}

function checkAuthRateLimit(request) {
  const ip = String(process.env.TRUST_PROXY === '1' && request.headers['x-real-ip'] || request.socket?.remoteAddress || 'unknown');
  const now = Date.now();
  const hits = (authRateHits.get(ip) || []).filter((ts) => now - ts < AUTH_RATE_LIMIT_WINDOW_MS);
  if (hits.length >= AUTH_RATE_LIMIT_MAX) {
    return false;
  }
  hits.push(now);
  authRateHits.set(ip, hits);
  return true;
}

function checkTenantAuthRateLimit(request) {
  const ip = String(process.env.TRUST_PROXY === '1' && request.headers['x-real-ip'] || request.socket?.remoteAddress || 'unknown');
  const now = Date.now();
  const hits = (tenantAuthRateHits.get(ip) || []).filter((ts) => now - ts < AUTH_RATE_LIMIT_WINDOW_MS);
  if (hits.length >= 20) {
    return false;
  }
  hits.push(now);
  tenantAuthRateHits.set(ip, hits);
  return true;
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
    (c) => !c.isDemo && c.phone === normalized.phone && c.centerName === normalized.centerName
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
  } else if (normalized.source!=='landing_page') {
    if (normalized.email && !customer.email) customer.email = normalized.email;
    if (normalized.city && !customer.city) customer.city = normalized.city;
    if (normalized.stationCount) customer.stationCount = normalized.stationCount;
    if (normalized.contactChannel) customer.contactChannel = normalized.contactChannel;
    if (featureLabels.length) customer.requestedFeatures = featureLabels;
    if (normalized.logoDataUrl) customer.logoDataUrl = normalized.logoDataUrl;
  }

  const nextNum = 1042 + store.requests.length;
  const assigned = Boolean(normalized.assignedTo);
  const reqRecord = {
    id: `REQ-${nextNum}`,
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
      id: `SUB-${205 + store.subscriptions.length}`,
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

function nextTicketId(store){
  return 'TKT-'+(1+store.tickets.reduce((n,t)=>Math.max(n,Number(t.id.split('-')[1])||0),309));
}
function trace(store,session,kind,details){
  const row={...details,kind,id:uid('log'),at:new Date().toISOString(),actor:session.staffId,actorName:session.name};
  (store.centralLog ||= []).unshift(row);
  return row;
}
async function inspectPanel(t,details=false){
  try{
    return await runWithDataDir(databaseEnabled?t.id:resolveTenantDirectory(t.slug),()=>readSnapshot(async()=>{
      const [data,reservations,actions]=await Promise.all(['data.json','reservations.json','activity.json'].map(readData));
      if(!Array.isArray(data.consoles)||!Array.isArray(reservations)||!Array.isArray(actions)) throw Error('shape');
      return {ready:true,lastAction:actions[0]?.at||null,...(details?{
        rates:data.consoles.length,tables:reservations.length,
        recent:actions.slice(0,10).map(({action,at})=>({action,at}))
      }:{})};
    }));
  }catch{return {ready:false}}
}
async function panelList(store){
  const rows=[];
  for(const t of store.tenants){
    const sub=store.subscriptions.find(s=>s.id===t.subscriptionId&&s.customerId===t.customerId);
    if(sub?.isDemo)continue;
    const probe=await inspectPanel(t);
    const sessions=[...tenantSessions.values()].filter(x=>x.tenantId===t.id&&x.expiresAt>Date.now()&&liveAccount(t,x)).length;
    rows.push({id:t.id,customerId:t.customerId,name:t.centerName,slug:t.slug,status:effective(sub),
      planId:sub?.planId,endsAt:sub?.endsAt,lastLogin:t.lastLoginAt,sessions,...probe});
  }
  return rows;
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
      store.auth.primaryId = adminStaff.id;
      return challenge(adminStaff);
    });
    return sendJson(response, 201, result);
  }

  // 3. Login strictly with manager-defined username + verified password
  if (pathname === '/api/control-center/auth/login' && method === 'POST') {
    if (!checkAuthRateLimit(request)) {
      return sendJson(response, 429, { error: 'تعداد تلاش‌های ورود بیش از حد مجاز است. چند دقیقه دیگر تلاش کنید.' });
    }
    const body = await readJsonBody(request);
    const username = normalizeUsername(body.username);
    const passcode = String(body.passcode ?? '').trim();

    if (!username || !passcode) {
      return sendJson(response, 400, { error: 'نام کاربری و رمز عبور را وارد کنید.' });
    }

    const store = await readStore();
    if (getAuthMode(store) === 'needs_claim') {
      return sendJson(response, 409, { error: 'ابتدا باید نام کاربری مدیر و رمز عبور اولیه مرکز کنترل را تعریف کنید.' });
    }

    const staff = store.team.find(
      (m) => m.active !== false && normalizeUsername(m.username) === username
    );
    if (!verifyStaffPassword(store, staff, passcode)) {
      return sendJson(response, 401, { error: 'نام کاربری یا رمز عبور نادرست است.' });
    }

    const code = String(body.code || '').trim();
    if (staff.role === 'admin' && !code) return sendJson(response,200,challenge(staff));
    let recoveryCodes;
    const updated = await mutateStore(current => {
      const account = current.team.find(m => m.id === staff.id && m.active !== false);
      if (!account || account.role !== staff.role || account.passwordHash !== staff.passwordHash ||
          account.username !== staff.username) deny();
      if (account.role === 'admin') {
        const item = pending.get(account.id);
        const secret = account.otpSecret || (item?.until > Date.now() && item.secret);
        const now = Math.floor(Date.now()/30000);
        const step = secret && [now,now-1,now+1].find(n => n > (account.lastStep || 0) && safeEqualStrings(otp(secret,n),code));
        const backup = recoveryHash(code);
        if (step) {
          if (!account.otpSecret) {
            recoveryCodes = Array.from({length:6},()=>randomBytes(10).toString('hex'));
            account.recovery = recoveryCodes.map(recoveryHash);
            account.otpSecret = secret;
            pending.delete(account.id);
          }
          account.lastStep = step;
        } else if (account.recovery?.includes(backup)) {
          account.recovery = account.recovery.filter(x=>x !== backup);
        } else deny('کد تأیید نامعتبر یا تکراری است.',401);
      }
      account.lastLoginAt = new Date().toISOString();
      current.loginHistory = [{id:account.id,at:account.lastLoginAt},...(current.loginHistory || [])].slice(0,200);
      return current;
    });
    const session = createSession(staff);
    return sendJson(response, 200, {
      token: session.token,
      recoveryCodes, state: sanitizeStoreForClient(updated, session),
    });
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
    const created = await mutateStore((store) => createPurchaseInquiryRecord(store, {...check.normalized,source:'landing_page',assignedTo:''}, 'فرم سایت'));
    return sendJson(response, 201, {
      ok: true,
      requestId: created.request.id,
      message: 'درخواست شما در صف بررسی تیم فروش مترو گیم ثبت شد.',
    });
  }

  // ---- AUTHENTICATION BARRIER FOR ALL INTERNAL CONTROL CENTER ENDPOINTS ----
  const session = getSessionFromRequest(request);
  if (!session) {
    return sendJson(response, 401, { error: 'برای دسترسی به مرکز کنترل باید وارد حساب کاربری داخلی شوید.' });
  }

  // 5. Logout
  if (pathname === '/api/control-center/auth/logout' && method === 'POST') {
    sessions.delete(session.token);
    return sendJson(response, 200, { ok: true });
  }

  if (pathname === '/api/control-center/auth/switch-staff') return sendJson(response,403,{error:'ورود مستقل لازم است.'});
  if (pathname === '/api/control-center/auth/revoke' && method === 'POST') {
    revokeSessionsForStaff(session.staffId,session.token);
    return sendJson(response,200,{ok:true});
  }
  // 7. Full Control Center State

  if(pathname.startsWith('/api/control-center/files/') && method==='GET'){
    if(!hasRolePermission(session.role,'manage_tickets')) deny();
    return downloadFile(response,pathname.split('/').at(-1),null);
  }
  if(pathname==='/api/control-center/notices' && method==='POST'){
    if(!hasRolePermission(session.role,'manage_settings')) deny();
    const body=await readJsonBody(request);
    const state=await mutateStore(store=>{
      const list=store.notices ||= [];
      if(body.retire){
        const item=list.find(n=>n.id===body.retire);
        if(!item) deny('اطلاعیه پیدا نشد.',404);
        item.retired=true;
      }else{
        const text=String(body.text||'').trim().slice(0,1500);
        if(text.length<4) deny('متن اطلاعیه کوتاه است.',400);
        list.unshift({id:uid('notice'),text,createdAt:new Date().toISOString()});
      }
      trace(store,session,'notice',{noticeId:body.retire||list[0].id});
      return sanitizeStoreForClient(store,session);
    });
    return sendJson(response,200,{state});
  }
  if(pathname==='/api/control-center/operations' && method==='GET'){
    const store=await readStore();
    const supervisor=['admin','manager'].includes(session.role);
    const panels=hasRolePermission(session.role,'manage_tickets')?await panelList(store):[];
    const audit=(store.centralLog||[]).filter(x=>supervisor||x.actor===session.staffId);
    return sendJson(response,200,{panels,audit,state:sanitizeStoreForClient(store,session),checkedAt:new Date().toISOString()});
  }
  if(pathname==='/api/control-center/rates' && method==='POST'){
    if(!hasRolePermission(session.role,'manage_settings')) deny();
    const {planId,base,discount,days,revision}=await readJsonBody(request);
    if(typeof planId!=='string'||!Object.hasOwn(SUBSCRIPTION_PLANS,planId)||
      !Number.isSafeInteger(base)||base<1||base>1e12||!Number.isInteger(discount)||discount<0||discount>99||
      !Number.isInteger(days)||days<1||days>3660) deny('تعرفه، درصد تخفیف یا مدت معتبر نیست.',400);
    const net=base-Math.round(base*discount/100);
    if(net<1) deny('مبلغ نهایی باید مثبت باشد.',400);
    const rate=await mutateStore(store=>{
      store.rates ||= {};
      const old=store.rates[planId];
      if(revision!==(old?.revision||0))deny('تعرفه تغییر کرده است.',409);
      const value={base,discount,days,net,revision:revision+1};
      store.rates[planId]=value;
      trace(store,session,'rate',{planId,old,value});
      return value;
    });
    return sendJson(response,200,{rate});
  }
  if(pathname==='/api/control-center/customer' && method==='PATCH'){
    if(!hasRolePermission(session.role,'assign_owner'))deny();
    const body=await readJsonBody(request);
    const {ok,normalized}=validatePurchaseRequestInput(body);
    if(!ok)deny('نام، شماره تماس و مشخصات مجموعه را بررسی کنید.',400);
    await mutateStore(store=>{
      const c=store.customers.find(x=>x.id===body.id&&!x.isDemo);
      if(!c)deny('پرونده یافت نشد.',404);
      if((c.revision||0)!==body.revision)deny('پرونده تغییر کرده است.',409);
      const {customerName:name,centerName,phone,city,email}=normalized;
      if(store.customers.some(x=>!x.isDemo&&x.id!==c.id&&x.phone===phone&&x.centerName===centerName))deny('پرونده تکراری است.',409);
      const patch={name,centerName,phone,city,email};
      const fields=Object.keys(patch).filter(k=>c[k]!==patch[k]);
      Object.assign(c,patch,{revision:body.revision+1});
      for(const r of store.requests.filter(x=>x.customerId===c.id)) Object.assign(r,{customerName:name,centerName,phone,city,email});
      for(const row of [...store.subscriptions,...store.tickets,...store.tenants]) if(row.customerId===c.id)row.centerName=centerName;
      for(const row of store.tenants.filter(t=>t.customerId===c.id))row.city=city;
      trace(store,session,'customer',{customerId:c.id,fields});
    });
    return sendJson(response,200,{ok:true});
  }
  if(pathname==='/api/control-center/diagnose' && method==='POST'){
    const {tenantId,ticketId,reason}=await readJsonBody(request);
    const outcome=await mutateStore(async store=>{
      const tenant=store.tenants.find(t=>t.id===tenantId);
      const ticket=store.tickets.find(t=>t.id===ticketId);
      const note=String(reason||'').trim().slice(0,240);
      const permitted=hasRolePermission(session.role,'manage_tickets') && tenant && ticket &&
        ticket.customerId===tenant.customerId && !['closed','resolved'].includes(ticket.status) &&
        (session.role!=='support_rep'||ticket.assignedTo===session.staffId) && note.length>=4;
      const log=trace(store,session,'diagnose',{tenantId:String(tenantId||'').slice(0,80),ticketId:String(ticketId||'').slice(0,80),reason:note,allowed:!!permitted});
      if(!permitted)return null;
      const result=await inspectPanel(tenant,true);
      log.ready=result.ready;
      log.scope='counts-and-activity';
      record(tenant,session.name,'بررسی فنی پشتیبانی',ticket.id);
      return result;
    });
    if(!outcome)deny('بررسی به تیکت باز همان مجموعه، مسئول مجاز و علت نیاز دارد.');
    return sendJson(response,200,outcome);
  }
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
    if (!hasRolePermission(session.role,'manage_requests')) deny();
    if (body.paymentVerified!==undefined || body.pipelineStage==='won' || body.salesStatus==='won')
      deny('پرداخت را از بخش صورتحساب اشتراک ثبت کنید.',409);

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
        if (body.assignedTo && (!nextStaff || nextStaff.active===false || !hasRolePermission(nextStaff.role,'manage_requests'))) {
          throw Object.assign(new Error('کارشناس انتخاب‌شده معتبر نیست.'), { status: 400 });
        }
        reqItem.assignedTo = nextStaff ? nextStaff.id : '';
        if (customer) customer.assignedTo = nextStaff?.id||'';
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

      // Pipeline stage transition or explicit sales status transition
      const requestedStage = body.pipelineStage;
      const requestedStatus = body.salesStatus;
      if (requestedStage !== undefined || requestedStatus !== undefined) {
        if(reqItem.salesStatus==='won')deny('فروش قطعی است. تغییرات را در اشتراک انجام دهید.',409);
        const targetStage = requestedStage || getSalesStatusMeta(requestedStatus).pipelineStage;
        if (targetStage==='won' && !hasRolePermission(session.role,'manage_subscriptions')) deny();
        const targetStatus = requestedStatus || getPipelineStageMeta(targetStage).defaultStatus;
        if (!SALES_STATUSES.some((s) => s.id === targetStatus)) {
          throw Object.assign(new Error('وضعیت فروش معتبر نیست.'), { status: 400 });
        }
        if (!PIPELINE_STAGES.some((s) => s.id === targetStage)) {
          throw Object.assign(new Error('مرحله فروش معتبر نیست.'), { status: 400 });
        }

        const effectivePaymentVerified = Boolean(reqItem.paymentVerified);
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
        if (targetStage==='won' || targetStatus==='won') deny('از بخش اشتراک اقدام کنید.',409);
        if (targetStage === 'awaiting_payment') {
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
      }

      if (body.planId && SUBSCRIPTION_PLANS[body.planId]) {
        reqItem.planId = body.planId;
      }
      if (body.internalNotes !== undefined) {
        reqItem.internalNotes = String(body.internalNotes).trim().slice(0, 1200);
      }
      if (body.nextFollowUpAt !== undefined) {
        reqItem.nextFollowUpAt = String(body.nextFollowUpAt).trim();
      }

      reqItem.updatedAt = nowIso;
      return { state: sanitizeStoreForClient(store, session) };
    });

    return sendJson(response, 200, updatedState);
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

      if(body.requestId&&!store.requests.some(r=>r.id===body.requestId&&r.customerId===cust.id))deny('درخواست برای این مشتری ثبت نشده است.',400);
      const linkedReq =
        store.requests.find((r) => r.id === body.requestId && r.customerId===cust.id) ||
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
        repId: hasRolePermission(session.role,'assign_owner') && check.normalized.repId || session.staffId,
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
        if (!['lost','won'].includes(linkedReq.salesStatus) && body.applyStatus && SALES_STATUSES.some((s) => s.id === body.applyStatus) && body.applyStatus !== 'won') {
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
    const body=await readJsonBody(request);
    const permission=['verify','fail'].includes(body.action)?'verify_payment':'manage_subscriptions';
    if (!hasRolePermission(session.role,permission)) deny();
    const updatedState=await mutateStore(async store=>{
      const sub=store.subscriptions.find(s=>s.id===subMatch[1]);
      if (!sub) deny('اشتراک پیدا نشد.',404);
      if (sub.status==='suspended' && body.action==='apply' && Date.parse(sub.endsAt)>Date.now())
        deny('ابتدا تعلیق را بردارید.',409);
      bill(store,sub,body,session.staffId);
      const provisionedPanel=['apply','suspend','resume','cancel'].includes(body.action)
        ? await provisionOrSyncTenantForSubscription(store,sub,session.name,session.staffId) : null;
      store.activities.unshift({
        id: uid('act'),
        customerId: sub.customerId,
        kind: 'subscription',
        title: ({issue:'صدور صورتحساب',verify:'تأیید واریز',fail:'رد پرداخت',apply:'فعال‌سازی دوره',suspend:'تعلیق',resume:'رفع تعلیق',cancel:'لغو اشتراک'})[body.action],
        invoiceId:body.invoiceId || sub.invoices[0]?.id,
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
    const body = await readJsonBody(request, 800*1024);
    const subject = String(body.subject ?? '').trim().slice(0, 180);
    const description = String(body.description ?? '').trim().slice(0, 1500);
    const customerId = String(body.customerId ?? '').trim();
    const priority = SUPPORT_PRIORITIES.some((p) => p.id === body.priority) ? body.priority : 'medium';
    const category = String(body.category || 'پشتیبانی فنی').trim().slice(0, 80);

    if (subject.length < 4 || description.length < 4) {
      return sendJson(response, 400, { error: 'عنوان و شرح تیکت پشتیبانی را کامل وارد کنید.' });
    }

    let notice;
    const updatedState = await mutateStore(async (store) => {
      const cust = store.customers.find((c) => c.id === customerId);
      const nowIso = new Date().toISOString();
      const ticket = {
        id: nextTicketId(store),
        customerId: cust?.id || '',
        centerName: cust?.centerName || String(body.centerName || 'مجموعه ثبت‌نشده').trim().slice(0, 120),
        subject,
        category,
        status: 'new',
        priority,
        assignedTo: session.staffId,
        createdAt: nowIso,
        updatedAt: nowIso,
        messages: [
          {
            id: uid('tm'),
            authorName: session.name, actorId:session.staffId,
            kind: 'reply',
            body: description,
            createdAt: nowIso,
          },
        ],
        isDemo: false,
      };
      await attach(store,ticket,body.attachment);
      store.tickets.unshift(ticket);
      trace(store,session,'ticket',{ticketId:ticket.id,status:ticket.status,assignedTo:ticket.assignedTo});
      notice=[store.customers.find(c=>c.id===ticket.customerId),ticket];
      return sanitizeStoreForClient(store, session);
    });
    if(notice) void notifyReply(...notice).then(results=>{
      if(results.includes(false)) console.warn('Ticket notification gateway failed');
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
        if(!hasRolePermission(session.role,'assign_owner'))deny();
        const assignee=String(body.assignedTo).trim();
        if(assignee&&!store.team.some(m=>m.id===assignee&&m.active!==false&&hasRolePermission(m.role,'manage_tickets')))deny('مسئول پشتیبانی معتبر نیست.',400);
        ticket.assignedTo = assignee;
      }
      ticket.updatedAt = new Date().toISOString();
      trace(store,session,'ticket',{ticketId:ticket.id,status:ticket.status,assignedTo:ticket.assignedTo});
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
    const body = await readJsonBody(request, 800*1024);
    const text = String(body.body ?? '').trim().slice(0, 1500);
    const kind = body.kind === 'internal_note' ? 'internal_note' : 'reply';
    if (text.length < 2) {
      return sendJson(response, 400, { error: 'متن پیام یا یادداشت را وارد کنید.' });
    }
    let notice;
    const updatedState = await mutateStore(async (store) => {
      const ticket = store.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw Object.assign(new Error('تیکت یافت نشد.'), { status: 404 });
      const nowIso = new Date().toISOString();
      if(ticket.status==='closed' && kind==='reply') deny('ابتدا تیکت را باز کنید.',409);
      ticket.messages.push({
        id: uid('tm'),
        authorName: session.name, actorId:session.staffId,
        kind,
        body: text,
        createdAt: nowIso,
      });
      if (kind === 'reply') {
        ticket.status = 'awaiting_customer';
      }
      await attach(store,ticket,body.attachment);
      ticket.updatedAt = nowIso;
      trace(store,session,'message',{ticketId:ticket.id,mode:kind});
      notice=[store.customers.find(c=>c.id===ticket.customerId),ticket];
      return sanitizeStoreForClient(store, session);
    });
    if(notice) void notifyReply(...notice).then(results=>{
      if(results.includes(false)) console.warn('Ticket notification gateway failed');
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
      if (check.normalized.role==='admin' && !check.normalized.password) deny('برای مدیر رمز اختصاصی تعیین کنید.',400);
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

      if (check.normalized.role==='admin' && !check.normalized.password && !member.passwordHash &&
          member.id!==(store.auth.primaryId || 'staff-1')) deny('برای مدیر رمز اختصاصی تعیین کنید.',400);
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
        if (member.role==='admin') deny('برای مدیر رمز جدید تعیین کنید.',400);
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

function buildTenantSessionCookie(token, request, clear = false) {
  const secure = isHttpsRequest(request);
  const parts = [
    `${TENANT_SESSION_COOKIE}=${clear ? '' : encodeURIComponent(token)}`,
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

function principal(t,id) {
  return id === 'owner' ? t : t.members?.find(m=>m.id===id && m.active && roles.includes(m.role));
}
function record(t,username,action,target='') {
  t.history = [{username,action,target,at:new Date().toISOString()},...(t.history || [])].slice(0,250);
}
function liveAccount(t,session) {
  const account = t && session && principal(t,session.memberId);
  return account && account.passwordHash===session.version && (session.memberId==='owner' || account.role===session.role) ? account : null;
}
async function accountApi(request,response,method) {
  const ctx=await getActiveTenantContext(request);
  if (!ctx || ctx.suspended) deny('دوباره وارد شوید.',401);
  const owner=ctx.role==='owner';
  const scoped=x=>x.tenantId===ctx.tenantId && (owner || x.memberId===ctx.memberId) && x.expiresAt>Date.now();
  if (method==='GET') {
    const t=(await readStore()).tenants.find(t=>t.id===ctx.tenantId);
    const actions=await runWithDataDir(ctx.dataDir,()=>readSnapshot(()=>readData('activity.json')));
    return sendJson(response,200,{
      username:ctx.username,role:ctx.role,slug:t.slug,
      members:owner ? (t.members || []).map(({id,username,role,active,lastLoginAt})=>({id,username,role,active,lastLoginAt})) : [],
      sessions:[...tenantSessions.values()].filter(scoped).map(x=>({
        id:x.id,username:x.username,current:x.token===ctx.token,createdAt:x.createdAt,expiresAt:x.expiresAt
      })),
      history:[...actions,...(t.history||[])].filter(x=>owner || x.username===ctx.username).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,250)
    });
  }
  if (method!=='POST' || !verifySameOriginRequest(request)) deny();
  const body=await readJsonBody(request);
  const password=String(body.password || '').trim();
  const action=body.action;
  if (!owner && !['password','revoke'].includes(action)) deny();
  if (action==='password' && !checkTenantAuthRateLimit(request)) deny('کمی بعد تلاش کنید.',429);
  await mutateStore(s=>{
    const t=s.tenants.find(t=>t.id===ctx.tenantId);
    const actor=liveAccount(t,tenantSessions.get(ctx.token));
    if (!actor) deny();
    if (action==='revoke') {
      const session=[...tenantSessions.values()].find(x=>scoped(x) && x.id===body.id);
      if (!session) deny();
      tenantSessions.delete(session.token);
      record(t,ctx.username,action,session.username);
      return;
    }
    t.members ||= [];
    let member;
    if (action==='password') {
      if (!safeEqualStrings(hashPasscode(String(body.current || '').trim(),actor.passwordSalt).hash,actor.passwordHash)) deny('رمز فعلی درست نیست.');
      member=actor;
    } else if (action==='create') {
      const username=normalizeUsername(body.username);
      if (!isValidUsername(username) || [t,...t.members].some(m=>normalizeUsername(m.username)===username)) deny('نام کاربری نامعتبر یا تکراری است.',400);
      member={id:uid('member'),username,active:true};
      t.members.push(member);
    } else if (action==='edit') {
      member=t.members.find(m=>m.id===body.id);
      if (!member) deny('کاربر پیدا نشد.',404);
      if (typeof body.active==='boolean') member.active=body.active;
    } else deny();
    if (action!=='password' && (action==='create'||body.role!==undefined)) {
      if (!roles.includes(body.role)) deny('نقش معتبر نیست.',400);
      member.role=body.role;
    }
    if (password || action!=='edit') {
      if (password.length<10 || password.length>128) deny('رمز باید بین ۱۰ تا ۱۲۸ نویسه باشد.',400);
      const {salt,hash}=hashPasscode(password);
      member.passwordSalt=salt;
      member.passwordHash=hash;
    }
    for (const [token,x] of tenantSessions) {
      if (x.tenantId===t.id && x.memberId===(member===t?'owner':member.id)) tenantSessions.delete(token);
    }
    record(t,ctx.username,action,member.username);
  });
  return sendJson(response,200,{ok:true});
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

  const store = databaseEnabled ? await sessionStore(sess.tenantId) : await readStore();
  const tenant = (store.tenants || []).find((t) => t.id === sess.tenantId);
  if (!liveAccount(tenant,sess)) {
    tenantSessions.delete(token);
    return null;
  }

  const sub = (store.subscriptions || []).find((s) => s.id === tenant.subscriptionId && s.customerId === tenant.customerId);
  const effectiveStatus = effective(sub);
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

  const dataDir = databaseEnabled ? tenant.id : resolveTenantDirectory(tenant.slug);
  const entitlements = getPlanEntitlements(effectivePlanId);
  return {
    suspended: false,
    token,
    tenantId: tenant.id,
    customerId: tenant.customerId,
    slug: tenant.slug,
    username: sess.username, memberId:sess.memberId, role:sess.role,
    syncKey: createHmac('sha256',sess.version).update(JSON.stringify([tenant.id,sess.memberId,sess.role])).digest('hex'),
    holders:[tenant.username,...(tenant.members||[]).filter(m=>m.active&&['manager','cashier'].includes(m.role)).map(m=>m.username)],
    centerName: cust?.centerName || tenant.centerName,
    city: cust?.city || tenant.city || '',
    logoDataUrl,
    planId: effectivePlanId,
    planLabel: entitlements.label,
    entitlements: entitlements.features,
    status: effectiveStatus, endsAt:sub.endsAt,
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
  const sub = (store.subscriptions || []).find((s) => s.id === tenant.subscriptionId && s.customerId === tenant.customerId);
  const cust = (store.customers || []).find((c) => c.id === tenant.customerId);
  const planId = normalizeTenantPlanId(sub?.planId || tenant.planId);
  const status = effective(sub);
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

  if (pathname==='/api/tenant/billing' && method==='GET') {
    const ctx=await getActiveTenantContext(request);
    if (!ctx || ctx.suspended || ctx.role!=='owner') deny();
    const store=await readStore();
    const t=store.tenants.find(x=>x.id===ctx.tenantId);
    const sub=store.subscriptions.find(x=>x.id===t.subscriptionId && x.customerId===t.customerId);
    return sendJson(response,200,{endsAt:sub.endsAt,invoices:(sub.invoices||[]).map(
      ({id,amount,days,planId,state,createdAt,reference,until})=>({id,amount,days,planId,state,createdAt,reference,until}))});
  }
  if (pathname === '/api/tenant/access') return accountApi(request,response,method);
  if (pathname.startsWith('/api/tenant/tickets')) {
    const ctx=await getActiveTenantContext(request);
    if (ctx && !['owner','manager'].includes(ctx.role)) deny();
    if(!ctx || ctx.suspended) deny('ورود به پنل لازم است.',401);
    if(method==='GET' && pathname.startsWith('/api/tenant/tickets/files/'))
      return downloadFile(response,pathname.split('/').at(-1),ctx);
    if(method==='POST' && pathname==='/api/tenant/tickets/read'){
      const {id,messageId}=await readJsonBody(request);
      await mutateStore(store=>{
        const ticket=store.tickets.find(t=>t.id===id && t.customerId===ctx.customerId);
        if(!ticket) deny('تیکت پیدا نشد.',404);
        const last=ticket.messages.findLast(m=>m.kind!=='internal_note');
        if(last?.kind==='reply' && last.id===messageId) ticket.readReply=messageId;
      });
      return sendJson(response,200,{ok:true});
    }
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
        username: ctx.username, role:ctx.role,
        holders:['manager','cashier','owner'].includes(ctx.role)?ctx.holders:[],
        pages:['register','index','console','buffet','Debtors','acounts','invoice','income','tournaments','access'].filter(x=>allowed(ctx.role,x+'.html')),
        centerName: ctx.centerName,
        city: ctx.city,
        logoDataUrl: ctx.logoDataUrl,
        planId: ctx.planId,
        planLabel: ctx.planLabel,
        entitlements: ctx.entitlements,
        status: ctx.status, endsAt:ctx.endsAt,
        panelUrl: ctx.panelUrl,
      },
    });
  }

  if (pathname === '/api/tenant/login' && method === 'POST') {
    if (!verifySameOriginRequest(request)) {
      return sendJson(response, 403, { error: 'درخواست ورود از مبدا غیرمجاز مسدود شد.' });
    }
    if (!checkTenantAuthRateLimit(request)) {
      return sendJson(response, 429, { error: 'تعداد تلاش‌های ورود بیش از حد مجاز است. چند دقیقه دیگر تلاش کنید.' });
    }

    const body = await readJsonBody(request);
    const username = normalizeUsername(body.username);
    const password = String(body.password ?? '').trim();
    const expectedSlug = String(body.slug ?? '').trim().toLowerCase();

    if (!username || !password) {
      return sendJson(response, 400, { error: 'نام کاربری و رمز عبور الزامی است.' });
    }

    const store = await readStore();
    const venue = expectedSlug && store.tenants.find(t=>t.slug===expectedSlug);
    const member = venue && venue.members?.find(m=>m.username===username);
    const tenant = member ? venue : store.tenants.find(t=>normalizeUsername(t.username)===username);
    const account = member || tenant;
    const memberId = member ? member.id : 'owner';
    const role = member ? member.role : 'owner';

    // Constant-time verification even when user does not exist
    const candidateHash = scryptSync(
      password,
      account?.passwordSalt || DUMMY_SCRYPT_SALT,
      64
    ).toString('hex');
    const targetHash = account?.passwordHash || DUMMY_SCRYPT_HASH;
    const matched =
      Boolean(tenant && principal(tenant,memberId)) &&
      candidateHash.length === targetHash.length &&
      timingSafeEqual(Buffer.from(candidateHash, 'hex'), Buffer.from(targetHash, 'hex'));

    if (!matched) {
      return sendJson(response, 401, { error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }

    if (expectedSlug && tenant.slug !== expectedSlug) {
      return sendJson(response, 403, { error: 'این نام کاربری مربوط به پنل اختصاصی انتخاب‌شده نیست.' });
    }

    const sub = (store.subscriptions || []).find((s) => s.id === tenant.subscriptionId && s.customerId === tenant.customerId);
    const effectiveStatus = effective(sub);
    if (!isTenantSubscriptionActive(effectiveStatus)) {
      return sendJson(response, 403, {
        error: 'اشتراک این گیم‌نت در حال حاضر غیرفعال یا معلق است. برای فعال‌سازی مجدد با تیم پشتیبانی تماس بگیرید.',
      });
    }

    await initializeTenantWorkspaceFiles(tenant.slug);
    await mutateStore((s) => {
      const target = (s.tenants || []).find((t) => t.id === tenant.id);
      if (!liveAccount(target,{memberId,role,version:account.passwordHash})) deny();
      principal(target,memberId).lastLoginAt = new Date().toISOString();
      record(target,username,'login');
    });

    const token = randomBytes(32).toString('hex');
    tenantSessions.set(token, {
      token, username, memberId, role, version:account.passwordHash, id:uid("session"), createdAt:Date.now(),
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
        username,role,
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
      .filter((t) => !t.isDemo && t.customerId === ctx.customerId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((t) => sanitizeTicketForCustomer(t));

    const unreadRepliesCount = myTickets.filter((t) => t.hasUnreadSupportReply).length;
    const openCount = myTickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length;

    return sendJson(response, 200, {
      notices:(store.notices||[]).filter(n=>!n.retired),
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
    const body = await readJsonBody(request, 800*1024);
    const check = validateTenantTicketInput(body);
    if (!check.ok) {
      const firstError = Object.values(check.errors)[0] || 'اطلاعات تیکت پشتیبانی کامل نیست.';
      return sendJson(response, 400, { error: firstError, errors: check.errors });
    }

    const createdTicket = await mutateStore(async (store) => {
      store.tickets ||= [];
      store.activities ||= [];
      const nowIso = new Date().toISOString();
      const defaultSupportRep =
        (store.team || []).find((m) => m.active !== false && m.passwordHash && m.role === 'support_rep')?.id || '';
      const ticket = {
        id: nextTicketId(store),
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
      await attach(store,ticket,body.attachment);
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
    const body = await readJsonBody(request, 800*1024);
    const check = validateTenantReplyInput(body);
    if (!check.ok) {
      const firstError = Object.values(check.errors)[0] || 'متن پیام را وارد کنید.';
      return sendJson(response, 400, { error: firstError, errors: check.errors });
    }

    const updatedTicket = await mutateStore(async (store) => {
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
      await attach(store,ticket,body.attachment);
      ticket.updatedAt = nowIso;
      return sanitizeTicketForCustomer(ticket);
    });

    return sendJson(response, 201, { ok: true, ticket: updatedTicket });
  }

  return sendJson(response, 404, { error: 'مسیر API پنل اختصاصی یافت نشد.' });
}


// Retire expired sessions and idle rate-limit keys even when clients never return.
setInterval(()=>{
  const now=Date.now();
  for (const map of [sessions,tenantSessions,pending]) {
    for (const [key,value] of map) if ((value.expiresAt ?? value.until)<=now) map.delete(key);
  }
  for(const map of [publicRateHits,authRateHits,tenantAuthRateHits,tenantTicketRateHits]){
    for (const [key,hits] of map) if (!hits.length || hits.at(-1)<now-AUTH_RATE_LIMIT_WINDOW_MS) map.delete(key);
  }
},60000).unref();
