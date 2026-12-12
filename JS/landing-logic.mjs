/**
 * Pure domain logic for the standalone مترو گیم Cinematic SaaS Landing Page (/landing).
 * Zero DOM dependencies — 100% unit-testable via node:test.
 */

export const HERO_PREVIEW_TABS = Object.freeze([
  {
    id: 'overview',
    label: 'پیشخوان مدیریت',
    route: 'app.metrogame.ir / dashboard',
    caption: 'نمای یکپارچه وضعیت سالن، میزهای فعال و شاخص‌های روزانه',
    darkSrc: 'assets/images/landing/preview-overview-dark.jpg',
    lightSrc: 'assets/images/landing/preview-overview-light.jpg',
    alt: 'پیش‌نمایش پیشخوان اصلی پنل مدیریت گیم‌نت مترو گیم',
  },
  {
    id: 'tables',
    label: 'میزها و تایمر زنده',
    route: 'app.metrogame.ir / tables',
    caption: 'کنترل لحظه‌ای زمان‌سنج ایستگاه‌ها، وضعیت پرداخت و سفارش بوفه',
    darkSrc: 'assets/images/landing/preview-tables-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tables-light.jpg',
    alt: 'پیش‌نمایش مدیریت میزها و تایمر زنده مترو گیم',
  },
  {
    id: 'studio3d',
    label: 'طراحی سه‌بعدی سالن',
    route: 'app.metrogame.ir / gamenet-3d',
    caption: 'چیدمان تعاملی نقشه سه‌بعدی سالن همراه با تایمر زنده بالای هر ایستگاه',
    darkSrc: 'assets/images/landing/preview-3d-dark.jpg',
    lightSrc: 'assets/images/landing/preview-3d-light.jpg',
    alt: 'پیش‌نمایش طراح سه‌بعدی سالن گیم‌نت من در مترو گیم',
  },
  {
    id: 'tournaments',
    label: 'شبکه تورنومنت',
    route: 'app.metrogame.ir / tournaments',
    caption: 'برگزاری مسابقات داخلی، ارسال چالش مستقیم و جدول رتبه‌بندی گیم‌نت‌ها',
    darkSrc: 'assets/images/landing/preview-tournaments-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tournaments-light.jpg',
    alt: 'پیش‌نمایش بخش تورنومنت و رتبه‌بندی گیم‌نت‌ها در مترو گیم',
  },
]);

export const FEATURE_STORY_CHAPTERS = Object.freeze([
  {
    id: 'stations',
    index: '۰۱',
    title: 'مدیریت ایستگاه‌های بازی',
    shortLabel: 'ایستگاه‌ها و تایمر',
    route: 'app.metrogame.ir / tables',
    summary:
      'تمامی ایستگاه‌های سالن با تایمر زنده، محاسبه خودکار هزینه بر اساس مدت بازی و تفکیک وضعیت آزاد یا اشغال در یک صفحه مدیریت می‌شوند.',
    highlights: [
      'شروع، توقف، جابه‌جایی میز و تسویه سریع بدون خطای انسانی',
      'هشدار پایان زمان و نمایش دقیق زمان سپری‌شده هر سشن',
      'همگام‌سازی لحظه‌ای ایستگاه‌ها با نقشه سه‌بعدی سالن',
    ],
    calloutTitle: 'کنترل لحظه‌ای سشن‌ها',
    calloutMeta: 'تایمر دقیق · محاسبه خودکار تعرفه · تفکیک وضعیت میزها',
    darkSrc: 'assets/images/landing/preview-tables-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tables-light.jpg',
    alt: 'صفحه مدیریت ایستگاه‌های بازی و تایمر زنده در مترو گیم',
  },
  {
    id: 'consoles',
    index: '۰۲',
    title: 'مدیریت PS4 و PS5',
    shortLabel: 'PS4 و PS5',
    route: 'app.metrogame.ir / consoles',
    summary:
      'تعریف تعرفه مستقل برای هر نسل کنسول و تعداد دسته‌های فعال تا هزینه بازی‌های تک‌نفره، دونفره و چهارنفره دقیقاً مطابق نرخ مجموعه محاسبه شود.',
    highlights: [
      'تعرفه‌گذاری جداگانه برای PlayStation 4، PlayStation 5 و دسته‌های اضافه',
      'تغییر تعداد دسته در میانه بازی بدون نیاز به بستن فاکتور',
      'مدیریت کامل لیست کنسول‌ها و وضعیت آماده‌به‌کار هر دستگاه',
    ],
    calloutTitle: 'تعرفه‌گذاری هوشمند کنسول‌ها',
    calloutMeta: 'PS4 · PS5 · محاسبه دقیق بر اساس تعداد دسته',
    darkSrc: 'assets/images/landing/preview-console-dark.jpg',
    lightSrc: 'assets/images/landing/preview-console-light.jpg',
    alt: 'بخش مدیریت کنسول‌های PS4 و PS5 و تعرفه‌ها در مترو گیم',
  },
  {
    id: 'pc',
    index: '۰۳',
    title: 'مدیریت سیستم‌های PC',
    shortLabel: 'سیستم‌های PC',
    route: 'app.metrogame.ir / dashboard',
    summary:
      'ایستگاه‌های کامپیوتر و اتاق‌های VIP را با نرخ ساعتی اختصاصی، پیشخوان نظارتی یکپارچه و اتصال مستقیم به حساب اعتباری مشتریان ثابت کنترل کنید.',
    highlights: [
      'پایش هم‌زمان تمامی سیستم‌های فعال از پیست زنده پیشخوان',
      'پشتیبانی از نرخ‌های عادی، نیم‌بها یا اتاق‌های اختصاصی VIP',
      'کسر خودکار هزینه بازی از شارژ حساب مشتریان عضو باشگاه',
    ],
    calloutTitle: 'نظارت یکپارچه بر ایستگاه‌های PC',
    calloutMeta: 'نمای زنده پیشخوان · نرخ اختصاصی · اتصال به کیف پول مشتری',
    darkSrc: 'assets/images/landing/preview-overview-dark.jpg',
    lightSrc: 'assets/images/landing/preview-overview-light.jpg',
    alt: 'نمای پیشخوان و مدیریت سیستم‌های PC در مترو گیم',
  },
  {
    id: 'physical',
    index: '۰۴',
    title: 'بیلیارد و فوتبال‌دستی',
    shortLabel: 'بیلیارد و فوتبال‌دستی',
    route: 'app.metrogame.ir / gamenet-3d',
    summary:
      'مجموعه‌های تفریحی تنها به کنسول محدود نیستند؛ میزهای بیلیارد، اسنوکر و فوتبال‌دستی را هم در تایمر سالن و هم در طراح سه‌بعدی مدیریت کنید.',
    highlights: [
      'چیدمان واقعی میزهای بیلیارد و فوتبال‌دستی در نقشه سه‌بعدی سالن',
      'ثبت زمان‌بندی دقیق سشن و تفکیک درآمد بخش‌های فیزیکی',
      'پشتیبانی کامل از برگزاری مسابقات بیلیارد و فوتبال‌دستی در شبکه تورنومنت',
    ],
    calloutTitle: 'چیدمان سه‌بعدی و میزهای تفریحی',
    calloutMeta: 'بیلیارد · فوتبال‌دستی · همگام با مدیریت میزها',
    darkSrc: 'assets/images/landing/preview-3d-dark.jpg',
    lightSrc: 'assets/images/landing/preview-3d-light.jpg',
    alt: 'بخش طراحی سه‌بعدی سالن شامل میزهای بیلیارد و فوتبال‌دستی در مترو گیم',
  },
  {
    id: 'buffet',
    index: '۰۵',
    title: 'مدیریت بوفه و سفارشات',
    shortLabel: 'بوفه و سفارشات',
    route: 'app.metrogame.ir / buffet',
    summary:
      'فروش نوشیدنی و خوراکی‌های بوفه را با ثبت سریع روی فاکتور همان میز یا به‌صورت فروش مستقیم مدیریت کنید تا هیچ سفارشی از قلم نیفتد.',
    highlights: [
      'تعریف منوی کامل بوفه با قیمت به‌روز و مدیریت موجودی کالاها',
      'افزودن فوری سفارشات به فاکتور میز فعال در یک کلیک',
      'تفکیک شفاف درآمد بوفه از درآمد بازی‌ها در گزارش پایان روز',
    ],
    calloutTitle: 'بوفه متصل به فاکتور میزها',
    calloutMeta: 'ثبت سریع سفارش · مدیریت اقلام · تسویه یکپارچه',
    darkSrc: 'assets/images/landing/preview-buffet-dark.jpg',
    lightSrc: 'assets/images/landing/preview-buffet-light.jpg',
    alt: 'صفحه مدیریت بوفه و ثبت سفارشات در مترو گیم',
  },
  {
    id: 'finance',
    index: '۰۶',
    title: 'مشتریان و گزارش‌های مالی',
    shortLabel: 'مشتریان و مالی',
    route: 'app.metrogame.ir / income',
    summary:
      'باشگاه مشتریان، شارژ اعتباری، لیست بدهکاران و گزارش درآمد روزانه و ماهانه به تفکیک روش پرداخت با دقت کامل در اختیار مدیر مجموعه است.',
    highlights: [
      'تفکیک پرداخت‌های نقدی، کارت‌خوان، اعتباری و مانده بدهکاران',
      'باشگاه مشتریان با تخفیف خودکار پس از ساعات بازی ثبت‌شده',
      'حسابرسی سریع پایان شیفت بدون نیاز به دفترچه یا فایل‌های پراکنده',
    ],
    calloutTitle: 'شفافیت کامل مالی و باشگاه مشتریان',
    calloutMeta: 'گزارش درآمد · بدهکاران · شارژ اعتباری مشتریان',
    darkSrc: 'assets/images/landing/preview-finance-dark.jpg',
    lightSrc: 'assets/images/landing/preview-finance-light.jpg',
    alt: 'صفحه گزارش‌های مالی و مدیریت مشتریان در مترو گیم',
  },
]);

export const TOURNAMENT_DISCIPLINES = Object.freeze([
  {
    id: 'video',
    label: 'بازی‌های ویدیویی',
    subtitle: 'EA Sports FC · Counter-Strike 2 · Tekken · Valorant',
    formatLabel: 'تورنومنت بین گیم‌نت‌ها · تیمی ۵ نفره',
    matchMode: 'آنلاین / حضوری با داوری مدیران',
    prizeSummary: 'جایزه توافقی: شارژ VIP و ساعت بازی رایگان',
    clubA: {
      name: 'مترو گیم',
      city: 'تهران',
      monogram: 'MG',
      roster: 'تیم منتخب پنج‌نفره · رتبه ۱ جدول',
      record: '۲۴ برد · ۵ باخت',
    },
    clubB: {
      name: 'Nexus Arena',
      city: 'اصفهان',
      monogram: 'NA',
      roster: 'تیم اول مجموعه · رتبه ۲ جدول',
      record: '۲۱ برد · ۷ باخت',
    },
    bracket: {
      semi1: { a: 'مترو گیم', b: 'Vortex Club', scoreA: '۲', scoreB: '۰', winner: 'a' },
      semi2: { a: 'Nexus Arena', b: 'Pixel Hub', scoreA: '۲', scoreB: '۱', winner: 'a' },
      final: { a: 'مترو گیم', b: 'Nexus Arena', status: 'چالش نهایی · آماده برگزاری' },
    },
    leaderboard: [
      { rank: 1, club: 'مترو گیم', points: '۱,۴۸۰', wins: '۲۴', losses: '۵', winRate: '۸۳٪', trend: 'up' },
      { rank: 2, club: 'Nexus Arena', points: '۱,۳۱۰', wins: '۲۱', losses: '۷', winRate: '۷۵٪', trend: 'up' },
      { rank: 3, club: 'Vortex Club', points: '۱,۱۹۰', wins: '۱۸', losses: '۸', winRate: '۶۹٪', trend: 'same' },
      { rank: 4, club: 'Pixel Hub', points: '۹۸۰', wins: '۱۵', losses: '۱۰', winRate: '۶۰٪', trend: 'down' },
    ],
  },
  {
    id: 'billiards',
    label: 'بیلیارد',
    subtitle: 'ایت‌بال · ناین‌بال · اسنوکر تیمی و انفرادی',
    formatLabel: 'چالش مستقیم حضوری · میز استاندارد',
    matchMode: 'میزبانی توافقی میان دو باشگاه',
    prizeSummary: 'جایزه توافقی: کاپ رقابت و اشتراک ویژه سالن',
    clubA: {
      name: 'مترو گیم',
      city: 'تهران',
      monogram: 'MG',
      roster: 'نماینده برتر ایت‌بال · رتبه ۱ بیلیارد',
      record: '۱۶ برد · ۳ باخت',
    },
    clubB: {
      name: 'Crown Billiards',
      city: 'شیراز',
      monogram: 'CB',
      roster: 'قهرمان داخلی باشگاه · رتبه ۲ بیلیارد',
      record: '۱۴ برد · ۵ باخت',
    },
    bracket: {
      semi1: { a: 'مترو گیم', b: 'Royal Cue', scoreA: '۵', scoreB: '۲', winner: 'a' },
      semi2: { a: 'Crown Billiards', b: 'Metro Lounge', scoreA: '۵', scoreB: '۴', winner: 'a' },
      final: { a: 'مترو گیم', b: 'Crown Billiards', status: 'میزبانی تأییدشده · توافق جایزه' },
    },
    leaderboard: [
      { rank: 1, club: 'مترو گیم', points: '۹۴۰', wins: '۱۶', losses: '۳', winRate: '۸۴٪', trend: 'up' },
      { rank: 2, club: 'Crown Billiards', points: '۸۶۰', wins: '۱۴', losses: '۵', winRate: '۷۴٪', trend: 'same' },
      { rank: 3, club: 'Royal Cue', points: '۷۷۰', wins: '۱۲', losses: '۶', winRate: '۶۷٪', trend: 'up' },
      { rank: 4, club: 'Metro Lounge', points: '۶۴۰', wins: '۱۰', losses: '۸', winRate: '۵۶٪', trend: 'down' },
    ],
  },
  {
    id: 'foosball',
    label: 'فوتبال‌دستی',
    subtitle: 'رقابت دونفره حرفه‌ای · مسابقات انفرادی و حذفی',
    formatLabel: 'لیگ چالش مستقیم · تیم دونفره',
    matchMode: 'حضوری در باشگاه میزبان',
    prizeSummary: 'جایزه توافقی: کارت هدیه و بسته تجهیزات',
    clubA: {
      name: 'مترو گیم',
      city: 'تهران',
      monogram: 'MG',
      roster: 'زوج قهرمان داخلی · رتبه ۱ فوتبال‌دستی',
      record: '۱۳ برد · ۲ باخت',
    },
    clubB: {
      name: 'Pulse Club',
      city: 'مشهد',
      monogram: 'PC',
      roster: 'تیم منتخب باشگاه · رتبه ۲ فوتبال‌دستی',
      record: '۱۱ برد · ۴ باخت',
    },
    bracket: {
      semi1: { a: 'مترو گیم', b: 'Orbit Play', scoreA: '۳', scoreB: '۱', winner: 'a' },
      semi2: { a: 'Pulse Club', b: 'Arena Plus', scoreA: '۳', scoreB: '۲', winner: 'a' },
      final: { a: 'مترو گیم', b: 'Pulse Club', status: 'فینال چالش مستقیم · ثبت نتیجه' },
    },
    leaderboard: [
      { rank: 1, club: 'مترو گیم', points: '۷۸۰', wins: '۱۳', losses: '۲', winRate: '۸۷٪', trend: 'up' },
      { rank: 2, club: 'Pulse Club', points: '۶۹۰', wins: '۱۱', losses: '۴', winRate: '۷۳٪', trend: 'up' },
      { rank: 3, club: 'Orbit Play', points: '۵۹۰', wins: '۹', losses: '۶', winRate: '۶۰٪', trend: 'same' },
      { rank: 4, club: 'Arena Plus', points: '۵۱۰', wins: '۸', losses: '۷', winRate: '۵۳٪', trend: 'down' },
    ],
  },
]);

export const SUBSCRIPTION_TIERS = Object.freeze([
  {
    id: 'standard',
    persianName: 'عادی',
    subtitle: 'شروع منظم عملیات سالن',
    featured: false,
    pricePlaceholder: 'تعرفه: قابل تنظیم (پس از مشاوره)',
    termPlaceholder: 'دوره اشتراک: قابل تنظیم',
    summary: 'پایه‌ای دقیق برای مدیریت میزها، زمان‌سنج کنسول‌ها و حسابرسی روزانه بدون پیچیدگی.',
    ctaLabel: 'درخواست مشاوره پلن عادی',
    highlights: [
      { label: 'مدیریت ایستگاه‌های PS4، PS5 و PC با تایمر زنده', included: true },
      { label: 'ثبت فروش بوفه و اتصال مستقیم به فاکتور میز', included: true },
      { label: 'ثبت مشتریان، لیست بدهکاران و گزارش درآمد روزانه', included: true },
      { label: 'طراح سه‌بعدی سالن و شبکه تورنومنت بین گیم‌نت‌ها', included: false },
    ],
  },
  {
    id: 'silver',
    persianName: 'نقره‌ای',
    subtitle: 'رشد و وفادارسازی مشتریان',
    featured: false,
    pricePlaceholder: 'تعرفه: قابل تنظیم (پس از مشاوره)',
    termPlaceholder: 'دوره اشتراک: قابل تنظیم',
    summary: 'مناسب برای مجموعه‌های فعال که علاوه بر کنترل سالن، روی بازگشت مشتریان تمرکز دارند.',
    ctaLabel: 'درخواست مشاوره پلن نقره‌ای',
    highlights: [
      { label: 'تمامی امکانات پلن عادی با مدیریت کامل بوفه و مالی', included: true },
      { label: 'باشگاه مشتریان، شارژ اعتباری و تخفیف خودکار ساعات بازی', included: true },
      { label: 'برگزاری تورنومنت‌های داخلی برای مشتریان مجموعه', included: true },
      { label: 'چالش مستقیم بین گیم‌نت‌ها و جدول رتبه‌بندی شبکه', included: false },
    ],
  },
  {
    id: 'gold',
    persianName: 'طلایی',
    subtitle: 'مدیریت حرفه‌ای و چیدمان سه‌بعدی',
    featured: false,
    pricePlaceholder: 'تعرفه: قابل تنظیم (پس از مشاوره)',
    termPlaceholder: 'دوره اشتراک: قابل تنظیم',
    summary: 'برای گیم‌نت‌های پیشرفته که کنترل بصری سه‌بعدی، بیلیارد و گزارش‌گیری دقیق می‌خواهند.',
    ctaLabel: 'درخواست مشاوره پلن طلایی',
    highlights: [
      { label: 'تمامی امکانات پلن نقره‌ای و باشگاه مشتریان کامل', included: true },
      { label: 'طراح سه‌بعدی سالن با همگام‌سازی خودکار میزها و بیلیارد', included: true },
      { label: 'انتشار فراخوان رقابت و حضور در تورنومنت‌های شبکه', included: true },
      { label: 'پیکربندی اختصاصی شعب و پشتیبانی سفارشی اولویت‌دار', included: false },
    ],
  },
  {
    id: 'ultimate',
    persianName: 'ویژه',
    subtitle: 'نسخه کامل و پرچم‌دار پلتفرم',
    featured: true,
    pricePlaceholder: 'تعرفه: پیکربندی اختصاصی',
    termPlaceholder: 'دوره اشتراک: قابل تنظیم',
    summary: 'کامل‌ترین تجربه مترو گیم شامل شبکه کامل تورنومنت، چالش مستقیم، رتبه‌بندی و امکانات اختصاصی.',
    ctaLabel: 'شروع مشاوره پلن ویژه',
    highlights: [
      { label: 'دسترسی کامل به تمامی ابزارهای مدیریت سالن، بوفه و مالی', included: true },
      { label: 'طراح سه‌بعدی پیشرفته با شخصی‌سازی کامل دکور و تجهیزات', included: true },
      { label: 'شبکه کامل تورنومنت، چالش مستقیم، توافق جایزه و رتبه‌بندی', included: true },
      { label: 'پیکربندی اختصاصی متناسب با ساختار مجموعه و پشتیبانی ویژه', included: true },
    ],
  },
]);

export const COMPARISON_ROWS = Object.freeze([
  {
    id: 'stations-timers',
    category: 'operations',
    label: 'مدیریت ایستگاه‌های بازی و تایمر زنده',
    note: 'PS4، PS5، سیستم‌های PC، بیلیارد و فوتبال‌دستی',
    tiers: { standard: 'included', silver: 'included', gold: 'included', ultimate: 'included' },
  },
  {
    id: 'console-tariffs',
    category: 'operations',
    label: 'تعرفه‌گذاری مستقل بر اساس نسل کنسول و تعداد دسته',
    note: 'محاسبه خودکار تغییر دسته در میانه سشن',
    tiers: { standard: 'included', silver: 'included', gold: 'included', ultimate: 'included' },
  },
  {
    id: 'buffet-sync',
    category: 'finance',
    label: 'مدیریت بوفه، موجودی و اتصال سفارش به فاکتور میز',
    note: 'تفکیک فروش بوفه از هزینه بازی در تسویه',
    tiers: { standard: 'included', silver: 'included', gold: 'included', ultimate: 'included' },
  },
  {
    id: 'loyalty-wallet',
    category: 'finance',
    label: 'باشگاه مشتریان، شارژ اعتباری و تخفیف خودکار',
    note: 'حفظ مشتریان ثابت و پیگیری سابقه بازی',
    tiers: { standard: 'excluded', silver: 'included', gold: 'included', ultimate: 'included' },
  },
  {
    id: 'financial-analytics',
    category: 'finance',
    label: 'گزارش‌های مالی، تفکیک روش پرداخت و مدیریت بدهکاران',
    note: 'نقدی، کارت‌خوان، اعتباری و حسابرسی روزانه',
    tiers: { standard: 'included', silver: 'included', gold: 'included', ultimate: 'included' },
  },
  {
    id: 'studio-3d',
    category: 'network',
    label: 'طراح سه‌بعدی سالن و همگام‌سازی خودکار میزها',
    note: 'چیدمان بصری کنسول‌ها، PC، بیلیارد و دکوراسیون',
    tiers: { standard: 'excluded', silver: 'excluded', gold: 'included', ultimate: 'included' },
  },
  {
    id: 'internal-tournaments',
    category: 'network',
    label: 'برگزاری تورنومنت‌های داخلی و انتخاب تیم منتخب',
    note: 'بازی‌های ویدیویی، بیلیارد و فوتبال‌دستی',
    tiers: { standard: 'excluded', silver: 'included', gold: 'included', ultimate: 'included' },
  },
  {
    id: 'direct-challenges',
    category: 'network',
    label: 'شبکه رقابت بین گیم‌نت‌ها، چالش مستقیم و رتبه‌بندی',
    note: 'فراخوان عمومی، توافق جایزه و جدول امتیازات',
    tiers: { standard: 'excluded', silver: 'excluded', gold: 'included', ultimate: 'included' },
  },
  {
    id: 'custom-deployment',
    category: 'network',
    label: 'پیکربندی اختصاصی مجموعه و پشتیبانی اولویت‌دار',
    note: 'متناسب با نیازهای مجموعه‌های بزرگ (قابل توافق)',
    tiers: { standard: 'excluded', silver: 'excluded', gold: 'excluded', ultimate: 'included' },
  },
]);

/**
 * Normalizes persisted theme string to strictly 'dark' or 'light'.
 */
export function resolveLandingTheme(rawTheme) {
  return rawTheme === 'light' ? 'light' : 'dark';
}

/**
 * Resolves the appropriate product preview image path for a given hero tab and theme.
 */
export function getPreviewSrc(tabId, theme = 'dark') {
  const normalizedTheme = resolveLandingTheme(theme);
  const tab = HERO_PREVIEW_TABS.find((t) => t.id === tabId) || HERO_PREVIEW_TABS[0];
  return normalizedTheme === 'light' ? tab.lightSrc : tab.darkSrc;
}

/**
 * Resolves an interactive feature chapter object by id.
 */
export function getFeatureChapter(chapterId) {
  return FEATURE_STORY_CHAPTERS.find((c) => c.id === chapterId) || FEATURE_STORY_CHAPTERS[0];
}

/**
 * Resolves a tournament discipline dataset by id.
 */
export function getTournamentDiscipline(disciplineId) {
  return TOURNAMENT_DISCIPLINES.find((d) => d.id === disciplineId) || TOURNAMENT_DISCIPLINES[0];
}

/**
 * Filters comparison rows by category ('all' | 'operations' | 'finance' | 'network').
 */
export function getComparisonRows(category = 'all') {
  if (!category || category === 'all') return COMPARISON_ROWS;
  return COMPARISON_ROWS.filter((row) => row.category === category);
}

export const PINNED_STORY_STAGES = Object.freeze([
  {
    id: 'stations',
    stepNumber: '۰۱',
    kicker: 'مرحله اول · کنترل سالن و دستگاه‌ها',
    title: 'مدیریت زنده ایستگاه‌ها، کنسول‌ها و میزهای سالن',
    description:
      'تمامی کنسول‌های PS4 و PS5، سیستم‌های PC، میزهای بیلیارد و فوتبال‌دستی را با تایمر دقیق، تغییر تعداد دسته در میانه بازی و محاسبه خودکار هزینه کنترل کنید.',
    metrics: [
      'ثبت و کنترل لحظه‌ای وضعیت هر میز و کنسول',
      'محاسبه هوشمند نرخ بر اساس نسل دستگاه و تعداد دسته',
      'همگام‌سازی کامل ایستگاه‌ها با نقشه سه‌بعدی سالن',
    ],
    route: 'app.metrogame.ir / tables',
    focusLabel: 'پایش زنده تایمرها و وضعیت ایستگاه‌ها',
    focusBox: { x: 10, y: 20, w: 66, h: 46 },
    focalOrigin: '52% 34%',
    darkSrc: 'assets/images/landing/preview-tables-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tables-light.jpg',
    alt: 'مرحله اول: مدیریت ایستگاه‌ها و کنسول‌ها در مترو گیم',
  },
  {
    id: 'buffet',
    stepNumber: '۰۲',
    kicker: 'مرحله دوم · فروش بوفه یکپارچه',
    title: 'مدیریت بوفه و اتصال فوری سفارش به فاکتور میز',
    description:
      'منوی نوشیدنی‌ها و خوراکی‌های مجموعه را تعریف کنید و سفارش هر بازیکن را با یک کلیک روی فاکتور همان میز یا به‌صورت فروش مستقیم ثبت نمایید.',
    metrics: [
      'ثبت سریع اقلام بوفه بدون نیاز به فاکتور جداگانه',
      'کنترل موجودی کالاها و قیمت‌گذاری منعطف در هر لحظه',
      'تفکیک خودکار درآمد بوفه از هزینه بازی در تسویه نهایی',
    ],
    route: 'app.metrogame.ir / buffet',
    focusLabel: 'منوی بوفه و ثبت سریع سفارش روی میزها',
    focusBox: { x: 14, y: 24, w: 62, h: 48 },
    focalOrigin: '48% 42%',
    darkSrc: 'assets/images/landing/preview-buffet-dark.jpg',
    lightSrc: 'assets/images/landing/preview-buffet-light.jpg',
    alt: 'مرحله دوم: مدیریت بوفه و محصولات در مترو گیم',
  },
  {
    id: 'finance',
    stepNumber: '۰۳',
    kicker: 'مرحله سوم · باشگاه مشتریان و شفافیت مالی',
    title: 'مدیریت مشتریان، بدهکاران و گزارش‌های مالی دقیق',
    description:
      'باشگاه مشتریان با تخفیف خودکار، شارژ حساب اعتباری، لیست بدهکاران و گزارش شفاف درآمد روزانه و ماهانه را بدون خطا در پایان هر شیفت بررسی کنید.',
    metrics: [
      'تفکیک کامل پرداخت نقدی، کارت‌خوان و اعتبار مشتریان',
      'پیگیری شفاف بدهکاران و تسویه جزئی یا کامل در چند ثانیه',
      'نمودارها و گزارش‌های دقیق برای تصمیم‌گیری مالی مدیر',
    ],
    route: 'app.metrogame.ir / income',
    focusLabel: 'تحلیل درآمد، تفکیک پرداخت‌ها و باشگاه مشتریان',
    focusBox: { x: 12, y: 18, w: 68, h: 50 },
    focalOrigin: '50% 36%',
    darkSrc: 'assets/images/landing/preview-finance-dark.jpg',
    lightSrc: 'assets/images/landing/preview-finance-light.jpg',
    alt: 'مرحله سوم: مدیریت مشتریان و گزارش‌های مالی در مترو گیم',
  },
  {
    id: 'tournaments',
    stepNumber: '۰۴',
    kicker: 'مرحله چهارم · شبکه رقابت بین گیم‌نت‌ها',
    title: 'برگزاری تورنومنت، چالش مستقیم و رتبه‌بندی باشگاه‌ها',
    description:
      'فراتر از مدیریت داخلی، مسابقات رسمی مجموعه را برگزار کنید، برای گیم‌نت‌های دیگر چالش مستقیم بفرستید و جایگاه باشگاه خود را در جدول رتبه‌بندی بالا ببرید.',
    metrics: [
      'فراخوان عمومی و ارسال چالش مستقیم میان مدیران گیم‌نت‌ها',
      'پوشش کامل بازی‌های ویدیویی، بیلیارد و فوتبال‌دستی',
      'جدول حذفی خودکار، توافق جایزه و امتیازدهی شفاف در رتبه‌بندی',
    ],
    route: 'app.metrogame.ir / tournaments',
    focusLabel: 'فراخوان‌ها، چالش مستقیم و رتبه‌بندی گیم‌نت‌ها',
    focusBox: { x: 10, y: 22, w: 68, h: 52 },
    focalOrigin: '50% 44%',
    darkSrc: 'assets/images/landing/preview-tournaments-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tournaments-light.jpg',
    alt: 'مرحله چهارم: شبکه مدیریت تورنومنت در مترو گیم',
  },
]);

export const TOURNAMENT_STORY_BEATS = Object.freeze([
  { id: 'connect', step: '۰۱', label: 'اتصال گیم‌نت‌ها' },
  { id: 'challenge', step: '۰۲', label: 'ارسال چالش مستقیم' },
  { id: 'compete', step: '۰۳', label: 'رقابت و جدول حذفی' },
  { id: 'champion', step: '۰۴', label: 'قهرمانی و رتبه‌بندی' },
]);

/**
 * Pure easing & interpolation primitives for deterministic scroll-linked timelines.
 */
export function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function lerp(start, end, t) {
  return start + (end - start) * clamp01(t);
}

export function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function rangeProgress(progress, start, end) {
  if (end <= start) return progress >= end ? 1 : 0;
  return clamp01((progress - start) / (end - start));
}

/**
 * Computes continuous scroll-linked transformation values for the Hero section.
 * Progress 0 = top of page (angled perspective, full headline);
 * Progress 1 = settled hero dashboard centerpiece handing off into product journey.
 */
export function computeHeroScrollState(rawProgress) {
  const p = clamp01(rawProgress);
  const copyFade = smoothstep(0.02, 0.56, p);
  const stageSettle = smoothstep(0.0, 0.78, p);
  const satEase = smoothstep(0.18, 0.88, p);

  return {
    progress: p,
    copyY: Number(lerp(0, -68, copyFade).toFixed(2)),
    copyOpacity: Number(lerp(1, 0.14, copyFade).toFixed(3)),
    copyScale: Number(lerp(1, 0.96, copyFade).toFixed(4)),
    stageScale: Number(lerp(0.945, 1.035, stageSettle).toFixed(4)),
    stageRotateX: Number(lerp(8.5, 0, stageSettle).toFixed(2)),
    stageY: Number(lerp(24, -16, stageSettle).toFixed(2)),
    backplateY: Number(lerp(12, -10, stageSettle).toFixed(2)),
    backplateScale: Number(lerp(0.95, 1.015, stageSettle).toFixed(4)),
    haloScale: Number(lerp(0.92, 1.16, stageSettle).toFixed(3)),
    haloOpacity: Number(lerp(0.66, 1, stageSettle).toFixed(3)),
    satellitesY: [
      Number(lerp(26, 0, satEase).toFixed(2)),
      Number(lerp(42, 0, satEase).toFixed(2)),
      Number(lerp(58, 0, satEase).toFixed(2)),
    ],
  };
}

/**
 * Computes continuous stage progress and crossfade layer weights for the
 * 4-stage pinned scroll storytelling showcase.
 */
export function computePinnedStoryState(rawProgress, stageCount = PINNED_STORY_STAGES.length) {
  const count = Math.max(1, Number(stageCount) || 4);
  const p = clamp01(rawProgress);
  const stageFloat = p * (count - 1);
  const activeIndex = Math.max(0, Math.min(count - 1, Math.round(stageFloat)));
  const bandStart = Math.max(0, activeIndex - 0.5);
  const bandEnd = Math.min(count - 1, activeIndex + 0.5);
  const stageLocalProgress =
    bandEnd > bandStart ? clamp01((stageFloat - bandStart) / (bandEnd - bandStart)) : 1;

  const layers = [];
  for (let i = 0; i < count; i++) {
    const dist = Math.abs(stageFloat - i);
    const opacity = Number(clamp01(1 - smoothstep(0.30, 0.56, dist)).toFixed(3));
    const scale = Number(lerp(1.0, 0.972, clamp01(dist)).toFixed(4));
    const translateY = Number(((i - stageFloat) * 14).toFixed(2));
    layers.push({ index: i, opacity, scale, translateY });
  }

  return {
    progress: p,
    activeIndex,
    stageFloat: Number(stageFloat.toFixed(3)),
    stageLocalProgress: Number(stageLocalProgress.toFixed(3)),
    layers,
  };
}

/**
 * Computes continuous scroll-linked choreography for the Tournament Network
 * cinematic sequence: Connect -> Challenge -> Compete -> Become Champions.
 */
export function computeTournamentRevealState(rawProgress) {
  const p = clamp01(rawProgress);
  const atmo = smoothstep(0.0, 0.35, p);
  const clubs = smoothstep(0.05, 0.38, p);
  const vs = smoothstep(0.2, 0.48, p);
  const connectors = smoothstep(0.28, 0.56, p);
  const bracket = smoothstep(0.44, 0.74, p);
  const leaderboard = smoothstep(0.62, 0.92, p);

  let storyBeatIndex = 0;
  if (p >= 0.66) storyBeatIndex = 3;
  else if (p >= 0.44) storyBeatIndex = 2;
  else if (p >= 0.22) storyBeatIndex = 1;

  return {
    progress: p,
    atmosphereOpacity: Number(lerp(0.25, 1, atmo).toFixed(3)),
    clubAOffsetX: Number(lerp(72, 0, clubs).toFixed(2)),
    clubBOffsetX: Number(lerp(-72, 0, clubs).toFixed(2)),
    clubsOpacity: Number(lerp(0.15, 1, clubs).toFixed(3)),
    vsScale: Number(lerp(0.66, 1, vs).toFixed(3)),
    vsOpacity: Number(lerp(0.05, 1, vs).toFixed(3)),
    connectorDashOffset: Number(lerp(120, 0, connectors).toFixed(1)),
    bracketOpacity: Number(lerp(0.18, 1, bracket).toFixed(3)),
    bracketY: Number(lerp(28, 0, bracket).toFixed(2)),
    bracketDashOffset: Number(lerp(220, 0, bracket).toFixed(1)),
    leaderboardOpacity: Number(lerp(0.18, 1, leaderboard).toFixed(3)),
    leaderboardY: Number(lerp(32, 0, leaderboard).toFixed(2)),
    storyBeatIndex,
  };
}

/**
 * Computes subtle, restrained scroll-linked atmospheric glass lighting positions
 * so sections feel visually connected without distracting neon effects.
 */
export function computeAmbientState(rawScrollProgress) {
  const p = clamp01(rawScrollProgress);
  const wave = Math.sin(p * Math.PI * 2);
  const cosWave = Math.cos(p * Math.PI);

  return {
    progress: p,
    orb1X: Number((wave * 9).toFixed(2)),
    orb1Y: Number(lerp(-4, 18, p).toFixed(2)),
    orb2X: Number((-wave * 11).toFixed(2)),
    orb2Y: Number(lerp(14, -14, p).toFixed(2)),
    orb3X: Number((cosWave * 8).toFixed(2)),
    orb3Y: Number(lerp(10, -18, p).toFixed(2)),
    depthShiftY: Number(lerp(0, -48, p).toFixed(2)),
  };
}

/**
 * Computes restrained magnetic attraction offset for primary CTA buttons.
 */
export function computeMagneticOffset(normX, normY, maxShift = 6) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const nx = clamp(Number(normX) || 0, -1, 1);
  const ny = clamp(Number(normY) || 0, -1, 1);
  const limit = Math.max(0, Number(maxShift) || 0);
  return {
    tx: Number((nx * limit).toFixed(2)),
    ty: Number((ny * limit).toFixed(2)),
  };
}

/**
 * Summarizes included vs locked capabilities for any subscription tier id
 * from COMPARISON_ROWS without inventing any price or entitlement data.
 */
export function getTierCapabilitiesSummary(tierId) {
  const tier = SUBSCRIPTION_TIERS.find((t) => t.id === tierId) || SUBSCRIPTION_TIERS[3];
  let includedCount = 0;
  let excludedCount = 0;
  for (const row of COMPARISON_ROWS) {
    if (row.tiers[tier.id] === 'included') includedCount += 1;
    else excludedCount += 1;
  }
  return {
    tierId: tier.id,
    persianName: tier.persianName,
    subtitle: tier.subtitle,
    includedCount,
    excludedCount,
    totalCount: COMPARISON_ROWS.length,
    featured: tier.featured,
  };
}

/**
 * Computes restrained pointer-responsive perspective tilt and specular coordinates
 * for the hero dashboard showcase stage and premium glass cards.
 */
export function computeStageTilt(normX, normY, maxDeg = 3.2) {
  const clamp = (val, min, max) => Math.max(min, Math.min(max, val));
  const nx = clamp(Number(normX) || 0, -1, 1);
  const ny = clamp(Number(normY) || 0, -1, 1);
  return {
    rotateX: Number((-ny * maxDeg).toFixed(2)),
    rotateY: Number((nx * maxDeg).toFixed(2)),
    spotX: Number(((nx + 1) * 50).toFixed(1)),
    spotY: Number(((ny + 1) * 50).toFixed(1)),
  };
}

/**
 * Converts Persian/Arabic numerals to ASCII digits for clean validation.
 */
export function toLatinDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

/**
 * Toggles single-open FAQ accordion item id.
 */
export function toggleFaqState(currentOpenId, clickedId) {
  if (!clickedId) return null;
  return currentOpenId === clickedId ? null : clickedId;
}

/**
 * ============================================================================
 * 5-SCENE CINEMATIC STORYTELLING DATA & DETERMINISTIC TIMELINE COMPUTERS
 * ============================================================================
 */

export const SOFTWARE_TOUR_STOPS = Object.freeze([
  {
    id: 'stations',
    step: '۰۱',
    shortLabel: 'ایستگاه‌ها و کنسول‌ها',
    kicker: 'بخش ۰۱ · کنترل زنده سالن',
    title: 'مدیریت دقیق ایستگاه‌ها، کنسول‌های PS4/PS5 و سیستم‌های PC',
    description:
      'وضعیت هر میز، تایمر زنده، تغییر تعداد دسته‌ها در میانه سشن و نرخ اختصاصی هر نسل دستگاه به‌صورت یکپارچه و بدون خطا ثبت می‌شود.',
    bullets: [
      'شروع، جابه‌جایی میز، توقف و تسویه آنی سشن‌ها',
      'تعرفه جداگانه برای PS4، PS5، PC، بیلیارد و فوتبال‌دستی',
    ],
    route: 'app.metrogame.ir / tables',
    calloutSide: 'right',
    camera: { zoom: 1.015, panX: -0.4, panY: -0.3 },
    focusBox: { x: 8, y: 18, w: 68, h: 48 },
    darkSrc: 'assets/images/landing/preview-tables-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tables-light.jpg',
    alt: 'نمای واقعی مدیریت ایستگاه‌ها و تایمر زنده در پنل مترو گیم',
  },
  {
    id: 'customers',
    step: '۰۲',
    shortLabel: 'مدیریت مشتریان',
    kicker: 'بخش ۰۲ · باشگاه مشتریان و اعتبار',
    title: 'پرونده کامل بازیکنان، شارژ اعتباری و وفادارسازی خودکار',
    description:
      'مشتریان ثابت مجموعه را با سابقه بازی، شارژ کیف پول، تخفیف پلکانی خودکار و پیگیری شفاف مانده بدهی بدون دفترچه کاغذی مدیریت کنید.',
    bullets: [
      'کسر خودکار هزینه بازی و بوفه از اعتبار حساب مشتری',
      'پایش دقیق بدهکاران و تسویه جزئی یا کامل در چند ثانیه',
    ],
    route: 'app.metrogame.ir / customers',
    calloutSide: 'left',
    camera: { zoom: 1.02, panX: 0.5, panY: -0.4 },
    focusBox: { x: 16, y: 20, w: 64, h: 46 },
    darkSrc: 'assets/images/landing/preview-overview-dark.jpg',
    lightSrc: 'assets/images/landing/preview-overview-light.jpg',
    alt: 'نمای واقعی پیشخوان و وضعیت مشتریان فعال در مترو گیم',
  },
  {
    id: 'buffet',
    step: '۰۳',
    shortLabel: 'بوفه و فروش',
    kicker: 'بخش ۰۳ · بوفه یکپارچه با میزها',
    title: 'ثبت فوری سفارش بوفه مستقیماً روی فاکتور همان میز',
    description:
      'نوشیدنی‌ها و اقلام بوفه را با قیمت و موجودی زنده تعریف کنید تا با یک کلیک روی میز فعال یا به‌صورت فروش مستقیم ثبت شوند.',
    bullets: [
      'افزودن فوری سفارش به فاکتور ایستگاه بدون محاسبه دستی',
      'تفکیک خودکار فروش بوفه از درآمد بازی در گزارش شیفت',
    ],
    route: 'app.metrogame.ir / buffet',
    calloutSide: 'right',
    camera: { zoom: 1.015, panX: -0.4, panY: 0.4 },
    focusBox: { x: 12, y: 22, w: 66, h: 48 },
    darkSrc: 'assets/images/landing/preview-buffet-dark.jpg',
    lightSrc: 'assets/images/landing/preview-buffet-light.jpg',
    alt: 'نمای واقعی مدیریت بوفه و ثبت سفارشات در مترو گیم',
  },
  {
    id: 'finance',
    step: '۰۴',
    shortLabel: 'گزارش‌های مالی',
    kicker: 'بخش ۰۴ · شفافیت کامل مالی',
    title: 'گزارش درآمد روزانه و ماهانه به تفکیک روش پرداخت',
    description:
      'جمع کل درآمد نقدی، کارت‌خوان، پرداخت اعتباری و سهم بوفه را در پایان هر شیفت با نمودارهای دقیق و بدون ابهام بررسی نمایید.',
    bullets: [
      'بستن سریع صندوق پایان شیفت با تطبیق کامل تراکنش‌ها',
      'نمایش تفکیکی درآمد هر بخش برای تصمیم‌گیری دقیق مدیر',
    ],
    route: 'app.metrogame.ir / income',
    calloutSide: 'left',
    camera: { zoom: 1.02, panX: 0.4, panY: 0.3 },
    focusBox: { x: 10, y: 16, w: 70, h: 52 },
    darkSrc: 'assets/images/landing/preview-finance-dark.jpg',
    lightSrc: 'assets/images/landing/preview-finance-light.jpg',
    alt: 'نمای واقعی گزارش‌های مالی و تحلیل درآمد در مترو گیم',
  },
  {
    id: 'tournaments',
    step: '۰۵',
    shortLabel: 'مدیریت تورنومنت',
    kicker: 'بخش ۰۵ · شبکه رقابت بین گیم‌نت‌ها',
    title: 'برگزاری تورنومنت، ارسال چالش مستقیم و جدول رتبه‌بندی',
    description:
      'مسابقات داخلی مجموعه را بسازید، برای باشگاه‌های دیگر چالش مستقیم بفرستید و جایگاه گیم‌نت خود را در رتبه‌بندی شبکه تثبیت کنید.',
    bullets: [
      'پوشش کامل بازی‌های ویدیویی، بیلیارد و فوتبال‌دستی',
      'توافق جایزه، میزبانی و جدول حذفی خودکار میان مدیران',
    ],
    route: 'app.metrogame.ir / tournaments',
    calloutSide: 'right',
    camera: { zoom: 1.01, panX: 0, panY: -0.3 },
    focusBox: { x: 11, y: 20, w: 68, h: 50 },
    darkSrc: 'assets/images/landing/preview-tournaments-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tournaments-light.jpg',
    alt: 'نمای واقعی شبکه تورنومنت و چالش مستقیم مترو گیم',
  },
]);

export const HORIZONTAL_EXHIBITION_PANELS = Object.freeze([
  {
    id: 'hall-3d',
    index: '۰۱',
    layout: 'panoramic-3d',
    kicker: 'چیدمان فضایی و معماری سالن',
    title: 'طراح سه‌بعدی گیم‌نت با دیوارکشی، طبقات و تایمر زنده',
    description:
      'سالن واقعی خود را از صفر بسازید؛ دیوار بکشید، طبقه جدید اضافه کنید و میزهای کنسول، PC، بیلیارد و فوتبال‌دستی را دقیقاً با تایمر زنده بالای هر دستگاه ببینید.',
    points: [
      'همگام‌سازی خودکار میزهای چیده‌شده با پنل تایمرها',
      'ساخت دیوارهای داخلی، اتاق‌های VIP و مدیریت چندطبقه',
    ],
    route: 'app.metrogame.ir / gamenet-3d',
    darkSrc: 'assets/images/landing/preview-3d-dark.jpg',
    lightSrc: 'assets/images/landing/preview-3d-light.jpg',
    alt: 'طراح سه‌بعدی سالن گیم‌نت من در مترو گیم',
  },
  {
    id: 'console-matrix',
    index: '۰۲',
    layout: 'split-editorial',
    kicker: 'موتور تعرفه‌گذاری هوشمند',
    title: 'کنترل کامل PS4 و PS5 با تغییر لحظه‌ای تعداد دسته‌ها',
    description:
      'نرخ‌های تک‌دسته تا چهاردسته را برای هر نسل کنسول تعریف کنید تا هنگام تغییر تعداد بازیکنان در میانه سشن، محاسبه هزینه بدون توقف و بدون خطا ادامه یابد.',
    points: [
      'تفکیک دقیق تعرفه برای PlayStation 4 و PlayStation 5',
      'پشتیبانی از تغییر تعداد دسته در میانه بازی بدون بستن فاکتور',
    ],
    route: 'app.metrogame.ir / consoles',
    darkSrc: 'assets/images/landing/preview-console-dark.jpg',
    lightSrc: 'assets/images/landing/preview-console-light.jpg',
    alt: 'صفحه مدیریت کنسول‌های بازی و تعرفه‌ها در مترو گیم',
  },
  {
    id: 'live-command',
    index: '۰۳',
    layout: 'cinema-wide',
    kicker: 'مرکز فرماندهی لحظه‌ای',
    title: 'پیشخوان زنده سالن برای نظارت یکپارچه در ساعات شلوغ',
    description:
      'در یک نگاه ببینید کدام ایستگاه‌ها فعال‌اند، چه زمانی به پایان سشن باقی مانده و وضعیت فروش لحظه‌ای سالن و بوفه در چه سطحی قرار دارد.',
    points: [
      'پایش هم‌زمان میزهای فعال، زمان سپری‌شده و هشدار پایان سشن',
      'دسترسی سریع به ثبت میز جدید و عملیات پرتکرار اپراتور',
    ],
    route: 'app.metrogame.ir / dashboard',
    darkSrc: 'assets/images/landing/preview-overview-dark.jpg',
    lightSrc: 'assets/images/landing/preview-overview-light.jpg',
    alt: 'پیشخوان اصلی و پیست زنده میزها در مترو گیم',
  },
  {
    id: 'buffet-flow',
    index: '۰۴',
    layout: 'dual-focus',
    kicker: 'جریان سریع فروش بوفه',
    title: 'اتصال بی‌وقفه سفارش نوشیدنی و خوراکی به حساب هر ایستگاه',
    description:
      'از قلم افتادن سفارش‌ها در زمان شلوغی را متوقف کنید؛ هر قلم بوفه با یک کلیک روی میز مورد نظر می‌نشیند و در تسویه نهایی به‌صورت تفکیک‌شده نمایش داده می‌شود.',
    points: [
      'کنترل موجودی انبار بوفه و ویرایش سریع قیمت‌ها',
      'امکان فروش مستقیم پیشخوانی در کنار اتصال به فاکتور میز',
    ],
    route: 'app.metrogame.ir / buffet',
    darkSrc: 'assets/images/landing/preview-buffet-dark.jpg',
    lightSrc: 'assets/images/landing/preview-buffet-light.jpg',
    alt: 'بخش مدیریت بوفه و ثبت سفارشات در مترو گیم',
  },
  {
    id: 'financial-clarity',
    index: '۰۵',
    layout: 'audit-matrix',
    kicker: 'حسابرسی دقیق پایان شیفت',
    title: 'شفافیت کامل نقدی، کارت‌خوان، اعتباری و لیست بدهکاران',
    description:
      'پایان هر شیفت را در کمتر از یک دقیقه جمع‌بندی کنید؛ تفکیک کامل روش‌های پرداخت، تاریخچه مشتریان و نمودارهای درآمد بدون نیاز به فایل‌های پراکنده.',
    points: [
      'گزارش‌های دقیق روزانه، هفتگی و ماهانه با تفکیک منبع درآمد',
      'مدیریت ساختاریافته باشگاه مشتریان و تسویه شفاف بدهکاران',
    ],
    route: 'app.metrogame.ir / income',
    darkSrc: 'assets/images/landing/preview-finance-dark.jpg',
    lightSrc: 'assets/images/landing/preview-finance-light.jpg',
    alt: 'صفحه گزارش‌های مالی و تحلیل درآمد در مترو گیم',
  },
]);

/**
 * Scene One — The Dashboard Reveal (0..1 scroll progress inside pinned 100vh stage)
 * 0.00 - 0.25: Kinetic headline separates into 2 RTL layers, ambient focus tightens, floating glass frames separate.
 * 0.25 - 0.65: Angled dashboard rotates toward frontal (15deg -> 0deg), grows to command the viewport, decorations sweep away.
 * 0.65 - 1.00: Dashboard expands into near-fullscreen showcase, settles camera perspective, prepares smooth Scene Two handoff.
 */
export function computeSceneOneReveal(rawProgress) {
  const p = clamp01(rawProgress);
  const p1 = smoothstep(0.0, 0.32, p);
  const p2 = smoothstep(0.16, 0.72, p);
  const p3 = smoothstep(0.66, 1.0, p);
  const frameClear = smoothstep(0.14, 0.48, p);

  return {
    progress: p,
    phase: p < 0.25 ? 1 : p < 0.65 ? 2 : 3,
    line1X: Number(lerp(0, 32, p1).toFixed(2)),
    line2X: Number(lerp(0, -32, p1).toFixed(2)),
    copyY: Number(lerp(0, -64, p1).toFixed(2)),
    copyOpacity: Number(lerp(1, 0, smoothstep(0.04, 0.34, p)).toFixed(3)),
    copyScale: Number(lerp(1, 0.96, p1).toFixed(4)),
    floatSpreadX: Number(lerp(0, 64, smoothstep(0.02, 0.42, p)).toFixed(2)),
    floatOpacity: Number(lerp(1, 0, frameClear).toFixed(3)),
    focusBeamScale: Number(lerp(0.92, 1.12, p2).toFixed(3)),
    focusBeamOpacity: Number(lerp(0.45, 0.78, p2).toFixed(3)),
    stageRotateX: Number(lerp(10, 0, p2).toFixed(2)),
    stageRotateY: Number(lerp(-0.8, 0, p2).toFixed(2)),
    stageScale: Number((lerp(0.9, 0.985, p2) + lerp(0, 0.015, p3)).toFixed(4)),
    stageY: Number((lerp(156, 4, p2) + lerp(0, -6, p3)).toFixed(2)),
    stageRadius: Number(lerp(20, 16, smoothstep(0.25, 0.85, p)).toFixed(1)),
    chromeOpacity: Number(lerp(1, 0.72, p3).toFixed(3)),
    handoffOpacity: Number(lerp(0, 1, smoothstep(0.76, 1.0, p)).toFixed(3)),
  };
}

/**
 * Frame-rate-independent exponential smoothing for silky 60/120fps scroll-linked
 * motion on notched mouse wheels without wheel hijacking.
 */
export function stepSmoothValue(current, target, dtMs = 16.67, speed = 14, epsilon = 0.15) {
  const cur = Number.isFinite(Number(current)) ? Number(current) : 0;
  const tgt = Number.isFinite(Number(target)) ? Number(target) : 0;
  const diff = tgt - cur;
  if (Math.abs(diff) <= epsilon) return tgt;
  const dtSec = Math.max(0.001, Math.min(0.1, (Number(dtMs) || 16.67) / 1000));
  const factor = 1 - Math.exp(-dtSec * Math.max(1, Number(speed) || 14));
  const next = cur + diff * factor;
  return Math.abs(tgt - next) <= epsilon ? tgt : next;
}

/**
 * Scene Two — Enter The Software (0..1 scroll progress across 5 camera stops)
 * Uses a razor-sharp plateau + quick GPU-composited transform/opacity transition
 * so only 1-2 layers are ever visible (zero double-exposure ghosting & zero clip-path repaint lag).
 */
export function computeSceneTwoSoftware(rawProgress, stopCount = SOFTWARE_TOUR_STOPS.length) {
  const count = Math.max(1, Number(stopCount) || 5);
  const p = clamp01(rawProgress);
  const scaled = p * (count - 1);
  const baseIdx = Math.min(count - 1, Math.floor(scaled));
  const nextIdx = Math.min(count - 1, baseIdx + 1);
  const frac = scaled - baseIdx;

  // Hold each screen razor-sharp until 0.68, then cross-glide briskly 0.68 -> 0.94
  const wipeT = baseIdx === nextIdx ? 0 : smoothstep(0.68, 0.94, frac);
  const activeIndex = wipeT >= 0.5 ? nextIdx : baseIdx;

  const baseStop = SOFTWARE_TOUR_STOPS[baseIdx] || SOFTWARE_TOUR_STOPS[0];
  const nextStop = SOFTWARE_TOUR_STOPS[nextIdx] || baseStop;

  // Smooth virtual interface camera zoom & pan
  const cameraScale = Number(lerp(baseStop.camera.zoom, nextStop.camera.zoom, wipeT).toFixed(4));
  const cameraX = Number(lerp(baseStop.camera.panX, nextStop.camera.panX, wipeT).toFixed(2));
  const cameraY = Number(lerp(baseStop.camera.panY, nextStop.camera.panY, wipeT).toFixed(2));

  // Focus reticle interpolation
  const focusX = Number(lerp(baseStop.focusBox.x, nextStop.focusBox.x, wipeT).toFixed(2));
  const focusY = Number(lerp(baseStop.focusBox.y, nextStop.focusBox.y, wipeT).toFixed(2));
  const focusW = Number(lerp(baseStop.focusBox.w, nextStop.focusBox.w, wipeT).toFixed(2));
  const focusH = Number(lerp(baseStop.focusBox.h, nextStop.focusBox.h, wipeT).toFixed(2));

  // Per-layer GPU-composited opacity & subtle glide + legacy clipPct for compatibility
  const layers = [];
  for (let i = 0; i < count; i++) {
    let reveal = 0;
    let opacity = 0;
    let slideX = 0;

    if (i === baseIdx && i === nextIdx) {
      reveal = 1;
      opacity = 1;
      slideX = 0;
    } else if (i === baseIdx) {
      reveal = 1;
      opacity = Number((1 - wipeT).toFixed(3));
      slideX = Number(lerp(0, 18, wipeT).toFixed(2));
    } else if (i === nextIdx) {
      reveal = wipeT;
      opacity = Number(wipeT.toFixed(3));
      slideX = Number(lerp(-18, 0, wipeT).toFixed(2));
    } else if (i < baseIdx) {
      reveal = 1;
      opacity = 0;
      slideX = 18;
    } else {
      reveal = 0;
      opacity = 0;
      slideX = -18;
    }

    const clipPct = Number(((1 - reveal) * 100).toFixed(2));
    layers.push({
      index: i,
      reveal: Number(reveal.toFixed(3)),
      clipPct,
      opacity,
      slideX,
      visible: opacity > 0.001,
    });
  }

  // Callout transitions subtly during cross-glide and settles cleanly on plateau
  const calloutDip = Math.sin(wipeT * Math.PI);
  const calloutOpacity = Number(lerp(1, 0.28, calloutDip).toFixed(3));
  const calloutShiftY = Number((calloutDip * 12).toFixed(2));

  return {
    progress: p,
    activeIndex,
    wipeProgress: Number(wipeT.toFixed(3)),
    cameraScale,
    cameraX,
    cameraY,
    focusBox: { x: focusX, y: focusY, w: focusW, h: focusH },
    calloutOpacity,
    calloutShiftY,
    layers,
  };
}

/**
 * Scene Three — Horizontal Cinematic Feature Exhibition (RTL track travel)
 * In RTL flex-direction: row, panels lay out from right to left (panel 0 at right,
 * panel N-1 extending off-screen to the left). Advancing forward moves the track
 * in the POSITIVE +X direction.
 */
export function computeSceneThreeHorizontal(
  rawProgress,
  panelCount = HORIZONTAL_EXHIBITION_PANELS.length,
  maxTravelPx = 2400
) {
  const count = Math.max(1, Number(panelCount) || 5);
  const travelLimit = Math.max(0, Number(maxTravelPx) || 0);
  const p = clamp01(rawProgress);

  // Subtle lead-in & settle margins (0.04..0.96) for effortless entry/exit handoff
  const easedTravel = smoothstep(0.03, 0.97, p);
  const trackTranslateX = Number((easedTravel * travelLimit).toFixed(2));
  const panelFloat = easedTravel * (count - 1);
  const activeIndex = Math.max(0, Math.min(count - 1, Math.round(panelFloat)));

  const panels = [];
  for (let i = 0; i < count; i++) {
    const signedDist = i - panelFloat; // >0 = upcoming (left in RTL), <0 = passed (right in RTL)
    const absDist = Math.abs(signedDist);
    const clampedDist = Math.min(1.4, absDist);
    const rotateY = Number(Math.max(-6, Math.min(6, signedDist * 4.2)).toFixed(2));
    const scale = Number(lerp(1.0, 0.935, clamp01(clampedDist)).toFixed(4));
    const opacity = Number(lerp(1.0, 0.56, clamp01(clampedDist)).toFixed(3));
    const depthZ = Number(lerp(0, -28, clamp01(clampedDist)).toFixed(1));
    panels.push({ index: i, rotateY, scale, opacity, depthZ });
  }

  return {
    progress: p,
    easedProgress: Number(easedTravel.toFixed(4)),
    trackTranslateX,
    activeIndex,
    panels,
  };
}

/**
 * Scene Four — Tournament Network Continuous Transformation
 * 0.00 - 0.20: Single centered مترو گیم club card.
 * 0.20 - 0.42: Home card shifts right, challenger enters from left, VS emblem scales, SVG connectors draw.
 * 0.42 - 0.75: H2H stage compacts upward and transforms into live knockout bracket + drawn SVG paths.
 * 0.75 - 1.00: Final champion highlight illuminates & ranked leaderboard rises into view.
 */
export function computeSceneFourTournament(rawProgress) {
  const p = clamp01(rawProgress);
  const splitT = smoothstep(0.08, 0.30, p);
  const vsT = smoothstep(0.14, 0.34, p);
  const bracketT = smoothstep(0.30, 0.56, p);
  const championT = smoothstep(0.54, 0.78, p);

  let beatIndex = 0;
  if (p >= 0.66) beatIndex = 3;
  else if (p >= 0.38) beatIndex = 2;
  else if (p >= 0.14) beatIndex = 1;

  return {
    progress: p,
    beatIndex,
    // In RTL, home card starts centered (negative X shifts left toward center from its right grid column)
    // and settles to 0px in its right-hand H2H slot as splitT -> 1.
    homeCenterOffsetPct: Number(lerp(-54, 0, splitT).toFixed(2)),
    homeScale: Number(lerp(1.03, 1.0, splitT).toFixed(4)),
    challengerOffsetX: Number(lerp(-64, 0, splitT).toFixed(2)),
    challengerOpacity: Number(lerp(0, 1, smoothstep(0.12, 0.32, p)).toFixed(3)),
    challengerScale: Number(lerp(0.96, 1.0, splitT).toFixed(4)),
    vsScale: Number(lerp(0.68, 1.0, vsT).toFixed(3)),
    vsOpacity: Number(lerp(0, 1, vsT).toFixed(3)),
    vsDashOffset: Number(lerp(120, 0, smoothstep(0.18, 0.40, p)).toFixed(1)),
    h2hScale: Number(lerp(1.0, 0.97, bracketT).toFixed(4)),
    h2hShiftY: Number(lerp(16, 0, bracketT).toFixed(2)),
    bracketOpacity: Number(lerp(0, 1, bracketT).toFixed(3)),
    bracketY: Number(lerp(22, 0, bracketT).toFixed(2)),
    bracketScale: Number(lerp(0.97, 1.0, bracketT).toFixed(4)),
    bracketDashOffset: Number(lerp(240, 0, smoothstep(0.40, 0.70, p)).toFixed(1)),
    leaderboardOpacity: Number(lerp(0, 1, championT).toFixed(3)),
    leaderboardY: Number(lerp(20, 0, championT).toFixed(2)),
    championHighlight: Number(lerp(0, 1, championT).toFixed(3)),
  };
}

/**
 * Scene Five — Interactive Pricing Transformation
 * Converged unified glass stack smoothly separates into 4 individual subscription cards.
 * Once progress >= 0.85, all 4 cards settle to 0 offset / 1 scale / 1 opacity so pricing
 * stays completely stationary, legible, and interactive.
 */
export function computeSceneFivePricing(rawProgress) {
  const p = clamp01(rawProgress);
  const spreadT = smoothstep(0.05, 0.78, p);
  const featureReveal = smoothstep(0.32, 0.82, p);
  const ultimateGlow = smoothstep(0.54, 0.92, p);

  // Initial converged horizontal offsets (in px) pulling the 4 RTL columns toward center:
  // Col 0 (rightmost) pulls left (-X), Col 3 (leftmost) pulls right (+X)
  const initialOffsetsX = [-165, -55, 55, 165];
  const initialRotatesY = [9, 3.5, -3.5, -9];
  const initialOffsetsY = [26, 12, 12, 26];

  const cards = initialOffsetsX.map((startX, idx) => {
    const isUltimate = idx === 3;
    const cardT = smoothstep(0.05 + idx * 0.04, 0.74 + idx * 0.03, p);
    return {
      index: idx,
      offsetX: Number(lerp(startX, 0, cardT).toFixed(2)),
      offsetY: Number(lerp(initialOffsetsY[idx], 0, cardT).toFixed(2)),
      rotateY: Number(lerp(initialRotatesY[idx], 0, cardT).toFixed(2)),
      scale: Number(lerp(isUltimate ? 0.96 : 0.91, 1.0, cardT).toFixed(4)),
      opacity: Number(lerp(isUltimate ? 0.72 : 0.38, 1.0, cardT).toFixed(3)),
    };
  });

  return {
    progress: p,
    spreadProgress: Number(spreadT.toFixed(3)),
    featureOpacity: Number(lerp(0.15, 1.0, featureReveal).toFixed(3)),
    ultimateGlow: Number(ultimateGlow.toFixed(3)),
    settled: p >= 0.85,
    cards,
  };
}

export const CONTACT_CHANNELS = Object.freeze([
  { id: 'phone', label: 'تماس تلفنی' },
  { id: 'telegram', label: 'تلگرام' },
  { id: 'whatsapp', label: 'واتساپ' },
]);

export const INQUIRY_FEATURE_OPTIONS = Object.freeze([
  { id: 'buffet', label: 'بوفه و فروش خوراکی' },
  { id: 'loyalty', label: 'باشگاه مشتریان و کیف پول' },
  { id: 'studio3d', label: 'طراحی سه‌بعدی سالن' },
  { id: 'tournament', label: 'تورنومنت و چالش بین گیم‌نت‌ها' },
  { id: 'pos', label: 'چاپگر فیش / کارت‌خوان' },
]);

const SAFE_LOGO_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;
export const MAX_LOGO_DECODED_BYTES = 160 * 1024;

/**
 * Validates an optional raster logo data URL (strictly PNG, JPEG, or WebP; blocks SVG/HTML/oversized payloads).
 */
export function validateLogoDataUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return { ok: true, value: '' };
  const match = SAFE_LOGO_DATA_URL_RE.exec(value);
  if (!match) {
    return { ok: false, error: 'فرمت لوگو فقط می‌تواند PNG، JPG یا WebP باشد.' };
  }
  const base64 = match[2];
  const approxBytes = Math.floor((base64.length * 3) / 4);
  if (approxBytes > MAX_LOGO_DECODED_BYTES) {
    return { ok: false, error: 'حجم لوگو پس از فشرده‌سازی بیش از حد مجاز است.' };
  }
  return { ok: true, value };
}

/**
 * Builds a concise Persian station summary from structured quick-stepper counts.
 */
export function buildEquipmentSummary(counts = {}) {
  const parts = [];
  const consoles = Math.max(0, Math.min(200, Math.floor(Number(counts.consoles) || 0)));
  const pcs = Math.max(0, Math.min(200, Math.floor(Number(counts.pcs) || 0)));
  const billiard = Math.max(0, Math.min(100, Math.floor(Number(counts.billiard) || 0)));
  const other = Math.max(0, Math.min(100, Math.floor(Number(counts.other) || 0)));

  if (consoles > 0) parts.push(`${consoles} کنسول`);
  if (pcs > 0) parts.push(`${pcs} سیستم PC`);
  if (billiard > 0) parts.push(`${billiard} میز بیلیارد`);
  if (other > 0) parts.push(`${other} ایستگاه دیگر`);
  return parts.join(' + ');
}

/**
 * Maps landing tier IDs ('standard' | 'silver' | 'gold' | 'ultimate') to Control Center plan IDs.
 */
export function mapLandingTierToControlCenterPlan(tierId) {
  const normalized = String(tierId ?? 'ultimate').trim().toLowerCase();
  if (normalized === 'standard' || normalized === 'basic') return 'basic';
  if (normalized === 'silver') return 'silver';
  if (normalized === 'gold') return 'gold';
  return 'ultimate';
}

/**
 * Validates demo / subscription consultation form submissions.
 */
export function validateDemoInquiry(input = {}) {
  const fullName = String(input.fullName ?? '').trim().slice(0, 100);
  const centerName = String(input.centerName ?? '').trim().slice(0, 120);
  const rawPhone = toLatinDigits(String(input.phone ?? '')).replace(/[\s\-()]/g, '');
  const city = String(input.city ?? '').trim().slice(0, 60);
  const email = String(input.email ?? '').trim().slice(0, 140);
  const tierId = String(input.tierId ?? 'ultimate').trim().toLowerCase();
  const contactChannel = CONTACT_CHANNELS.some((c) => c.id === input.contactChannel)
    ? input.contactChannel
    : 'phone';
  const notes = String(input.notes ?? '').trim().slice(0, 600);
  const equipment = input.equipment && typeof input.equipment === 'object' ? input.equipment : {};
  const stationCount = buildEquipmentSummary(equipment);

  const allowedFeatureIds = new Set(INQUIRY_FEATURE_OPTIONS.map((f) => f.id));
  const requestedFeatures = Array.isArray(input.requestedFeatures)
    ? [...new Set(input.requestedFeatures.map((id) => String(id).trim()).filter((id) => allowedFeatureIds.has(id)))]
    : [];

  const errors = {};

  if (fullName.length < 2) {
    errors.fullName = 'لطفاً نام و نام خانوادگی مدیر مجموعه را وارد کنید.';
  }

  if (centerName.length < 2) {
    errors.centerName = 'لطفاً نام گیم‌نت یا باشگاه خود را وارد کنید.';
  }

  if (!/^(?:\+?98|0)?9\d{9}$/.test(rawPhone) && !/^\+?\d{8,15}$/.test(rawPhone)) {
    errors.phone = 'لطفاً یک شماره تماس معتبر وارد کنید (مثلاً ۰۹۱۲۳۴۵۶۷۸۹).';
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'نشانی ایمیل واردشده معتبر نیست.';
  }

  const logoCheck = validateLogoDataUrl(input.logoDataUrl);
  if (!logoCheck.ok) {
    errors.logo = logoCheck.error;
  }

  const validTier = SUBSCRIPTION_TIERS.find((t) => t.id === tierId) || SUBSCRIPTION_TIERS[3];

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, normalized: null };
  }

  return {
    ok: true,
    errors: {},
    normalized: {
      fullName,
      centerName,
      phone: rawPhone,
      city,
      email,
      contactChannel,
      tierId: validTier.id,
      planId: mapLandingTierToControlCenterPlan(validTier.id),
      tierLabel: `پلن ${validTier.persianName}`,
      stationCount,
      requestedFeatures,
      notes,
      logoDataUrl: logoCheck.value,
    },
  };
}

/**
 * ============================================================================
 * COMMERCIAL PRODUCT STORYTELLING & DECISION HELPERS
 * Grounded exclusively in actual مترو گیم capabilities (zero invented metrics/prices).
 * ============================================================================
 */

export const PROBLEM_SOLUTION_ITEMS = Object.freeze([
  {
    id: 'stations',
    index: '۰۱',
    challengeTitle: 'مدیریت هم‌زمان ایستگاه‌ها و سشن‌ها',
    beforeNote: 'یادداشت دستی ساعت شروع و تغییر تعداد دسته روی کاغذ یا ذهن متصدی سالن.',
    afterNote: 'تایمر زنده برای هر میز، تغییر تعداد دسته در میانه بازی و محاسبه خودکار هزینه در یک صفحه.',
  },
  {
    id: 'customers',
    index: '۰۲',
    challengeTitle: 'پیگیری مشتریان ثابت و مانده حساب',
    beforeNote: 'جست‌وجو میان دفترچه‌های پراکنده برای پیدا کردن مانده بدهی یا سابقه بازی مشتری.',
    afterNote: 'پرونده متمرکز مشتری، کیف پول اعتباری، تخفیف خودکار ساعات بازی و تسویه شفاف بدهکاران.',
  },
  {
    id: 'buffet',
    index: '۰۳',
    challengeTitle: 'ثبت فروش بوفه بدون فراموشی',
    beforeNote: 'ثبت جداگانه خوراکی و نوشیدنی و جمع زدن دستی آن‌ها هنگام خروج بازیکن از سالن.',
    afterNote: 'افزودن فوری سفارش بوفه مستقیماً به فاکتور میز فعال با تفکیک دقیق از هزینه بازی.',
  },
  {
    id: 'finance',
    index: '۰۴',
    challengeTitle: 'بررسی اطلاعات مالی پایان شیفت',
    beforeNote: 'تطبیق زمان‌بر رسید کارت‌خوان، پول نقد و نسیه در پایان هر روز کاری.',
    afterNote: 'گزارش یکپارچه درآمد روزانه و ماهانه به تفکیک روش پرداخت، بوفه و بخش‌های سالن.',
  },
]);

export const PRODUCT_EXPLORER_MODULES = Object.freeze([
  {
    id: 'consoles',
    index: '۰۱',
    label: 'ایستگاه‌ها و کنسول‌ها',
    shortDesc: 'تعرفه‌گذاری مستقل PS4، PS5 و PC',
    route: 'app.metrogame.ir / consoles',
    whatItDoes: 'مدیریت لیست کامل کنسول‌ها، سیستم‌های PC و تعریف نرخ ساعتی جداگانه برای هر نسل و تعداد دسته.',
    taskAddressed: 'هماهنگی نرخ‌های متفاوت میان دستگاه‌های PS4، PS5، سیستم‌های PC و تغییر تعداد بازیکنان.',
    managerBenefit: 'حذف محاسبات دستی و اطمینان از اعمال دقیق تعرفه مجموعه در هر سشن.',
    darkSrc: 'assets/images/landing/preview-console-dark.jpg',
    lightSrc: 'assets/images/landing/preview-console-light.jpg',
    alt: 'بخش مدیریت کنسول‌ها و تعرفه‌گذاری ایستگاه‌ها در مترو گیم',
    hotspots: [
      {
        id: 'cs-list',
        label: 'فهرست کنسول‌ها و دستگاه‌ها',
        detail: 'مشاهده وضعیت تمام کنسول‌های PS4، PS5 و ایستگاه‌های بازی تعریف‌شده در مجموعه.',
        x: 34,
        y: 38,
      },
      {
        id: 'cs-tariff',
        label: 'تعرفه بر اساس تعداد دسته',
        detail: 'تنظیم نرخ دقیق برای حالت‌های تک‌دسته تا چهاردسته و ساعات مختلف استفاده.',
        x: 62,
        y: 44,
      },
      {
        id: 'cs-nav',
        label: 'دسترسی مستقیم از منوی سالن',
        detail: 'جابه‌جایی سریع میان مدیریت کنسول‌ها، میزها و طراح سه‌بعدی در یک محیط واحد.',
        x: 86,
        y: 48,
      },
    ],
  },
  {
    id: 'tables',
    index: '۰۲',
    label: 'میزها و سشن‌ها',
    shortDesc: 'شروع، تایمر زنده، شارژ و تسویه',
    route: 'app.metrogame.ir / tables',
    whatItDoes: 'ثبت میز جدید، اجرای تایمر زنده، افزودن زمان، جابه‌جایی میز و ثبت سفارش بوفه روی همان سشن.',
    taskAddressed: 'کنترل لحظه‌ای میزهای شلوغ بدون تداخل سشن‌ها یا جا افتادن زمان اضافه.',
    managerBenefit: 'مدیریت سریع پیشخوان سالن حتی در ساعات اوج حضور مشتریان.',
    darkSrc: 'assets/images/landing/preview-tables-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tables-light.jpg',
    alt: 'بخش مدیریت میزها و سشن‌های فعال در مترو گیم',
    hotspots: [
      {
        id: 'tb-new',
        label: 'ثبت سریع میز جدید',
        detail: 'انتخاب شماره میز، نوع کنسول، تعداد دسته و نوع پرداخت (پیش‌کرایه یا پس‌کرایه) در چند ثانیه.',
        x: 68,
        y: 42,
      },
      {
        id: 'tb-charge',
        label: 'شارژ زمان و تمدید سشن',
        detail: 'افزودن مبلغ یا زمان اضافه به میز فعال بدون نیاز به بستن فاکتور جاری.',
        x: 42,
        y: 42,
      },
      {
        id: 'tb-buffet',
        label: 'سفارش بوفه متصل به میز',
        detail: 'ثبت مستقیم نوشیدنی و خوراکی روی فاکتور همان میز فعال هنگام بازی.',
        x: 19,
        y: 42,
      },
    ],
  },
  {
    id: 'customers',
    index: '۰۳',
    label: 'مدیریت مشتریان',
    shortDesc: 'پیشخوان زنده، اعتبار و باشگاه مشتریان',
    route: 'app.metrogame.ir / customers',
    whatItDoes: 'ثبت پرونده مشتریان ثابت، مدیریت شارژ کیف پول، تخفیف پلکانی ساعات بازی و پیگیری بدهکاران.',
    taskAddressed: 'جلوگیری از گم شدن سوابق اعتباری مشتریان و نبود نظام شفاف برای مشتریان وفادار.',
    managerBenefit: 'افزایش نظم در حساب مشتریان ثابت و تسویه سریع‌تر هنگام مراجعه مجدد.',
    darkSrc: 'assets/images/landing/preview-overview-dark.jpg',
    lightSrc: 'assets/images/landing/preview-overview-light.jpg',
    alt: 'نمای پیشخوان زنده و دسترسی به باشگاه مشتریان در مترو گیم',
    hotspots: [
      {
        id: 'cu-track',
        label: 'پیست زنده میزهای فعال',
        detail: 'پایش بصری تمامی سشن‌های در حال اجرا و زمان باقی‌مانده هر مشتری در یک نگاه.',
        x: 46,
        y: 40,
      },
      {
        id: 'cu-kpi',
        label: 'شاخص‌های لحظه‌ای سالن',
        detail: 'مشاهده هم‌زمان تعداد میزهای فعال، درصد اشغال سالن و جمع درآمد ثبت‌شده روز.',
        x: 48,
        y: 66,
      },
      {
        id: 'cu-menu',
        label: 'بخش مشتریان و بدهکاران',
        detail: 'دسترسی یک‌کلیک به فهرست مشتریان، مانده اعتبار و پرونده بدهکاران از نوار کناری.',
        x: 86,
        y: 66,
      },
    ],
  },
  {
    id: 'buffet',
    index: '۰۴',
    label: 'مدیریت بوفه',
    shortDesc: 'منو، قیمت، موجودی و فروش مستقیم',
    route: 'app.metrogame.ir / buffet',
    whatItDoes: 'تعریف کامل اقلام بوفه با قیمت به‌روز، کنترل موجودی کالاها و ثبت فروش مستقیم یا متصل به میز.',
    taskAddressed: 'هماهنگی فروش نوشیدنی و خوراکی با سشن‌های بازی و جلوگیری از خطا در موجودی.',
    managerBenefit: 'شفافیت کامل در درآمد بوفه و ثبت سریع سفارش بدون کاغذبازی.',
    darkSrc: 'assets/images/landing/preview-buffet-dark.jpg',
    lightSrc: 'assets/images/landing/preview-buffet-light.jpg',
    alt: 'بخش مدیریت بوفه و اقلام فروش در مترو گیم',
    hotspots: [
      {
        id: 'bf-add',
        label: 'ثبت و ویرایش اقلام بوفه',
        detail: 'افزودن محصولات جدید با نام، قیمت واحد و مدیریت آسان لیست بوفه مجموعه.',
        x: 64,
        y: 36,
      },
      {
        id: 'bf-list',
        label: 'فهرست کالاها و قیمت‌های فعال',
        detail: 'مشاهده سریع تمام نوشیدنی‌ها و خوراکی‌ها برای انتخاب فوری در فاکتور میزها.',
        x: 34,
        y: 52,
      },
    ],
  },
  {
    id: 'finance',
    index: '۰۵',
    label: 'گزارش‌های مالی',
    shortDesc: 'درآمد روزانه، تفکیک پرداخت و حسابرسی',
    route: 'app.metrogame.ir / income',
    whatItDoes: 'نمایش دقیق درآمد روزانه و دوره‌ای با تفکیک سهم بازی، سهم بوفه و روش‌های پرداخت مختلف.',
    taskAddressed: 'زمان‌بر بودن بررسی دخل پایان روز و نبود تصویر روشن از عملکرد بخش‌های مختلف سالن.',
    managerBenefit: 'تصمیم‌گیری دقیق‌تر مدیر و تحویل بدون ابهام شیفت‌های کاری.',
    darkSrc: 'assets/images/landing/preview-finance-dark.jpg',
    lightSrc: 'assets/images/landing/preview-finance-light.jpg',
    alt: 'بخش گزارش‌های مالی و تحلیل درآمد در مترو گیم',
    hotspots: [
      {
        id: 'fn-summary',
        label: 'خلاصه درآمد و تفکیک بخش‌ها',
        detail: 'نمایش جداگانه درآمد بازی‌ها، فروش بوفه و جمع کل در بازه زمانی انتخابی.',
        x: 52,
        y: 30,
      },
      {
        id: 'fn-chart',
        label: 'روند مالی و جزئیات تراکنش‌ها',
        detail: 'بررسی دقیق پرداخت‌های نقدی، کارت‌خوان و اعتباری برای تطبیق صندوق پایان شیفت.',
        x: 42,
        y: 62,
      },
    ],
  },
  {
    id: 'tournaments',
    index: '۰۶',
    label: 'شبکه تورنومنت',
    shortDesc: 'مسابقات داخلی، چالش مستقیم و رتبه‌بندی',
    route: 'app.metrogame.ir / tournaments',
    whatItDoes: 'برگزاری مسابقات داخلی باشگاه، معرفی تیم منتخب، ارسال چالش مستقیم به گیم‌نت‌های دیگر و جدول رتبه‌بندی.',
    taskAddressed: 'هماهنگی پراکنده مسابقات میان باشگاه‌ها و نبود ساختار مشخص برای جدول حذفی و امتیازدهی.',
    managerBenefit: 'ایجاد جذابیت رقابتی پایدار برای بازیکنان و دیده‌شدن مجموعه در شبکه گیم‌نت‌ها.',
    darkSrc: 'assets/images/landing/preview-tournaments-dark.jpg',
    lightSrc: 'assets/images/landing/preview-tournaments-light.jpg',
    alt: 'بخش شبکه تورنومنت و چالش مستقیم بین گیم‌نت‌ها در مترو گیم',
    hotspots: [
      {
        id: 'tn-challenge',
        label: 'ارسال چالش و فراخوان رقابت',
        detail: 'ایجاد مسابقه داخلی یا ارسال چالش مستقیم برای گیم‌نت‌های دیگر در بازی‌های ویدیویی، بیلیارد و فوتبال‌دستی.',
        x: 62,
        y: 34,
      },
      {
        id: 'tn-bracket',
        label: 'جدول حذفی و رتبه‌بندی باشگاه‌ها',
        detail: 'ثبت نتایج هر مرحله و به‌روزرسانی خودکار امتیاز و جایگاه گیم‌نت‌ها در جدول شبکه.',
        x: 34,
        y: 58,
      },
    ],
  },
]);

export const TOURNAMENT_WORKFLOW_STAGES = Object.freeze([
  {
    id: 'invite',
    step: '۰۱',
    label: 'دعوت به چالش',
    headline: 'ارسال دعوت‌نامه رسمی چالش به گیم‌نت مقابل',
    summary:
      'مدیر مجموعه پس از انتخاب تیم یا نماینده داخلی، چالش را با مشخصات بازی، تاریخ پیشنهادی، نوع میزبانی و شرایط جایزه برای گیم‌نت هدف ارسال می‌کند.',
    statusText: 'وضعیت نمونه: دعوت‌نامه ارسال شد · در انتظار بررسی مدیر مقابل',
    vsState: 'pending',
    emphasis: 'h2h',
  },
  {
    id: 'accept',
    step: '۰۲',
    label: 'پذیرش و توافق',
    headline: 'پذیرش چالش، تأیید ترکیب تیم و توافق شرایط',
    summary:
      'گیم‌نت مقابل دعوت‌نامه را بررسی می‌کند؛ پس از تأیید شرایط یا ثبت پیشنهاد اصلاحی، زمان برگزاری، محل میزبانی و جایزه توافقی نهایی می‌شود.',
    statusText: 'وضعیت نمونه: چالش پذیرفته شد · شرایط و ترکیب دو تیم قطعی شد',
    vsState: 'locked',
    emphasis: 'h2h',
  },
  {
    id: 'compete',
    step: '۰۳',
    label: 'برگزاری رقابت',
    headline: 'اجرای مسابقه و پیشروی در جدول حذفی خودکار',
    summary:
      'مسابقه میان نمایندگان دو مجموعه به‌صورت آنلاین یا حضوری با نظارت مدیران برگزار شده و نتایج هر مرحله مستقیم در جدول حذفی ثبت می‌شود.',
    statusText: 'وضعیت نمونه: مرحله رقابت فعال · به‌روزرسانی خودکار جدول حذفی',
    vsState: 'active',
    emphasis: 'bracket',
  },
  {
    id: 'results',
    step: '۰۴',
    label: 'ثبت نتایج و رتبه‌بندی',
    headline: 'تأیید نتیجه نهایی و ارتقای جایگاه در جدول باشگاه‌ها',
    summary:
      'پس از ثبت نتیجه فینال و معرفی تیم برتر، امتیاز مسابقه برای هر مجموعه محاسبه شده و جایگاه گیم‌نت در جدول رتبه‌بندی شبکه به‌روزرسانی می‌شود.',
    statusText: 'وضعیت نمونه: نتیجه ثبت شد · امتیاز در جدول رتبه‌بندی اعمال شد',
    vsState: 'complete',
    emphasis: 'leaderboard',
  },
]);

export const PLAN_FINDER_NEEDS = Object.freeze([
  {
    id: 'core-ops',
    label: 'مدیریت میزها، بوفه و گزارش مالی',
    requiredRowIds: ['stations-timers', 'console-tariffs', 'buffet-sync', 'financial-analytics'],
  },
  {
    id: 'loyalty-internal',
    label: 'باشگاه مشتریان و تورنومنت داخلی',
    requiredRowIds: ['loyalty-wallet', 'internal-tournaments'],
  },
  {
    id: 'studio3d-network',
    label: 'طراح سه‌بعدی و شبکه چالش بین گیم‌نت‌ها',
    requiredRowIds: ['studio-3d', 'direct-challenges'],
  },
  {
    id: 'custom-scale',
    label: 'پیکربندی اختصاصی و پشتیبانی ویژه',
    requiredRowIds: ['custom-deployment'],
  },
]);

/**
 * Clamps interactive Before/After comparison split percentage cleanly.
 */
export function clampComparisonSplit(value, min = 0, max = 100) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 52;
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Number(Math.max(lo, Math.min(hi, num)).toFixed(1));
}

/**
 * Maps a pointer clientX coordinate onto a full 0..100% split position across a viewport rect.
 */
export function computeComparisonSplitFromPointer(clientX, rectLeft, rectWidth) {
  const width = Number(rectWidth);
  if (!Number.isFinite(width) || width <= 0) return 50;
  const pct = ((Number(clientX) - Number(rectLeft)) / width) * 100;
  return clampComparisonSplit(pct, 0, 100);
}

/**
 * Resolves a Product Explorer module safely by id or index.
 */
export function getExplorerModule(idOrIndex) {
  if (typeof idOrIndex === 'number') {
    const idx = Math.max(0, Math.min(PRODUCT_EXPLORER_MODULES.length - 1, Math.floor(idOrIndex)));
    return PRODUCT_EXPLORER_MODULES[idx];
  }
  return (
    PRODUCT_EXPLORER_MODULES.find((m) => m.id === idOrIndex) ||
    PRODUCT_EXPLORER_MODULES[0]
  );
}

/**
 * Resolves a Tournament workflow stage safely by id or index.
 */
export function getTournamentStage(idOrIndex) {
  if (typeof idOrIndex === 'number') {
    const idx = Math.max(0, Math.min(TOURNAMENT_WORKFLOW_STAGES.length - 1, Math.floor(idOrIndex)));
    return TOURNAMENT_WORKFLOW_STAGES[idx];
  }
  return (
    TOURNAMENT_WORKFLOW_STAGES.find((s) => s.id === idOrIndex) ||
    TOURNAMENT_WORKFLOW_STAGES[0]
  );
}

/**
 * Filters COMPARISON_ROWS by category and optional "differences only" mode.
 */
export function filterComparisonRows({ category = 'all', differencesOnly = false } = {}) {
  const base = getComparisonRows(category);
  if (!differencesOnly) return base;
  return base.filter((row) => {
    const vals = Object.values(row.tiers);
    return new Set(vals).size > 1;
  });
}

/**
 * Truthfully matches subscription tiers against selected real capabilities
 * strictly using COMPARISON_ROWS (never invents unavailable entitlements or prices).
 */
export function recommendPlansForNeeds(selectedNeedIds = []) {
  const selectedSet = new Set(Array.isArray(selectedNeedIds) ? selectedNeedIds : []);
  const activeNeeds = PLAN_FINDER_NEEDS.filter((need) => selectedSet.has(need.id));

  if (activeNeeds.length === 0) {
    return {
      selectedNeedIds: [],
      matchingTierIds: SUBSCRIPTION_TIERS.map((t) => t.id),
      primaryTierId: null,
      summaryText: 'نیازهای مجموعه خود را انتخاب کنید تا پلن‌های منطبق بر اساس جدول امکانات برجسته شوند.',
    };
  }

  const requiredRows = new Set();
  for (const need of activeNeeds) {
    for (const rowId of need.requiredRowIds) requiredRows.add(rowId);
  }

  const matchingTierIds = SUBSCRIPTION_TIERS.filter((tier) => {
    for (const rowId of requiredRows) {
      const row = COMPARISON_ROWS.find((r) => r.id === rowId);
      if (!row || row.tiers[tier.id] !== 'included') return false;
    }
    return true;
  }).map((tier) => tier.id);

  const primaryTierId = matchingTierIds[0] || 'ultimate';
  const primaryTier = SUBSCRIPTION_TIERS.find((t) => t.id === primaryTierId);
  const matchingNames = SUBSCRIPTION_TIERS.filter((t) => matchingTierIds.includes(t.id))
    .map((t) => t.persianName)
    .join('، ');

  const summaryText =
    matchingTierIds.length === 1
      ? `بر اساس قابلیت‌های انتخاب‌شده، پلن «${primaryTier.persianName}» تمامی این امکانات را پوشش می‌دهد.`
      : `بر اساس قابلیت‌های انتخاب‌شده، پلن‌های «${matchingNames}» این نیازها را پوشش می‌دهند (شروع از پلن ${primaryTier.persianName}).`;

  return {
    selectedNeedIds: activeNeeds.map((n) => n.id),
    matchingTierIds,
    primaryTierId,
    summaryText,
  };
}

/**
 * ============================================================================
 * RESTORED & ENHANCED SCROLL-LINKED MOTION TIMELINES (COMMERCIAL EDITION)
 * Zero DOM dependencies — 100% deterministic, reversible, compositor-only.
 * ============================================================================
 */

/**
 * Computes immediate scroll-linked Hero reveal for the commercial layout:
 * - Splits the Persian headline cleanly into 2 opposing RTL kinetic layers.
 * - Rotates the floating glass dashboard from angled perspective to frontal showcase.
 * - Expands scale into commanding viewport presence without becoming oversized.
 */
export function computeCommercialHeroMotion(rawProgress) {
  const p = clamp01(rawProgress);
  const copyT = smoothstep(0.0, 0.54, p);
  const stageT = smoothstep(0.04, 0.88, p);

  return {
    progress: p,
    line1X: Number(lerp(0, 74, copyT).toFixed(2)),
    line2X: Number(lerp(0, -74, copyT).toFixed(2)),
    copyY: Number(lerp(0, -78, copyT).toFixed(2)),
    copyOpacity: Number(lerp(1, 0, smoothstep(0.06, 0.56, p)).toFixed(3)),
    copyScale: Number(lerp(1, 0.92, copyT).toFixed(4)),
    stageRotateX: Number(lerp(14.5, 0, stageT).toFixed(2)),
    stageRotateY: Number(lerp(-2.4, 0, stageT).toFixed(2)),
    stageScale: Number(lerp(0.88, 1.03, stageT).toFixed(4)),
    stageY: Number(lerp(20, -226, stageT).toFixed(2)),
    backplateY: Number(lerp(16, -240, stageT).toFixed(2)),
    backplateScale: Number(lerp(0.91, 1.042, stageT).toFixed(4)),
    spotlightScale: Number(lerp(0.88, 1.32, stageT).toFixed(3)),
    spotlightOpacity: Number(lerp(0.68, 1.0, stageT).toFixed(3)),
    rimShiftX: Number(lerp(-35, 115, p).toFixed(1)),
    scopeOpacity: Number(lerp(0, 1, smoothstep(0.58, 0.88, p)).toFixed(3)),
  };
}

/**
 * Computes scroll-linked perspective settle and dramatic comparison curtain wipe
 * for the Before / After comparison studio (yields immediately once user interacts).
 */
export function computeBeforeAfterMotion(rawProgress, userInteracted = false) {
  const p = clamp01(rawProgress);
  const settleT = smoothstep(0.0, 0.58, p);
  const sweepT = smoothstep(0.14, 0.86, p);

  return {
    progress: p,
    studioRotateX: Number(lerp(9.2, 0, settleT).toFixed(2)),
    studioScale: Number(lerp(0.935, 1.0, settleT).toFixed(4)),
    studioY: Number(lerp(38, 0, settleT).toFixed(2)),
    autoSplit: userInteracted ? null : Number(lerp(76, 28, sweepT).toFixed(1)),
  };
}

/**
 * Computes continuous scroll-linked transitions across the 6 Product Explorer modules.
 * Holds each real product screenshot sharp on a viewing plateau, then performs a
 * crisp GPU-composited directional glide + optical sweep beam + living virtual camera.
 */
export function computeExplorerScrollState(rawProgress, moduleCount = PRODUCT_EXPLORER_MODULES.length) {
  const count = Math.max(1, Number(moduleCount) || 6);
  const p = clamp01(rawProgress);
  const scaled = p * (count - 1);
  const baseIdx = Math.min(count - 1, Math.floor(scaled));
  const nextIdx = Math.min(count - 1, baseIdx + 1);
  const frac = scaled - baseIdx;

  // Razor-sharp full-size plateau until 0.68, brisk GPU directional glide 0.68 -> 0.94 (NEVER shrinks screenshot)
  const transitionT = baseIdx === nextIdx ? 0 : smoothstep(0.68, 0.94, frac);
  const activeIndex = transitionT >= 0.5 ? nextIdx : baseIdx;

  // Restrained living camera depth (>= 1.0 so image never shrinks)
  const localWave = Math.sin(clamp01(frac) * Math.PI);
  const cameraScale = Number((1.0 + 0.016 * localWave).toFixed(4));
  const cameraX = Number(((activeIndex % 2 === 0 ? -0.55 : 0.55) * localWave).toFixed(2));
  const cameraY = Number((-0.35 * localWave).toFixed(2));

  const layers = [];
  for (let i = 0; i < count; i++) {
    let opacity = 0;
    let slideX = 0;
    const scale = 1;

    if (i === baseIdx && i === nextIdx) {
      opacity = 1;
      slideX = 0;
    } else if (i === baseIdx) {
      opacity = Number((1 - transitionT).toFixed(3));
      slideX = Number(lerp(0, 28, transitionT).toFixed(2));
    } else if (i === nextIdx) {
      opacity = Number(transitionT.toFixed(3));
      slideX = Number(lerp(-28, 0, transitionT).toFixed(2));
    } else {
      opacity = 0;
      slideX = i < baseIdx ? 28 : -28;
    }

    layers.push({
      index: i,
      opacity,
      slideX,
      scale,
      visible: opacity > 0.001,
    });
  }

  const transitionDip = Math.sin(transitionT * Math.PI);
  const valueOpacity = Number(lerp(1, 0.34, transitionDip).toFixed(3));
  const valueShiftY = Number((transitionDip * 12).toFixed(2));
  const sweepOpacity = Number((transitionDip * 0.72).toFixed(3));
  const sweepX = Number(lerp(110, -25, transitionT).toFixed(1));

  return {
    progress: p,
    activeIndex,
    transitionProgress: Number(transitionT.toFixed(3)),
    cameraScale,
    cameraX,
    cameraY,
    valueOpacity,
    valueShiftY,
    sweepOpacity,
    sweepX,
    layers,
  };
}

/**
 * Computes bounded transform-origin and scale for the interactive detail-view
 * zoom inspector while strictly preserving the screenshot's natural proportions.
 */
export function computeDetailZoomTransform(normX = 0.5, normY = 0.5, zoomScale = 1.75) {
  const safeScale = Number.isFinite(Number(zoomScale)) ? Math.max(1, Math.min(2.5, Number(zoomScale))) : 1;
  if (safeScale <= 1.001) {
    return { scale: 1, originX: 50, originY: 50, zoomed: false };
  }
  const cx = Number.isFinite(Number(normX)) ? clamp01(Number(normX)) : 0.5;
  const cy = Number.isFinite(Number(normY)) ? clamp01(Number(normY)) : 0.5;
  const originX = Number((10 + cx * 80).toFixed(1));
  const originY = Number((10 + cy * 80).toFixed(1));
  return {
    scale: Number(safeScale.toFixed(2)),
    originX,
    originY,
    zoomed: true,
  };
}

/**
 * Computes scroll-linked 3D perspective settle & dual-layer parallax for the
 * Capabilities marquee (3D Hall Architect) and staggered editorial pillars.
 */
export function computeCapabilitiesMotion(rawProgress, blockCount = 4) {
  const p = clamp01(rawProgress);
  const marqueeT = smoothstep(0.0, 0.52, p);
  const count = Math.max(1, Number(blockCount) || 4);

  const blocks = [];
  for (let i = 0; i < count; i++) {
    const start = 0.24 + i * 0.1;
    const end = Math.min(0.98, start + 0.34);
    const t = smoothstep(start, end, p);
    blocks.push({
      index: i,
      y: Number(lerp(36, 0, t).toFixed(2)),
      scale: Number(lerp(0.955, 1, t).toFixed(4)),
      opacity: Number(lerp(0.18, 1, t).toFixed(3)),
    });
  }

  return {
    progress: p,
    marqueeRotateX: Number(lerp(7.5, 0, marqueeT).toFixed(2)),
    marqueeRotateY: Number(lerp(5.2, 0, marqueeT).toFixed(2)),
    marqueeScale: Number(lerp(0.94, 1, marqueeT).toFixed(4)),
    marqueeY: Number(lerp(34, 0, marqueeT).toFixed(2)),
    copyParallaxY: Number(lerp(22, -6, p).toFixed(2)),
    visualParallaxY: Number(lerp(-18, 8, p).toFixed(2)),
    blocks,
  };
}

/**
 * Computes a clean, bounded percentage focus reticle box around a Product Explorer
 * hotspot pin so highlighted interface components stand out without blocking labels.
 */
export function computeHotspotFocusBox(hotspot) {
  const cx = Number.isFinite(Number(hotspot?.x)) ? Number(hotspot.x) : 50;
  const cy = Number.isFinite(Number(hotspot?.y)) ? Number(hotspot.y) : 50;
  const w = 26;
  const h = 24;
  const x = Math.max(2, Math.min(100 - w - 2, cx - w / 2));
  const y = Math.max(3, Math.min(100 - h - 3, cy - h / 2));
  return {
    x: Number(x.toFixed(1)),
    y: Number(y.toFixed(1)),
    w,
    h,
  };
}


