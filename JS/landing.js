import {
  HERO_PREVIEW_TABS,
  TOURNAMENT_DISCIPLINES,
  SUBSCRIPTION_TIERS,
  PROBLEM_SOLUTION_ITEMS,
  PRODUCT_EXPLORER_MODULES,
  TOURNAMENT_WORKFLOW_STAGES,
  PLAN_FINDER_NEEDS,
  resolveLandingTheme,
  getPreviewSrc,
  getTournamentDiscipline,
  getTierCapabilitiesSummary,
  computeStageTilt,
  computeMagneticOffset,
  computeAmbientState,
  computeCommercialHeroMotion,
  computeBeforeAfterMotion,
  computeExplorerScrollState,
  computeDetailZoomTransform,
  computeCapabilitiesMotion,
  computeSceneFourTournament,
  computeSceneFivePricing,
  toggleFaqState,
  validateDemoInquiry,
  validateLogoDataUrl,
  clampComparisonSplit,
  computeComparisonSplitFromPointer,
  getExplorerModule,
  getTournamentStage,
  filterComparisonRows,
  recommendPlansForNeeds,
  clamp01,
  lerp,
  smoothstep,
} from './landing-logic.mjs?v=20261222-1';
import { getPlanById, formatToman, toPersianDigits } from './auth-commerce.mjs';
import {
  readLocalCart,
  fetchCustomerSession,
  hydrateCartFromSession,
  addPlan,
  setPlanQuantity,
  removePlan,
  calculateCartSummary,
} from './cart-store.js';

const THEME_STORAGE_KEY = 'mg_theme_v1';
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointerQuery = window.matchMedia('(pointer: fine) and (min-width: 721px)');

const state = {
  theme: resolveLandingTheme(document.documentElement.getAttribute('data-theme')),
  heroTabId: 'overview',
  baSplit: 50,
  baMode: 'split',
  baUserInteracted: false,
  explorerModuleIndex: 0,
  lightboxOpen: false,
  lightboxModuleIndex: 0,
  lightboxZoomed: false,
  disciplineId: 'video',
  tournamentStageIdx: 0,
  tournamentManualLockY: null,
  selectedTierId: 'ultimate',
  compareCategory: 'all',
  differencesOnly: false,
  selectedNeeds: new Set(),
  openFaqId: 'faq-1',
  mobileMenuOpen: false,
  modalOpen: false,
  lastFocusedEl: null,
  activeNavTarget: null,
};

// Cached scroll-linked states to prevent redundant DOM writes & compose cleanly with pointer tilt
const motionCache = {
  heroScroll: computeCommercialHeroMotion(0),
  heroPointer: { rotateX: 0, rotateY: 0 },
  lastDocRatio: -1,
  lastHeroP: -1,
  lastPsP: -1,
  lastExP: -1,
  lastCapP: -1,
  lastArenaP: -1,
  lastPricingP: -1,
};

// Pre-measured layout metrics (updated ONLY on init & resize — ZERO getBoundingClientRect in scroll rAF!)
const metrics = {
  vw: window.innerWidth || 1440,
  vh: window.innerHeight || 900,
  docMax: 1,
  heroTop: 0,
  heroH: 900,
  heroStickyH: 900,
  psTop: 900,
  psH: 900,
  explorerTop: 1800,
  explorerRunwayH: 2200,
  explorerStickyH: 720,
  capTop: 4000,
  capH: 1000,
  arenaTop: 5000,
  arenaH: 1000,
  arenaRunwayTop: 5000,
  arenaRunwayH: 1800,
  arenaStickyH: 740,
  pricingTop: 6000,
  pricingH: 800,
};

const dom = {
  // Ambient Canvas
  ambientOrb1: document.getElementById('gdAmbientOrb1'),
  ambientOrb2: document.getElementById('gdAmbientOrb2'),
  ambientOrb3: document.getElementById('gdAmbientOrb3'),
  ambientMesh: document.getElementById('gdAmbientMesh'),

  // Header & Nav
  header: document.getElementById('gdHeader'),
  mainNav: document.getElementById('gdMainNav'),
  navIndicator: document.getElementById('gdNavIndicator'),
  scrollProgressBar: document.getElementById('gdScrollProgressBar'),
  navLinks: Array.from(document.querySelectorAll('.gd-nav-link')),
  themeToggle: document.getElementById('gdThemeToggle'),
  sunIcon: document.getElementById('gdSunIcon'),
  moonIcon: document.getElementById('gdMoonIcon'),
  menuToggle: document.getElementById('gdMenuToggle'),
  mobileDrawer: document.getElementById('gdMobileDrawer'),

  // Hero
  heroSection: document.getElementById('hero'),
  heroSticky: document.getElementById('gdHeroSticky'),
  heroSpotlight: document.getElementById('gdHeroSpotlight'),
  heroCopy: document.getElementById('gdHeroCopy'),
  heroLine1: document.getElementById('gdHeroLine1'),
  heroLine2: document.getElementById('gdHeroLine2'),
  heroBackplate: document.getElementById('gdHeroBackplate'),
  heroStageOuter: document.getElementById('gdHeroStageOuter'),
  heroStage: document.getElementById('gdHeroStage'),
  heroRim: document.getElementById('gdHeroRim'),
  heroScope: document.getElementById('gdHeroScope'),
  heroPreviewImg: document.getElementById('gdHeroPreviewImg'),
  heroRoute: document.getElementById('gdHeroRoute'),
  heroCaption: document.getElementById('gdHeroCaption'),
  heroTabs: Array.from(document.querySelectorAll('[data-hero-tab]')),

  // Before / After Studio
  psSection: document.getElementById('problem-solution'),
  baStudio: document.getElementById('gdBaStudio'),
  baViewport: document.getElementById('gdBaViewport'),
  baRange: document.getElementById('gdBaRange'),
  baAfterImg: document.getElementById('gdBaAfterImg'),
  baModeBtns: Array.from(document.querySelectorAll('[data-ba-mode]')),
  psLedger: document.getElementById('gdPsLedger'),

  // Scroll-Driven Product Explorer (Image-Driven + Compact Nav + Detail Lightbox)
  explorerRunway: document.getElementById('gdExplorerRunway'),
  explorerSticky: document.getElementById('gdExplorerSticky'),
  explorerProgressFill: document.getElementById('gdExplorerProgressFill'),
  explorerNav: document.getElementById('gdExplorerNav'),
  exNavIndicator: document.getElementById('gdExNavIndicator'),
  exCompactDesc: document.getElementById('gdExCompactDesc'),
  explorerFrame: document.getElementById('gdExplorerFrame'),
  exActiveNum: document.getElementById('gdExActiveNum'),
  exActiveLabel: document.getElementById('gdExActiveLabel'),
  exRoute: document.getElementById('gdExRoute'),
  exZoomBtn: document.getElementById('gdExZoomBtn'),
  exSizer: document.getElementById('gdExSizer'),
  exViewportTrigger: document.getElementById('gdExViewportTrigger'),
  exCamera: document.getElementById('gdExCamera'),
  exLayers: document.getElementById('gdExLayers'),
  exSweepBeam: document.getElementById('gdExSweepBeam'),

  // Enlarged Screenshot Detail Lightbox
  lightboxBackdrop: document.getElementById('gdPreviewLightbox'),
  lightboxNum: document.getElementById('gdLightboxNum'),
  lightboxTitle: document.getElementById('gdLightboxTitle'),
  lightboxRoute: document.getElementById('gdLightboxRoute'),
  lightboxPrev: document.getElementById('gdLightboxPrev'),
  lightboxNext: document.getElementById('gdLightboxNext'),
  lightboxZoomToggle: document.getElementById('gdLightboxZoomToggle'),
  closeLightboxBtn: document.getElementById('gdCloseLightbox'),
  lightboxStage: document.getElementById('gdLightboxStage'),
  lightboxImg: document.getElementById('gdLightboxImg'),
  lightboxCaption: document.getElementById('gdLightboxCaption'),
  lightboxHint: document.getElementById('gdLightboxHint'),

  // Capabilities
  capabilitiesSection: document.getElementById('capabilities'),
  marqueeCard: document.getElementById('gdMarqueeCard'),
  marqueeCopy: document.getElementById('gdMarqueeCopy'),
  marqueeVisual: document.getElementById('gdMarqueeVisual'),
  editorialGrid: document.getElementById('gdEditorialGrid'),
  editorialBlocks: Array.from(document.querySelectorAll('#gdEditorialGrid .gd-editorial-block')),
  studio3dImg: document.getElementById('gdStudio3dImg'),

  // Tournament Spotlight
  arenaSection: document.getElementById('tournament-network'),
  arenaRunway: document.getElementById('gdArenaRunway'),
  arenaSticky: document.getElementById('gdArenaSticky'),
  disciplineBtns: Array.from(document.querySelectorAll('[data-discipline]')),
  disciplineSubtitle: document.getElementById('gdDisciplineSubtitle'),
  workflowSteps: document.getElementById('gdWorkflowSteps'),
  workflowProgressFill: document.getElementById('gdWorkflowProgressFill'),
  stagePrev: document.getElementById('gdStagePrev'),
  stageNext: document.getElementById('gdStageNext'),
  stageHeadline: document.getElementById('gdStageHeadline'),
  stageSummary: document.getElementById('gdStageSummary'),
  stageStatus: document.getElementById('gdStageStatus'),
  h2hStage: document.getElementById('gdH2hStage'),
  clubACard: document.getElementById('gdClubACard'),
  clubBCard: document.getElementById('gdClubBCard'),
  vsEmblem: document.getElementById('gdVsEmblem'),
  vsPathRight: document.getElementById('gdVsPathRight'),
  vsPathLeft: document.getElementById('gdVsPathLeft'),
  bracketPanel: document.getElementById('gdBracketPanel'),
  bracketSvg: document.getElementById('gdBracketSvg'),
  championCard: document.getElementById('gdChampionCard'),
  leaderboardPanel: document.getElementById('gdLeaderboardPanel'),
  clubAMono: document.getElementById('gdClubAMono'),
  clubAName: document.getElementById('gdClubAName'),
  clubACity: document.getElementById('gdClubACity'),
  clubARoster: document.getElementById('gdClubARoster'),
  clubARecord: document.getElementById('gdClubARecord'),
  clubBMono: document.getElementById('gdClubBMono'),
  clubBName: document.getElementById('gdClubBName'),
  clubBCity: document.getElementById('gdClubBCity'),
  clubBRoster: document.getElementById('gdClubBRoster'),
  clubBRecord: document.getElementById('gdClubBRecord'),
  arenaFormat: document.getElementById('gdArenaFormat'),
  arenaMode: document.getElementById('gdArenaMode'),
  arenaPrize: document.getElementById('gdArenaPrize'),
  brS1A: document.getElementById('gdBrS1A'),
  brS1B: document.getElementById('gdBrS1B'),
  brS1SA: document.getElementById('gdBrS1SA'),
  brS1SB: document.getElementById('gdBrS1SB'),
  brS2A: document.getElementById('gdBrS2A'),
  brS2B: document.getElementById('gdBrS2B'),
  brS2SA: document.getElementById('gdBrS2SA'),
  brS2SB: document.getElementById('gdBrS2SB'),
  brFinalA: document.getElementById('gdBrFinalA'),
  brFinalB: document.getElementById('gdBrFinalB'),
  brFinalStatus: document.getElementById('gdBrFinalStatus'),
  leaderboardBody: document.getElementById('gdLeaderboardBody'),
  jumpToNetworkPricing: document.getElementById('gdJumpToNetworkPricing'),

  // Pricing & Plan Finder
  pricingSection: document.getElementById('pricing'),
  finderOptions: document.getElementById('gdFinderOptions'),
  finderSummary: document.getElementById('gdFinderSummary'),
  finderReset: document.getElementById('gdFinderReset'),
  pricingGrid: document.getElementById('gdPricingGrid'),
  inspectorPlanName: document.getElementById('gdInspectorPlanName'),
  inspectorPlanCount: document.getElementById('gdInspectorPlanCount'),
  planSwitchBtns: Array.from(document.querySelectorAll('[data-select-tier]')),
  compareTabs: Array.from(document.querySelectorAll('[data-compare-cat]')),
  diffToggle: document.getElementById('gdDiffToggle'),
  compareTable: document.getElementById('gdCompareTable'),
  compareBody: document.getElementById('gdCompareBody'),

  // FAQ & Modal
  faqItems: Array.from(document.querySelectorAll('.gd-faq-item')),
  modalBackdrop: document.getElementById('gdInquiryModal'),
  closeModalBtn: document.getElementById('gdCloseModal'),
  inquiryForm: document.getElementById('gdInquiryForm'),
  planPicker: document.getElementById('gdPlanPicker'),
  tierSelect: document.getElementById('gdTierSelect'),
  channelPicker: document.getElementById('gdChannelPicker'),
  contactChannelInput: document.getElementById('gdContactChannel'),
  featurePicker: document.getElementById('gdFeaturePicker'),
  logoDropzone: document.getElementById('gdLogoDropzone'),
  logoInput: document.getElementById('gdLogoInput'),
  logoPreviewImg: document.getElementById('gdLogoPreviewImg'),
  logoPlaceholderIcon: document.getElementById('gdLogoPlaceholderIcon'),
  logoTitle: document.getElementById('gdLogoTitle'),
  logoSub: document.getElementById('gdLogoSub'),
  logoPickBtn: document.getElementById('gdLogoPickBtn'),
  logoRemoveBtn: document.getElementById('gdLogoRemoveBtn'),
  formServerError: document.getElementById('gdFormServerError'),
  inquirySubmitBtn: document.getElementById('gdInquirySubmitBtn'),
  inquirySuccess: document.getElementById('gdInquirySuccess'),
  successLogoWrap: document.getElementById('gdSuccessLogoWrap'),
  successLogoImg: document.getElementById('gdSuccessLogoImg'),
  successDetail: document.getElementById('gdSuccessDetail'),
  successTracking: document.getElementById('gdSuccessTracking'),
  successDoneBtn: document.getElementById('gdSuccessDoneBtn'),
};

let uploadedLogoDataUrl = '';
let uploadedLogoName = '';
const selectedInquiryFeatures = new Set();

let exLayerEls = [];
let tierCardEls = [];
let bracketPaths = [];
let heroSwapTimer = null;
let scrollRafId = null;
let resizeRafId = null;

function toPersianDigit(num) {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(num).replace(/\d/g, (d) => map[Number(d)] || d);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isDesktopMotionActive() {
  return metrics.vw > 1080 && !reducedMotionQuery.matches;
}

function isMotionAllowed() {
  return !reducedMotionQuery.matches;
}

/* ==========================================================================
   SHARED-ELEMENT SLIDING INDICATORS (Nav + Segmented Control Groups)
   ========================================================================== */
function syncNavIndicator(activeLink) {
  if (!dom.mainNav || !dom.navIndicator) return;
  if (!activeLink || metrics.vw <= 960) {
    dom.navIndicator.classList.remove('is-ready');
    return;
  }
  const navRect = dom.mainNav.getBoundingClientRect();
  const linkRect = activeLink.getBoundingClientRect();
  if (!linkRect.width) return;
  const x = linkRect.left - navRect.left;
  dom.navIndicator.style.width = `${linkRect.width.toFixed(1)}px`;
  dom.navIndicator.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
  dom.navIndicator.classList.add('is-ready');
}

function syncSegIndicator(groupEl) {
  if (!groupEl) return;
  const indicator = groupEl.querySelector('.gd-seg-indicator');
  const activeBtn = groupEl.querySelector('button.is-active');
  if (!indicator || !activeBtn) return;

  const left = activeBtn.offsetLeft;
  const width = activeBtn.offsetWidth;
  if (!width) return;

  indicator.style.width = `${width}px`;
  indicator.style.transform = `translate3d(${left}px, 0, 0)`;
  groupEl.classList.add('has-indicator');
}

function syncAllSegIndicators() {
  document.querySelectorAll('.gd-seg-group').forEach(syncSegIndicator);
  const activeLink = dom.navLinks.find((l) => l.classList.contains('is-active'));
  syncNavIndicator(activeLink);
}

/* ==========================================================================
   1. THEME MANAGEMENT (Dark & Calm Light Mode Parity Across All Layers)
   ========================================================================== */
const PREVIEW_IMG_VERSION = '20261212-3';
function withPreviewVersion(src) {
  if (!src || src.includes('?')) return src;
  return `${src}?v=${PREVIEW_IMG_VERSION}`;
}

function syncThemedImages() {
  const isLight = state.theme === 'light';

  if (dom.heroPreviewImg) {
    const targetHero = withPreviewVersion(getPreviewSrc(state.heroTabId, state.theme));
    if (dom.heroPreviewImg.getAttribute('src') !== targetHero) {
      dom.heroPreviewImg.src = targetHero;
    }
  }
  if (dom.baAfterImg) {
    const targetBa = withPreviewVersion(
      isLight
        ? 'assets/images/landing/preview-overview-light.jpg'
        : 'assets/images/landing/preview-overview-dark.jpg'
    );
    if (dom.baAfterImg.getAttribute('src') !== targetBa) {
      dom.baAfterImg.src = targetBa;
    }
  }
  if (dom.studio3dImg) {
    const target3d = withPreviewVersion(
      isLight
        ? 'assets/images/landing/preview-3d-light.jpg'
        : 'assets/images/landing/preview-3d-dark.jpg'
    );
    if (dom.studio3dImg.getAttribute('src') !== target3d) {
      dom.studio3dImg.src = target3d;
    }
  }
  exLayerEls.forEach((layerEl, idx) => {
    const mod = PRODUCT_EXPLORER_MODULES[idx];
    const img = layerEl.querySelector('img');
    if (img && mod) {
      const targetSrc = withPreviewVersion(isLight ? mod.lightSrc : mod.darkSrc);
      if (img.getAttribute('src') !== targetSrc) {
        img.src = targetSrc;
      }
    }
  });
  const activeMod = getExplorerModule(state.explorerModuleIndex);
  if (dom.exSizer && activeMod) {
    const sizerSrc = withPreviewVersion(isLight ? activeMod.lightSrc : activeMod.darkSrc);
    if (dom.exSizer.getAttribute('src') !== sizerSrc) {
      dom.exSizer.src = sizerSrc;
    }
  }
  if (state.lightboxOpen) {
    renderLightboxModule(state.lightboxModuleIndex);
  }
}

function applyTheme(nextTheme, persist = true) {
  state.theme = resolveLandingTheme(nextTheme);
  document.documentElement.setAttribute('data-theme', state.theme);
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, state.theme);
    } catch {
      // Ignore storage failures
    }
  }

  const isLight = state.theme === 'light';
  if (dom.sunIcon) dom.sunIcon.hidden = isLight;
  if (dom.moonIcon) dom.moonIcon.hidden = !isLight;
  if (dom.themeToggle) {
    const label = isLight ? 'تغییر به حالت تاریک' : 'تغییر به حالت روشن';
    dom.themeToggle.setAttribute('aria-label', label);
    dom.themeToggle.setAttribute('title', label);
  }

  syncThemedImages();
}

/* ==========================================================================
   2. HERO LIVE PREVIEW SWITCHER & COMPOSITED STAGE TRANSFORM
   ========================================================================== */
function applyHeroStageTransform() {
  if (!dom.heroStage) return;
  if (metrics.vw <= 720 || reducedMotionQuery.matches) {
    dom.heroStage.style.transform = '';
    return;
  }
  const s = motionCache.heroScroll;
  const pt = motionCache.heroPointer;
  const rx = (s.stageRotateX + pt.rotateX).toFixed(2);
  const ry = (s.stageRotateY + pt.rotateY).toFixed(2);
  dom.heroStage.style.transform =
    `perspective(1800px) rotateX(${rx}deg) rotateY(${ry}deg) translate3d(0, ${s.stageY}px, 0) scale(${s.stageScale})`;
}

function setHeroTab(tabId, animate = true) {
  const tab = HERO_PREVIEW_TABS.find((t) => t.id === tabId) || HERO_PREVIEW_TABS[0];
  state.heroTabId = tab.id;

  dom.heroTabs.forEach((btn) => {
    const active = btn.dataset.heroTab === tab.id;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  syncSegIndicator(dom.heroTabs[0]?.closest('.gd-seg-group'));

  if (dom.heroRoute) dom.heroRoute.textContent = tab.route;
  if (dom.heroCaption) dom.heroCaption.textContent = tab.caption;

  const nextSrc = withPreviewVersion(getPreviewSrc(tab.id, state.theme));
  if (!dom.heroPreviewImg) return;

  if (!animate || reducedMotionQuery.matches) {
    dom.heroPreviewImg.src = nextSrc;
    dom.heroPreviewImg.alt = tab.alt;
    return;
  }

  clearTimeout(heroSwapTimer);
  dom.heroPreviewImg.classList.add('is-swapping');
  heroSwapTimer = window.setTimeout(() => {
    dom.heroPreviewImg.src = nextSrc;
    dom.heroPreviewImg.alt = tab.alt;
    dom.heroPreviewImg.classList.remove('is-swapping');
  }, 105);
}

/* ==========================================================================
   3. PROBLEM -> SOLUTION LEDGER & INTERACTIVE BEFORE/AFTER STUDIO
   ========================================================================== */
function renderProblemSolutionLedger() {
  if (!dom.psLedger) return;
  dom.psLedger.innerHTML = PROBLEM_SOLUTION_ITEMS.map(
    (item) => `
      <div class="gd-ps-row">
        <span class="gd-ps-num gd-tabular">${escapeHtml(item.index)}</span>
        <h3 class="gd-ps-title">${escapeHtml(item.challengeTitle)}</h3>
        <div class="gd-ps-col is-before">
          <span class="gd-ps-col-label">مدیریت پراکنده</span>
          <p>${escapeHtml(item.beforeNote)}</p>
        </div>
        <div class="gd-ps-col is-after">
          <span class="gd-ps-col-label">سازمان‌دهی در مترو گیم</span>
          <p>${escapeHtml(item.afterNote)}</p>
        </div>
      </div>
    `
  ).join('');
}

function updateBeforeAfter(splitPct, mode = state.baMode, fromUser = false) {
  if (fromUser) state.baUserInteracted = true;
  const clamped = clampComparisonSplit(splitPct, 0, 100);
  state.baSplit = clamped;
  state.baMode = mode;

  if (dom.baStudio) {
    dom.baStudio.style.setProperty('--ba-split', `${clamped}%`);
  }
  if (dom.baRange) {
    dom.baRange.value = String(clamped);
  }

  dom.baModeBtns.forEach((btn) => {
    const active = btn.dataset.baMode === mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  syncSegIndicator(dom.baModeBtns[0]?.closest('.gd-seg-group'));
}

/* ==========================================================================
   4. SCROLL-DRIVEN & INTERACTIVE PRODUCT EXPLORER (IMAGE-DRIVEN + LIGHTBOX)
   ========================================================================== */
function renderExplorerLayers() {
  if (!dom.exLayers) return;
  const isLight = state.theme === 'light';
  dom.exLayers.innerHTML = PRODUCT_EXPLORER_MODULES.map((mod, idx) => {
    const visible = idx === state.explorerModuleIndex;
    return `
      <div class="gd-ex-layer${visible ? ' is-visible' : ''}" data-ex-layer="${idx}" style="opacity: ${visible ? 1 : 0}; transform: translate3d(0, 0, 0);">
        <img
          src="${escapeHtml(withPreviewVersion(isLight ? mod.lightSrc : mod.darkSrc))}"
          alt="${escapeHtml(mod.alt)}"
          width="1280"
          height="800"
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
        >
      </div>
    `;
  }).join('');
  exLayerEls = Array.from(dom.exLayers.querySelectorAll('.gd-ex-layer'));
}

function syncExplorerNavIndicator() {
  if (!dom.explorerNav || !dom.exNavIndicator) return;
  if (!isDesktopMotionActive()) {
    dom.exNavIndicator.style.opacity = '0';
    return;
  }
  const activeBtn = dom.explorerNav.querySelector('.gd-ex-nav-btn.is-active');
  if (!activeBtn) {
    dom.exNavIndicator.style.opacity = '0';
    return;
  }
  dom.exNavIndicator.style.height = `${activeBtn.offsetHeight}px`;
  dom.exNavIndicator.style.transform = `translate3d(0, ${activeBtn.offsetTop}px, 0)`;
  dom.exNavIndicator.style.opacity = '1';
}

function renderExplorerNav() {
  if (!dom.explorerNav) return;
  dom.explorerNav.innerHTML =
    '<span class="gd-ex-nav-indicator" id="gdExNavIndicator" aria-hidden="true"></span>' +
    PRODUCT_EXPLORER_MODULES.map((mod, idx) => {
      const active = idx === state.explorerModuleIndex;
      return `
      <button
        type="button"
        class="gd-ex-nav-btn${active ? ' is-active' : ''}"
        role="tab"
        aria-selected="${active}"
        data-ex-module="${escapeHtml(mod.id)}"
        data-ex-index="${idx}"
      >
        <span class="gd-ex-nav-num gd-tabular">${escapeHtml(mod.index)}</span>
        <span class="gd-ex-nav-text">
          <strong>${escapeHtml(mod.label)}</strong>
          <span class="gd-ex-nav-sub">${escapeHtml(mod.shortDesc)}</span>
          <span class="gd-ex-nav-detail">${escapeHtml(mod.whatItDoes)}</span>
        </span>
      </button>
    `;
    }).join('');
  dom.exNavIndicator = document.getElementById('gdExNavIndicator');
  syncExplorerNavIndicator();
}

function applyExplorerMetadata(moduleIdx, forceStaticLayer = false) {
  const safeIdx = Math.max(0, Math.min(PRODUCT_EXPLORER_MODULES.length - 1, Number(moduleIdx) || 0));
  state.explorerModuleIndex = safeIdx;

  const mod = getExplorerModule(safeIdx);
  const isLight = state.theme === 'light';

  if (dom.explorerNav) {
    dom.explorerNav.querySelectorAll('[data-ex-index]').forEach((btn) => {
      const active = Number(btn.dataset.exIndex) === safeIdx;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    syncExplorerNavIndicator();
  }

  if (dom.exActiveNum) dom.exActiveNum.textContent = mod.index;
  if (dom.exActiveLabel) dom.exActiveLabel.textContent = mod.label;
  if (dom.exRoute) dom.exRoute.textContent = mod.route;
  if (dom.exCompactDesc) dom.exCompactDesc.textContent = mod.whatItDoes;

  if (dom.exSizer) {
    const sizerSrc = withPreviewVersion(isLight ? mod.lightSrc : mod.darkSrc);
    if (dom.exSizer.getAttribute('src') !== sizerSrc) {
      dom.exSizer.src = sizerSrc;
    }
  }

  if (forceStaticLayer) {
    exLayerEls.forEach((layerEl, idx) => {
      const active = idx === safeIdx;
      layerEl.classList.toggle('is-visible', active);
      layerEl.style.opacity = active ? '1' : '0';
      layerEl.style.transform = 'translate3d(0, 0, 0)';
    });
    if (dom.exCamera) dom.exCamera.style.transform = '';
  }
}

/* Enlarged Screenshot Detail Lightbox + Smooth Region Focus Zoom */
function applyLightboxZoom(zoomed, normX = 0.5, normY = 0.5) {
  state.lightboxZoomed = Boolean(zoomed);
  const z = computeDetailZoomTransform(normX, normY, state.lightboxZoomed ? 1.75 : 1);

  if (dom.lightboxStage) {
    dom.lightboxStage.classList.toggle('is-zoomed', z.zoomed);
  }
  if (dom.lightboxImg) {
    dom.lightboxImg.style.transformOrigin = `${z.originX}% ${z.originY}%`;
    dom.lightboxImg.style.transform = z.zoomed ? `scale(${z.scale})` : 'scale(1)';
  }
  if (dom.lightboxZoomToggle) {
    dom.lightboxZoomToggle.setAttribute('aria-pressed', String(z.zoomed));
    dom.lightboxZoomToggle.textContent = z.zoomed ? 'بازگشت به نمای کامل' : 'بزرگ‌نمایی جزئیات';
  }
  if (dom.lightboxHint) {
    dom.lightboxHint.textContent = z.zoomed
      ? 'نشانگر را روی تصویر حرکت دهید یا برای بازگشت کلیک کنید'
      : 'برای بزرگ‌نمایی روی هر بخش تصویر کلیک کنید';
  }
}

function renderLightboxModule(moduleIdx) {
  const count = PRODUCT_EXPLORER_MODULES.length;
  const safeIdx = ((Number(moduleIdx) || 0) % count + count) % count;
  state.lightboxModuleIndex = safeIdx;
  const mod = getExplorerModule(safeIdx);
  const isLight = state.theme === 'light';

  if (dom.lightboxNum) dom.lightboxNum.textContent = mod.index;
  if (dom.lightboxTitle) dom.lightboxTitle.textContent = mod.label;
  if (dom.lightboxRoute) dom.lightboxRoute.textContent = mod.route;
  if (dom.lightboxCaption) dom.lightboxCaption.textContent = mod.whatItDoes;
  if (dom.lightboxImg) {
    dom.lightboxImg.src = withPreviewVersion(isLight ? mod.lightSrc : mod.darkSrc);
    dom.lightboxImg.alt = mod.alt;
  }
  applyLightboxZoom(false, 0.5, 0.5);
}

function openPreviewLightbox(moduleIdx = state.explorerModuleIndex) {
  if (!dom.lightboxBackdrop) return;
  state.lastFocusedEl = document.activeElement;
  state.lightboxOpen = true;
  renderLightboxModule(moduleIdx);
  document.body.classList.add('gd-modal-open');
  dom.lightboxBackdrop.classList.add('is-open');
  dom.lightboxBackdrop.setAttribute('aria-hidden', 'false');
  window.setTimeout(() => {
    dom.lightboxZoomToggle?.focus();
  }, 40);
}

function closePreviewLightbox() {
  if (!dom.lightboxBackdrop || !state.lightboxOpen) return;
  state.lightboxOpen = false;
  applyLightboxZoom(false, 0.5, 0.5);
  document.body.classList.remove('gd-modal-open');
  dom.lightboxBackdrop.classList.remove('is-open');
  dom.lightboxBackdrop.setAttribute('aria-hidden', 'true');
  if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
    state.lastFocusedEl.focus();
  }
}

function getExplorerScrollSpan() {
  const stickyFootprint = Math.min(metrics.explorerRunwayH - 260, Math.max(metrics.vh * 0.85, metrics.explorerStickyH + 92));
  return Math.max(260, (metrics.explorerRunwayH - stickyFootprint) * 0.94);
}

function getArenaScrollSpan() {
  const stickyFootprint = Math.min(metrics.arenaRunwayH - 260, Math.max(metrics.vh * 0.85, metrics.arenaStickyH + 92));
  return Math.max(260, (metrics.arenaRunwayH - stickyFootprint) * 0.92);
}

function scrollToExplorerModule(idx) {
  const safeIdx = Math.max(0, Math.min(PRODUCT_EXPLORER_MODULES.length - 1, Number(idx) || 0));
  if (!isDesktopMotionActive() || !dom.explorerRunway) {
    applyExplorerMetadata(safeIdx, true);
    return;
  }
  const travel = getExplorerScrollSpan();
  const targetProgress = safeIdx / Math.max(1, PRODUCT_EXPLORER_MODULES.length - 1);
  const startY = Math.max(0, metrics.explorerTop - 88);
  const targetY = startY + targetProgress * travel;
  window.scrollTo({ top: targetY, behavior: 'smooth' });
}

/* ==========================================================================
   5. TOURNAMENT NETWORK SPOTLIGHT (3 DISCIPLINES + 4 WORKFLOW STAGES)
   ========================================================================== */
function renderWorkflowSteps() {
  if (!dom.workflowSteps) return;
  dom.workflowSteps.innerHTML = TOURNAMENT_WORKFLOW_STAGES.map((stage, idx) => {
    const active = idx === state.tournamentStageIdx;
    return `
      <button
        type="button"
        class="gd-workflow-btn${active ? ' is-active' : ''}"
        role="tab"
        aria-selected="${active}"
        data-workflow-idx="${idx}"
      >
        <span class="gd-workflow-num gd-tabular">${escapeHtml(stage.step)}</span>
        <span>${escapeHtml(stage.label)}</span>
      </button>
    `;
  }).join('');
}

function scrollToTournamentStage(stageIdx) {
  const safeIdx = Math.max(0, Math.min(TOURNAMENT_WORKFLOW_STAGES.length - 1, Number(stageIdx) || 0));
  if (!isDesktopMotionActive() || !dom.arenaRunway) {
    setTournamentStage(safeIdx, true);
    return;
  }
  const stops = [0.06, 0.30, 0.56, 0.92];
  const arenaStart = metrics.arenaRunwayTop - 80;
  const arenaSpan = getArenaScrollSpan();
  state.tournamentManualLockY = null;
  window.scrollTo({ top: Math.round(arenaStart + stops[safeIdx] * arenaSpan), behavior: 'smooth' });
}

function setTournamentStage(stageIdx, fromManual = false) {
  const safeIdx = Math.max(0, Math.min(TOURNAMENT_WORKFLOW_STAGES.length - 1, Number(stageIdx) || 0));
  state.tournamentStageIdx = safeIdx;
  if (fromManual) {
    state.tournamentManualLockY = window.scrollY || 0;
  }
  const stage = getTournamentStage(safeIdx);

  if (dom.workflowSteps) {
    dom.workflowSteps.querySelectorAll('[data-workflow-idx]').forEach((btn) => {
      const active = Number(btn.dataset.workflowIdx) === safeIdx;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  if (dom.stagePrev) dom.stagePrev.disabled = safeIdx === 0;
  if (dom.stageNext) dom.stageNext.disabled = safeIdx === TOURNAMENT_WORKFLOW_STAGES.length - 1;

  if (dom.stageHeadline) dom.stageHeadline.textContent = stage.headline;
  if (dom.stageSummary) dom.stageSummary.textContent = stage.summary;
  if (dom.stageStatus) dom.stageStatus.textContent = stage.statusText;

  if (dom.h2hStage) {
    dom.h2hStage.setAttribute('data-vs-state', stage.vsState);
    dom.h2hStage.classList.toggle('is-spotlight', stage.emphasis === 'h2h');
  }
  if (dom.bracketPanel) {
    dom.bracketPanel.classList.toggle('is-spotlight', stage.emphasis === 'bracket');
  }
  if (dom.leaderboardPanel) {
    dom.leaderboardPanel.classList.toggle('is-spotlight', stage.emphasis === 'leaderboard');
  }
  if (fromManual && dom.workflowProgressFill) {
    const ratio = (safeIdx + 1) / TOURNAMENT_WORKFLOW_STAGES.length;
    dom.workflowProgressFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
  }
}

function renderTournamentDiscipline(disciplineId) {
  const data = getTournamentDiscipline(disciplineId);
  state.disciplineId = data.id;

  dom.disciplineBtns.forEach((btn) => {
    const active = btn.dataset.discipline === data.id;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  syncSegIndicator(dom.disciplineBtns[0]?.closest('.gd-seg-group'));

  if (dom.disciplineSubtitle) dom.disciplineSubtitle.textContent = data.subtitle;
  if (dom.clubAMono) dom.clubAMono.textContent = data.clubA.monogram;
  if (dom.clubAName) dom.clubAName.textContent = data.clubA.name;
  if (dom.clubACity) dom.clubACity.textContent = `${data.clubA.city} · مجموعه میزبان نمونه`;
  if (dom.clubARoster) dom.clubARoster.textContent = data.clubA.roster;
  if (dom.clubARecord) dom.clubARecord.textContent = data.clubA.record;

  if (dom.clubBMono) dom.clubBMono.textContent = data.clubB.monogram;
  if (dom.clubBName) dom.clubBName.textContent = data.clubB.name;
  if (dom.clubBCity) dom.clubBCity.textContent = `${data.clubB.city} · گیم‌نت مقابل نمونه`;
  if (dom.clubBRoster) dom.clubBRoster.textContent = data.clubB.roster;
  if (dom.clubBRecord) dom.clubBRecord.textContent = data.clubB.record;

  if (dom.arenaFormat) dom.arenaFormat.textContent = data.formatLabel;
  if (dom.arenaMode) dom.arenaMode.textContent = data.matchMode;
  if (dom.arenaPrize) dom.arenaPrize.textContent = data.prizeSummary;

  if (dom.brS1A) dom.brS1A.textContent = data.bracket.semi1.a;
  if (dom.brS1B) dom.brS1B.textContent = data.bracket.semi1.b;
  if (dom.brS1SA) dom.brS1SA.textContent = data.bracket.semi1.scoreA;
  if (dom.brS1SB) dom.brS1SB.textContent = data.bracket.semi1.scoreB;
  if (dom.brS2A) dom.brS2A.textContent = data.bracket.semi2.a;
  if (dom.brS2B) dom.brS2B.textContent = data.bracket.semi2.b;
  if (dom.brS2SA) dom.brS2SA.textContent = data.bracket.semi2.scoreA;
  if (dom.brS2SB) dom.brS2SB.textContent = data.bracket.semi2.scoreB;
  if (dom.brFinalA) dom.brFinalA.textContent = data.bracket.final.a;
  if (dom.brFinalB) dom.brFinalB.textContent = data.bracket.final.b;
  if (dom.brFinalStatus) dom.brFinalStatus.textContent = data.bracket.final.status;

  if (dom.leaderboardBody) {
    dom.leaderboardBody.innerHTML = data.leaderboard
      .map(
        (row) => `
          <tr class="${row.rank === 1 ? 'is-top' : ''}">
            <td>
              <span class="gd-lb-rank gd-tabular">${toPersianDigit(row.rank)}</span>
              <span>${escapeHtml(row.club)}</span>
            </td>
            <td class="gd-tabular">${escapeHtml(row.points)}</td>
            <td class="gd-tabular">${escapeHtml(row.wins)} / ${escapeHtml(row.losses)}</td>
            <td class="gd-tabular">${escapeHtml(row.winRate)}</td>
          </tr>
        `
      )
      .join('');
  }
}

/* ==========================================================================
   6. PRICING, "FIND YOUR PLAN" & DIFF-FILTERED COMPARISON MATRIX
   ========================================================================== */
function renderPlanFinder() {
  if (!dom.finderOptions) return;
  dom.finderOptions.innerHTML = PLAN_FINDER_NEEDS.map((need) => {
    const selected = state.selectedNeeds.has(need.id);
    return `
      <button
        type="button"
        class="gd-finder-chip${selected ? ' is-selected' : ''}"
        aria-pressed="${selected}"
        data-need-id="${escapeHtml(need.id)}"
      >
        <span class="gd-finder-check" aria-hidden="true">${selected ? '✓' : ''}</span>
        <span>${escapeHtml(need.label)}</span>
      </button>
    `;
  }).join('');

  const match = recommendPlansForNeeds(Array.from(state.selectedNeeds));
  if (dom.finderSummary) dom.finderSummary.textContent = match.summaryText;
  if (dom.finderReset) dom.finderReset.hidden = state.selectedNeeds.size === 0;

  if (dom.pricingGrid) {
    const hasFilter = state.selectedNeeds.size > 0;
    tierCardEls.forEach((card) => {
      const tierId = card.dataset.tierCard;
      const isMatch = match.matchingTierIds.includes(tierId);
      const isPrimary = hasFilter && match.primaryTierId === tierId;
      card.classList.toggle('is-recommended', isPrimary);
      card.classList.toggle('is-dimmed', hasFilter && !isMatch);
    });
  }
}

function renderPricingCards() {
  if (!dom.pricingGrid) return;
  dom.pricingGrid.innerHTML = SUBSCRIPTION_TIERS.map((tier) => {
    const isUltimate = tier.featured;
    const isSelected = tier.id === state.selectedTierId;
    const kickerText = isUltimate ? 'دسترسی کامل به تمام امکانات' : '';
    const catalogPlan = getPlanById(tier.id);
    const priceText = catalogPlan ? formatToman(catalogPlan.monthlyPrice) : tier.pricePlaceholder;
    const termText = catalogPlan ? catalogPlan.termLabel : tier.termPlaceholder;

    return `
      <article
        class="gd-tier-card gd-glint-surface${isUltimate ? ' is-featured' : ''}${isSelected ? ' is-selected' : ''}"
        data-tier-card="${escapeHtml(tier.id)}"
      >
        <div class="gd-tier-kicker">${escapeHtml(kickerText)}</div>
        <h3 class="gd-tier-name">${escapeHtml(tier.persianName)}</h3>
        <p class="gd-tier-sub">${escapeHtml(tier.subtitle)}</p>

        <div class="gd-tier-placeholder">
          <strong class="gd-tabular">${escapeHtml(priceText)}</strong>
          <span>${escapeHtml(termText)}</span>
        </div>

        <p class="gd-tier-summary">${escapeHtml(tier.summary)}</p>

        <ul class="gd-tier-list">
          ${tier.highlights
            .map(
              (item) => `
                <li class="${item.included ? '' : 'is-excluded'}">
                  <span class="gd-tier-mark" aria-hidden="true">${item.included ? '✓' : '—'}</span>
                  <span>${escapeHtml(item.label)}</span>
                </li>
              `
            )
            .join('')}
        </ul>

        <button
          type="button"
          class="gd-btn ${isUltimate ? 'gd-btn-primary' : 'gd-btn-secondary'} gd-tier-cta"
          data-add-to-cart="${escapeHtml(tier.id)}"
        >افزودن به سبد خرید</button>
        <div class="gd-glass-glint" aria-hidden="true"></div>
      </article>
    `;
  }).join('');
  tierCardEls = Array.from(dom.pricingGrid.querySelectorAll('[data-tier-card]'));
}

function selectTier(tierId) {
  const summary = getTierCapabilitiesSummary(tierId);
  state.selectedTierId = summary.tierId;

  if (dom.inspectorPlanName) dom.inspectorPlanName.textContent = `پلن ${summary.persianName}`;
  if (dom.inspectorPlanCount) {
    dom.inspectorPlanCount.textContent = `${toPersianDigit(summary.includedCount)} از ${toPersianDigit(summary.totalCount)} قابلیت فعال`;
  }

  dom.planSwitchBtns.forEach((btn) => {
    const active = btn.dataset.selectTier === summary.tierId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  syncSegIndicator(dom.planSwitchBtns[0]?.closest('.gd-seg-group'));

  tierCardEls.forEach((card) => {
    card.classList.toggle('is-selected', card.dataset.tierCard === summary.tierId);
  });

  highlightSelectedComparisonColumn();
}

function highlightSelectedComparisonColumn() {
  if (!dom.compareTable) return;
  dom.compareTable.querySelectorAll('[data-tier-col]').forEach((cell) => {
    cell.classList.toggle('is-col-selected', cell.dataset.tierCol === state.selectedTierId);
  });
}

function renderComparisonTable() {
  if (!dom.compareBody) return;
  const rows = filterComparisonRows({
    category: state.compareCategory,
    differencesOnly: state.differencesOnly,
  });

  if (rows.length === 0) {
    dom.compareBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding: 24px; color: var(--ink-muted);">
          تمامی قابلیت‌های این دسته‌بندی در هر چهار پلن به‌صورت یکسان فعال هستند.
        </td>
      </tr>
    `;
    return;
  }

  const tierIds = ['standard', 'silver', 'gold', 'ultimate'];
  dom.compareBody.innerHTML = rows
    .map(
      (row) => `
        <tr>
          <td>
            <span class="gd-compare-feat-name">${escapeHtml(row.label)}</span>
            <span class="gd-compare-feat-note">${escapeHtml(row.note)}</span>
          </td>
          ${tierIds
            .map((tid) => {
              const inc = row.tiers[tid] === 'included';
              return `
                <td data-tier-col="${tid}">
                  <span class="${inc ? 'gd-cell-inc' : 'gd-cell-exc'}" aria-label="${inc ? 'شامل این پلن' : 'عدم شمول'}">${inc ? '✓' : '—'}</span>
                </td>
              `;
            })
            .join('')}
        </tr>
      `
    )
    .join('');

  highlightSelectedComparisonColumn();
}

/* ==========================================================================
   7. FAQ ACCORDION & CONSULTATION MODAL
   ========================================================================== */
function applyFaqState(openId) {
  state.openFaqId = openId;
  dom.faqItems.forEach((item) => {
    const isOpen = item.dataset.faqId === openId;
    item.classList.toggle('is-open', isOpen);
    const trigger = item.querySelector('.gd-faq-trigger');
    if (trigger) trigger.setAttribute('aria-expanded', String(isOpen));
  });
}

function clearFormErrors() {
  if (!dom.inquiryForm) return;
  dom.inquiryForm.querySelectorAll('[data-error-for]').forEach((el) => {
    el.textContent = '';
  });
  if (dom.formServerError) dom.formServerError.textContent = '';
}

function setModalTierSelection(tierId = 'ultimate') {
  const validIds = new Set(['standard', 'silver', 'gold', 'ultimate']);
  const nextId = validIds.has(tierId) ? tierId : 'ultimate';
  if (dom.tierSelect) dom.tierSelect.value = nextId;
  dom.planPicker?.querySelectorAll('[data-modal-tier]').forEach((btn) => {
    const active = btn.dataset.modalTier === nextId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function setContactChannelSelection(channel = 'phone') {
  const nextChannel = ['phone', 'telegram', 'whatsapp'].includes(channel) ? channel : 'phone';
  if (dom.contactChannelInput) dom.contactChannelInput.value = nextChannel;
  dom.channelPicker?.querySelectorAll('[data-contact-channel]').forEach((btn) => {
    const active = btn.dataset.contactChannel === nextChannel;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function renderLogoPreviewState() {
  const hasLogo = Boolean(uploadedLogoDataUrl);
  dom.logoDropzone?.classList.toggle('has-logo', hasLogo);
  if (dom.logoPreviewImg) {
    dom.logoPreviewImg.hidden = !hasLogo;
    dom.logoPreviewImg.src = hasLogo ? uploadedLogoDataUrl : '';
  }
  if (dom.logoPlaceholderIcon) dom.logoPlaceholderIcon.hidden = hasLogo;
  if (dom.logoRemoveBtn) dom.logoRemoveBtn.hidden = !hasLogo;
  if (dom.logoPickBtn) dom.logoPickBtn.textContent = hasLogo ? 'تغییر لوگو' : 'انتخاب لوگو';
  if (dom.logoTitle) {
    dom.logoTitle.textContent = hasLogo
      ? `لوگو آماده ثبت است (${uploadedLogoName || 'تصویر انتخاب‌شده'})`
      : 'لوگوی گیم‌نت خود را آپلود کنید (اختیاری)';
  }
  if (dom.logoSub) {
    dom.logoSub.textContent = hasLogo
      ? 'لوگو به‌صورت خودکار بهینه‌سازی شده و همراه سفارش شما برای تیم راه‌اندازی ارسال می‌شود.'
      : 'برای شخصی‌سازی پنل و فاکتورها · تصویر را اینجا بکشید یا انتخاب کنید (PNG / JPG / WebP)';
  }
}

function clearUploadedLogo() {
  uploadedLogoDataUrl = '';
  uploadedLogoName = '';
  if (dom.logoInput) dom.logoInput.value = '';
  renderLogoPreviewState();
}

function processLogoFile(file) {
  const logoErrEl = dom.inquiryForm?.querySelector('[data-error-for="logo"]');
  if (logoErrEl) logoErrEl.textContent = '';
  if (!file) return;

  const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
  if (!allowedTypes.has(file.type)) {
    if (logoErrEl) logoErrEl.textContent = 'فقط فایل‌های تصویری با فرمت PNG، JPG یا WebP مجاز هستند.';
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    if (logoErrEl) logoErrEl.textContent = 'حجم فایل انتخابی نباید بیشتر از ۵ مگابایت باشد.';
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || 1) * scale));
        const targetH = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const preferredMime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        let dataUrl = canvas.toDataURL(preferredMime, 0.88);
        let check = validateLogoDataUrl(dataUrl);
        if (!check.ok) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          check = validateLogoDataUrl(dataUrl);
        }
        if (!check.ok) {
          if (logoErrEl) logoErrEl.textContent = check.error;
          return;
        }
        uploadedLogoDataUrl = check.value;
        uploadedLogoName = String(file.name || 'logo').slice(0, 40);
        renderLogoPreviewState();
      } catch {
        if (logoErrEl) logoErrEl.textContent = 'امکان پردازش این تصویر وجود ندارد. لطفاً تصویر دیگری انتخاب کنید.';
      }
    };
    img.onerror = () => {
      if (logoErrEl) logoErrEl.textContent = 'فایل انتخابی یک تصویر معتبر نیست.';
    };
    img.src = String(reader.result || '');
  };
  reader.onerror = () => {
    if (logoErrEl) logoErrEl.textContent = 'خطا در خواندن فایل لوگو.';
  };
  reader.readAsDataURL(file);
}

function resetInquiryInteractiveState(tierId) {
  setModalTierSelection(tierId);
  setContactChannelSelection('phone');
  selectedInquiryFeatures.clear();
  dom.featurePicker?.querySelectorAll('[data-feature-id]').forEach((btn) => {
    btn.classList.remove('is-active');
    btn.setAttribute('aria-pressed', 'false');
  });
  clearUploadedLogo();
}

function openInquiryModal(tierId = state.selectedTierId || 'ultimate') {
  if (!dom.modalBackdrop) return;
  state.lastFocusedEl = document.activeElement;
  state.modalOpen = true;
  document.body.classList.add('gd-modal-open');
  dom.modalBackdrop.classList.add('is-open');
  dom.modalBackdrop.setAttribute('aria-hidden', 'false');

  if (dom.inquiryForm) dom.inquiryForm.hidden = false;
  if (dom.inquirySuccess) dom.inquirySuccess.hidden = true;
  clearFormErrors();
  setModalTierSelection(tierId);

  window.setTimeout(() => {
    document.getElementById('gdFullName')?.focus();
  }, 50);
}

function closeInquiryModal() {
  if (!dom.modalBackdrop || !state.modalOpen) return;
  state.modalOpen = false;
  document.body.classList.remove('gd-modal-open');
  dom.modalBackdrop.classList.remove('is-open');
  dom.modalBackdrop.setAttribute('aria-hidden', 'true');
  if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
    state.lastFocusedEl.focus();
  }
}

function setMobileMenu(open) {
  state.mobileMenuOpen = Boolean(open);
  if (dom.mobileDrawer) {
    dom.mobileDrawer.classList.toggle('is-open', state.mobileMenuOpen);
    dom.mobileDrawer.setAttribute('aria-hidden', String(!state.mobileMenuOpen));
  }
  if (dom.menuToggle) {
    dom.menuToggle.setAttribute('aria-expanded', String(state.mobileMenuOpen));
  }
}

/* ==========================================================================
   8. HIGH-PERFORMANCE SCROLL CHOREOGRAPHY ENGINE
   Zero layout reads during scroll · Immediate response · Exact upward reversal
   ========================================================================== */
function getDocTop(el) {
  if (!el) return 0;
  return el.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0);
}

function measureLayout() {
  metrics.vw = window.innerWidth || 1440;
  metrics.vh = window.innerHeight || 900;
  metrics.docMax = Math.max(1, document.documentElement.scrollHeight - metrics.vh);

  if (dom.heroSection) {
    metrics.heroTop = getDocTop(dom.heroSection);
    metrics.heroH = dom.heroSection.offsetHeight || 900;
  }
  if (dom.heroSticky) {
    metrics.heroStickyH = dom.heroSticky.offsetHeight || metrics.vh;
  }
  if (dom.psSection) {
    metrics.psTop = getDocTop(dom.psSection);
    metrics.psH = dom.psSection.offsetHeight || 900;
  }
  if (dom.explorerRunway) {
    metrics.explorerTop = getDocTop(dom.explorerRunway);
    metrics.explorerRunwayH = dom.explorerRunway.offsetHeight || 1600;
  }
  if (dom.explorerSticky) {
    metrics.explorerStickyH = dom.explorerSticky.offsetHeight || 720;
  }
  if (dom.capabilitiesSection) {
    metrics.capTop = getDocTop(dom.capabilitiesSection);
    metrics.capH = dom.capabilitiesSection.offsetHeight || 900;
  }
  if (dom.arenaSection) {
    metrics.arenaTop = getDocTop(dom.arenaSection);
    metrics.arenaH = dom.arenaSection.offsetHeight || 900;
  }
  if (dom.arenaRunway) {
    metrics.arenaRunwayTop = getDocTop(dom.arenaRunway);
    metrics.arenaRunwayH = dom.arenaRunway.offsetHeight || 1600;
  }
  if (dom.arenaSticky) {
    metrics.arenaStickyH = dom.arenaSticky.offsetHeight || 740;
  }
  if (dom.pricingGrid) {
    metrics.pricingTop = getDocTop(dom.pricingGrid);
    metrics.pricingH = dom.pricingGrid.offsetHeight || 500;
  }

  // Invalidate dirty-checks so newly measured layout updates immediately
  motionCache.lastDocRatio = -1;
  motionCache.lastHeroP = -1;
  motionCache.lastPsP = -1;
  motionCache.lastExP = -1;
  motionCache.lastCapP = -1;
  motionCache.lastArenaP = -1;
  motionCache.lastPricingP = -1;
}

function resetStaticFallback() {
  if (dom.heroLine1) dom.heroLine1.style.transform = '';
  if (dom.heroLine2) dom.heroLine2.style.transform = '';
  if (dom.heroCopy) {
    dom.heroCopy.style.transform = '';
    dom.heroCopy.style.opacity = '';
  }
  if (dom.heroStage) dom.heroStage.style.transform = '';
  if (dom.heroBackplate) dom.heroBackplate.style.transform = '';
  if (dom.heroRim) dom.heroRim.style.transform = '';
  if (dom.heroSpotlight) {
    dom.heroSpotlight.style.transform = '';
    dom.heroSpotlight.style.opacity = '';
  }
  if (dom.heroScope) dom.heroScope.style.opacity = '';
  if (dom.baStudio) dom.baStudio.style.transform = '';
  if (dom.exSweepBeam) dom.exSweepBeam.style.opacity = '0';
  if (dom.marqueeCard) dom.marqueeCard.style.transform = '';
  if (dom.marqueeCopy) dom.marqueeCopy.style.transform = '';
  if (dom.marqueeVisual) dom.marqueeVisual.style.transform = '';
  dom.editorialBlocks.forEach((b) => {
    b.style.transform = '';
    b.style.opacity = '';
  });
  if (dom.clubACard) dom.clubACard.style.transform = '';
  if (dom.clubBCard) {
    dom.clubBCard.style.transform = '';
    dom.clubBCard.style.opacity = '';
  }
  if (dom.vsEmblem) {
    dom.vsEmblem.style.transform = '';
    dom.vsEmblem.style.opacity = '';
  }
  if (dom.vsPathRight) dom.vsPathRight.style.strokeDashoffset = '';
  if (dom.vsPathLeft) dom.vsPathLeft.style.strokeDashoffset = '';
  if (dom.h2hStage) dom.h2hStage.style.transform = '';
  if (dom.bracketPanel) {
    dom.bracketPanel.style.transform = '';
    dom.bracketPanel.style.opacity = '';
  }
  bracketPaths.forEach((p) => {
    p.style.strokeDashoffset = '';
  });
  if (dom.leaderboardPanel) {
    dom.leaderboardPanel.style.transform = '';
    dom.leaderboardPanel.style.opacity = '';
  }
  if (dom.pricingGrid) dom.pricingGrid.classList.add('is-settled');
  tierCardEls.forEach((card) => {
    card.style.transform = '';
    card.style.opacity = '';
  });
  applyExplorerMetadata(state.explorerModuleIndex, true);
}

function updateOnScroll() {
  scrollRafId = null;
  const scrollY = window.scrollY || window.pageYOffset || 0;
  const docRatio = clamp01(scrollY / metrics.docMax);

  if (dom.header) {
    dom.header.classList.toggle('is-scrolled', scrollY > 18);
  }
  if (dom.scrollProgressBar) {
    dom.scrollProgressBar.style.transform = `scaleX(${docRatio.toFixed(4)})`;
  }

  if (!isMotionAllowed()) {
    resetStaticFallback();
    return;
  }

  // 1. Dynamic 3-Orb Ambient Background Lighting & Depth (GPU translate3d only)
  if (Math.abs(docRatio - motionCache.lastDocRatio) > 0.0006) {
    motionCache.lastDocRatio = docRatio;
    const amb = computeAmbientState(docRatio);
    if (dom.ambientOrb1) {
      dom.ambientOrb1.style.transform = `translate3d(${amb.orb1X}vw, ${amb.orb1Y}vh, 0)`;
    }
    if (dom.ambientOrb2) {
      dom.ambientOrb2.style.transform = `translate3d(${amb.orb2X}vw, ${amb.orb2Y}vh, 0)`;
    }
    if (dom.ambientOrb3) {
      dom.ambientOrb3.style.transform = `translate3d(${amb.orb3X}vw, ${amb.orb3Y}vh, 0)`;
    }
    if (dom.ambientMesh) {
      dom.ambientMesh.style.transform = `translate3d(0, ${amb.depthShiftY}px, 0)`;
    }
  }

  const desktopMotion = isDesktopMotionActive();

  // 2. Sticky Hero Cinematic Reveal (Kinetic RTL headline split + 3D perspective dashboard expansion)
  if (desktopMotion && dom.heroSection) {
    const heroSpan = Math.max(320, metrics.heroH - metrics.heroStickyH);
    const heroP = clamp01((scrollY - metrics.heroTop) / heroSpan);
    if (Math.abs(heroP - motionCache.lastHeroP) > 0.0008) {
      motionCache.lastHeroP = heroP;
      const hs = computeCommercialHeroMotion(heroP);
      motionCache.heroScroll = hs;

      if (dom.heroLine1) {
        dom.heroLine1.style.transform = `translate3d(${hs.line1X}px, 0, 0)`;
      }
      if (dom.heroLine2) {
        dom.heroLine2.style.transform = `translate3d(${hs.line2X}px, 0, 0)`;
      }
      if (dom.heroCopy) {
        dom.heroCopy.style.transform = `translate3d(0, ${hs.copyY}px, 0) scale(${hs.copyScale})`;
        dom.heroCopy.style.opacity = String(hs.copyOpacity);
      }
      if (dom.heroBackplate) {
        dom.heroBackplate.style.transform = `translate3d(0, ${hs.backplateY}px, 0) scale(${hs.backplateScale})`;
      }
      if (dom.heroRim) {
        dom.heroRim.style.transform = `translate3d(${hs.rimShiftX}%, 0, 0)`;
      }
      if (dom.heroSpotlight) {
        dom.heroSpotlight.style.transform = `translateX(-50%) scale(${hs.spotlightScale})`;
        dom.heroSpotlight.style.opacity = String(hs.spotlightOpacity);
      }
      if (dom.heroScope) {
        dom.heroScope.style.opacity = String(hs.scopeOpacity);
      }
      applyHeroStageTransform();
    }
  }

  // 3. Before / After Studio 3D Unfold + Dramatic Comparison Curtain Wipe
  if (desktopMotion && dom.baStudio) {
    const psStart = metrics.psTop - metrics.vh * 0.82;
    const psSpan = Math.max(420, metrics.vh * 0.96);
    const psP = clamp01((scrollY - psStart) / psSpan);
    if (Math.abs(psP - motionCache.lastPsP) > 0.0008) {
      motionCache.lastPsP = psP;
      const ba = computeBeforeAfterMotion(psP, state.baUserInteracted);
      dom.baStudio.style.transform =
        `perspective(1600px) rotateX(${ba.studioRotateX}deg) translate3d(0, ${ba.studioY}px, 0) scale(${ba.studioScale})`;
      if (ba.autoSplit !== null && state.baMode === 'split') {
        updateBeforeAfter(ba.autoSplit, 'split', false);
      }
    }
  }

  // 4. Scroll-Linked Product Explorer (Desktop Sticky Runway -> 6 GPU Cross-Glide Layers + Optical Sweep + Living Camera)
  if (desktopMotion && dom.explorerRunway && exLayerEls.length > 0) {
    const exStart = metrics.explorerTop - 92;
    const exSpan = getExplorerScrollSpan();
    const exP = clamp01((scrollY - exStart) / exSpan);
    if (Math.abs(exP - motionCache.lastExP) > 0.0008) {
      motionCache.lastExP = exP;
      const es = computeExplorerScrollState(exP, PRODUCT_EXPLORER_MODULES.length);

      if (dom.explorerProgressFill) {
        const fillScale = Math.max(1 / PRODUCT_EXPLORER_MODULES.length, es.progress);
        dom.explorerProgressFill.style.transform = `scaleY(${fillScale.toFixed(4)})`;
      }
      if (dom.exCamera) {
        dom.exCamera.style.transform =
          `translate3d(${es.cameraX}%, ${es.cameraY}%, 0) scale(${es.cameraScale})`;
      }
      if (dom.exSweepBeam) {
        dom.exSweepBeam.style.opacity = String(es.sweepOpacity);
        dom.exSweepBeam.style.transform = `translate3d(${es.sweepX}%, 0, 0)`;
      }

      for (let i = 0; i < es.layers.length; i++) {
        const layer = es.layers[i];
        const el = exLayerEls[i];
        if (!el) continue;
        el.classList.toggle('is-visible', layer.visible);
        if (layer.visible) {
          el.style.opacity = String(layer.opacity);
          el.style.transform = `translate3d(${layer.slideX}px, 0, 0)`;
        } else {
          el.style.opacity = '0';
        }
      }

      if (es.activeIndex !== state.explorerModuleIndex) {
        applyExplorerMetadata(es.activeIndex, false);
      }
    }
  }

  // 5. Capabilities 3D Hall Marquee Dual-Layer Parallax + Reversible Editorial Ledger Depth
  if (desktopMotion && dom.capabilitiesSection) {
    const capStart = metrics.capTop - metrics.vh * 0.84;
    const capSpan = Math.max(460, metrics.capH * 0.85);
    const capP = clamp01((scrollY - capStart) / capSpan);
    if (Math.abs(capP - motionCache.lastCapP) > 0.0008) {
      motionCache.lastCapP = capP;
      const cm = computeCapabilitiesMotion(capP, dom.editorialBlocks.length || 4);
      if (dom.marqueeCard) {
        dom.marqueeCard.style.transform =
          `perspective(1600px) rotateX(${cm.marqueeRotateX}deg) rotateY(${cm.marqueeRotateY}deg) translate3d(0, ${cm.marqueeY}px, 0) scale(${cm.marqueeScale})`;
      }
      if (dom.marqueeCopy) {
        dom.marqueeCopy.style.transform = `translate3d(0, ${cm.copyParallaxY}px, 0)`;
      }
      if (dom.marqueeVisual && !dom.marqueeVisual.matches(':hover')) {
        dom.marqueeVisual.style.transform = `translate3d(0, ${cm.visualParallaxY}px, 0)`;
      }
      for (let i = 0; i < dom.editorialBlocks.length; i++) {
        const block = dom.editorialBlocks[i];
        const b = cm.blocks[i];
        if (!block || !b) continue;
        block.style.transform = `translate3d(0, ${b.y}px, 0) scale(${b.scale})`;
        block.style.opacity = String(b.opacity);
      }
    }
  }

  // 6. Tournament Network Sticky Arena Choreography (Club A -> Challenger + VS Laser -> Bracket -> Champion Leaderboard)
  if (desktopMotion && dom.arenaRunway) {
    const arenaStart = metrics.arenaRunwayTop - 80;
    const arenaSpan = getArenaScrollSpan();
    const arenaP = clamp01((scrollY - arenaStart) / arenaSpan);
    if (Math.abs(arenaP - motionCache.lastArenaP) > 0.0008) {
      motionCache.lastArenaP = arenaP;
      const ts = computeSceneFourTournament(arenaP);

      if (dom.clubACard) {
        dom.clubACard.style.transform = `translate3d(${ts.homeCenterOffsetPct}%, 0, 0) scale(${ts.homeScale})`;
      }
      if (dom.clubBCard) {
        dom.clubBCard.style.transform = `translate3d(${ts.challengerOffsetX}px, 0, 0) scale(${ts.challengerScale})`;
        dom.clubBCard.style.opacity = String(ts.challengerOpacity);
      }
      if (dom.vsEmblem) {
        dom.vsEmblem.style.transform = `scale(${ts.vsScale})`;
        dom.vsEmblem.style.opacity = String(ts.vsOpacity);
      }
      const vsDash = ((ts.vsDashOffset / 120) * 45).toFixed(1);
      if (dom.vsPathRight) dom.vsPathRight.style.strokeDashoffset = vsDash;
      if (dom.vsPathLeft) dom.vsPathLeft.style.strokeDashoffset = vsDash;

      if (dom.h2hStage) {
        dom.h2hStage.style.transform = `translate3d(0, ${ts.h2hShiftY}px, 0) scale(${ts.h2hScale})`;
      }
      if (dom.bracketPanel) {
        dom.bracketPanel.style.transform = `translate3d(0, ${ts.bracketY}px, 0) scale(${ts.bracketScale})`;
        dom.bracketPanel.style.opacity = String(ts.bracketOpacity);
      }
      bracketPaths.forEach((path) => {
        path.style.strokeDashoffset = String(ts.bracketDashOffset);
      });
      if (dom.leaderboardPanel) {
        dom.leaderboardPanel.style.transform = `translate3d(0, ${ts.leaderboardY}px, 0)`;
        dom.leaderboardPanel.style.opacity = String(ts.leaderboardOpacity);
      }
      if (dom.championCard) {
        dom.championCard.classList.toggle('is-champion-lit', ts.championHighlight >= 0.72);
      }

      const manualLocked =
        state.tournamentManualLockY !== null && Math.abs(scrollY - state.tournamentManualLockY) < 120;
      if (!manualLocked) {
        state.tournamentManualLockY = null;
        if (dom.workflowProgressFill) {
          dom.workflowProgressFill.style.transform = `scaleX(${Math.max(0.14, arenaP).toFixed(3)})`;
        }
        if (ts.beatIndex !== state.tournamentStageIdx) {
          setTournamentStage(ts.beatIndex, false);
        }
      }
    }
  }

  // 7. Pricing 4-Card 3D Monolith Scroll Fan-Out (Settles Stationary at progress >= 0.85)
  if (desktopMotion && dom.pricingGrid && tierCardEls.length === 4) {
    const pricingStart = metrics.pricingTop - metrics.vh * 0.82;
    const pricingSpan = Math.max(340, metrics.vh * 0.56);
    const pricingP = clamp01((scrollY - pricingStart) / pricingSpan);
    if (Math.abs(pricingP - motionCache.lastPricingP) > 0.0008) {
      motionCache.lastPricingP = pricingP;
      const ps = computeSceneFivePricing(pricingP);
      dom.pricingGrid.classList.toggle('is-settled', ps.settled);

      for (let i = 0; i < tierCardEls.length; i++) {
        const card = tierCardEls[i];
        const c = ps.cards[i];
        if (!card || !c) continue;
        if (ps.settled) {
          card.style.transform = '';
          card.style.opacity = '';
        } else {
          card.style.transform =
            `translate3d(${c.offsetX}px, ${c.offsetY}px, 0) rotateY(${c.rotateY}deg) scale(${c.scale})`;
          card.style.opacity = String(c.opacity);
        }
      }
    }
  } else if (dom.pricingGrid) {
    dom.pricingGrid.classList.add('is-settled');
  }
}

function scheduleScrollUpdate() {
  if (scrollRafId !== null) return;
  scrollRafId = window.requestAnimationFrame(updateOnScroll);
}

function scheduleResizeUpdate() {
  if (resizeRafId !== null) return;
  resizeRafId = window.requestAnimationFrame(() => {
    resizeRafId = null;
    measureLayout();
    syncAllSegIndicators();
    syncExplorerNavIndicator();
    if (!isDesktopMotionActive()) {
      resetStaticFallback();
    }
    updateOnScroll();
  });
}

function initObservers() {
  const reveals = Array.from(document.querySelectorAll('.gd-reveal, .gd-reveal-stagger'));
  if (!('IntersectionObserver' in window) || reducedMotionQuery.matches) {
    reveals.forEach((el) => el.classList.add('is-visible'));
  } else {
    const revealObs = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 }
    );
    reveals.forEach((el) => revealObs.observe(el));
  }

  const sections = Array.from(document.querySelectorAll('section[data-section]'));
  if ('IntersectionObserver' in window && sections.length > 0) {
    const navObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.getAttribute('data-section');
          state.activeNavTarget = id;
          let matchedLink = null;
          dom.navLinks.forEach((link) => {
            const active = link.dataset.navTarget === id;
            link.classList.toggle('is-active', active);
            if (active) matchedLink = link;
          });
          syncNavIndicator(matchedLink);
        }
      },
      { rootMargin: '-30% 0px -56% 0px', threshold: 0 }
    );
    sections.forEach((sec) => navObs.observe(sec));
  }

  if ('ResizeObserver' in window && document.body) {
    const ro = new ResizeObserver(() => {
      scheduleResizeUpdate();
    });
    ro.observe(document.body);
  }
}

/* ==========================================================================
   9. POINTER-RESPONSIVE DEPTH, GLASS REFLECTIONS & MAGNETIC BUTTONS
   ========================================================================== */
function attachGlassGlint(el, tiltDeg = 0) {
  if (!el) return;
  el.addEventListener(
    'pointermove',
    (e) => {
      if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      const tilt = computeStageTilt(nx, ny, tiltDeg || 2.0);
      el.style.setProperty('--spot-x', `${tilt.spotX}%`);
      el.style.setProperty('--spot-y', `${tilt.spotY}%`);
      el.style.setProperty('--glint-opacity', '1');
      if (tiltDeg > 0) {
        el.style.transform = `perspective(1200px) rotateX(${tilt.rotateX}deg) rotateY(${tilt.rotateY}deg) translate3d(0, -2px, 0)`;
      }
    },
    { passive: true }
  );
  el.addEventListener('pointerleave', () => {
    el.style.setProperty('--glint-opacity', '0');
    if (tiltDeg > 0) {
      el.style.transform = '';
    }
  });
}

function initMicroInteractions() {
  if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

  // Hero Dashboard Stage: blended pointer tilt + glass specular reflection
  if (dom.heroStage) {
    dom.heroStage.addEventListener(
      'pointermove',
      (e) => {
        if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
        const rect = dom.heroStage.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        const tilt = computeStageTilt(nx, ny, 2.2);
        motionCache.heroPointer.rotateX = tilt.rotateX;
        motionCache.heroPointer.rotateY = tilt.rotateY;
        dom.heroStage.style.setProperty('--spot-x', `${tilt.spotX}%`);
        dom.heroStage.style.setProperty('--spot-y', `${tilt.spotY}%`);
        dom.heroStage.style.setProperty('--glint-opacity', '1');
        applyHeroStageTransform();
      },
      { passive: true }
    );
    dom.heroStage.addEventListener('pointerleave', () => {
      motionCache.heroPointer.rotateX = 0;
      motionCache.heroPointer.rotateY = 0;
      dom.heroStage.style.setProperty('--glint-opacity', '0');
      applyHeroStageTransform();
    });
  }

  // 3D Hall Designer Marquee Visual: subtle pointer tilt + glass glint
  attachGlassGlint(dom.marqueeVisual, 2.4);

  // Explorer Frame & Glass Surface Cards (Club cards + Pricing cards)
  attachGlassGlint(dom.explorerFrame, 0);
  document.querySelectorAll('.gd-glint-surface').forEach((el) => attachGlassGlint(el, 0));

  // Restrained magnetic hover on primary CTAs
  document.querySelectorAll('.gd-magnetic').forEach((btn) => {
    btn.addEventListener(
      'pointermove',
      (e) => {
        if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
        const rect = btn.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        const { tx, ty } = computeMagneticOffset(nx, ny, 4.5);
        btn.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      },
      { passive: true }
    );
    btn.addEventListener('pointerleave', () => {
      btn.style.transform = '';
    });
  });
}

/* ==========================================================================
   10. EVENT BINDINGS
   ========================================================================== */
function bindEvents() {
  window.addEventListener('scroll', scheduleScrollUpdate, { passive: true });
  window.addEventListener('resize', scheduleResizeUpdate, { passive: true });

  if (typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', () => {
      measureLayout();
      if (reducedMotionQuery.matches) resetStaticFallback();
      else updateOnScroll();
    });
  }

  // Theme toggle
  dom.themeToggle?.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
  });

  // Mobile menu
  dom.menuToggle?.addEventListener('click', () => setMobileMenu(!state.mobileMenuOpen));
  document.querySelectorAll('[data-mobile-link]').forEach((link) => {
    link.addEventListener('click', () => setMobileMenu(false));
  });

  // Smooth anchor scrolling for user clicks only
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const targetId = anchor.getAttribute('href').slice(1);
      if (!targetId) return;
      const targetEl = document.getElementById(targetId);
      if (!targetEl) return;
      e.preventDefault();
      const top = Math.max(0, targetEl.getBoundingClientRect().top + window.scrollY - 68);
      window.scrollTo({ top, behavior: reducedMotionQuery.matches ? 'auto' : 'smooth' });
    });
  });

  // Hero tabs
  dom.heroTabs.forEach((btn) => {
    btn.addEventListener('click', () => setHeroTab(btn.dataset.heroTab, true));
  });

  // Before / After slider & modes (full 0%..100% pixel-exact pointer capture + keyboard range)
  if (dom.baRange) {
    let baPointerId = null;

    const updateSplitFromPointer = (clientX) => {
      const targetEl = dom.baViewport || dom.baRange;
      const rect = targetEl.getBoundingClientRect();
      const pct = computeComparisonSplitFromPointer(clientX, rect.left, rect.width);
      updateBeforeAfter(pct, 'split', true);
    };

    const stopBaDrag = (e) => {
      if (baPointerId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== baPointerId) return;
      if (dom.baRange.hasPointerCapture?.(baPointerId)) {
        dom.baRange.releasePointerCapture(baPointerId);
      }
      baPointerId = null;
      dom.baStudio?.classList.remove('is-dragging');
    };

    dom.baRange.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      state.baUserInteracted = true;
      baPointerId = e.pointerId;
      dom.baRange.focus({ preventScroll: true });
      dom.baRange.setPointerCapture?.(e.pointerId);
      dom.baStudio?.classList.add('is-dragging');
      updateSplitFromPointer(e.clientX);
    });

    dom.baRange.addEventListener('pointermove', (e) => {
      if (baPointerId === null || e.pointerId !== baPointerId) return;
      updateSplitFromPointer(e.clientX);
    });

    dom.baRange.addEventListener('pointerup', stopBaDrag);
    dom.baRange.addEventListener('pointercancel', stopBaDrag);
    dom.baRange.addEventListener('lostpointercapture', () => {
      baPointerId = null;
      dom.baStudio?.classList.remove('is-dragging');
    });

    dom.baRange.addEventListener('input', (e) => {
      if (baPointerId !== null) return;
      updateBeforeAfter(Number(e.target.value), 'split', true);
    });
  }

  dom.baModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.baMode;
      if (mode === 'before') updateBeforeAfter(100, 'before', true);
      else if (mode === 'after') updateBeforeAfter(0, 'after', true);
      else updateBeforeAfter(50, 'split', true);
    });
  });

  // Interactive Product Explorer + Enlarged Detail Lightbox
  dom.explorerNav?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ex-index]');
    if (!btn) return;
    scrollToExplorerModule(Number(btn.dataset.exIndex));
  });

  dom.exZoomBtn?.addEventListener('click', () => openPreviewLightbox(state.explorerModuleIndex));
  dom.exViewportTrigger?.addEventListener('click', () => openPreviewLightbox(state.explorerModuleIndex));
  dom.closeLightboxBtn?.addEventListener('click', closePreviewLightbox);
  dom.lightboxBackdrop?.addEventListener('click', (e) => {
    if (e.target === dom.lightboxBackdrop) closePreviewLightbox();
  });
  dom.lightboxPrev?.addEventListener('click', () => renderLightboxModule(state.lightboxModuleIndex - 1));
  dom.lightboxNext?.addEventListener('click', () => renderLightboxModule(state.lightboxModuleIndex + 1));
  dom.lightboxZoomToggle?.addEventListener('click', () => {
    applyLightboxZoom(!state.lightboxZoomed, 0.5, 0.5);
  });
  dom.lightboxStage?.addEventListener('click', (e) => {
    if (!dom.lightboxImg) return;
    const rect = dom.lightboxImg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    applyLightboxZoom(!state.lightboxZoomed, nx, ny);
  });
  dom.lightboxStage?.addEventListener(
    'pointermove',
    (e) => {
      if (!state.lightboxZoomed || !dom.lightboxStage) return;
      const rect = dom.lightboxStage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      applyLightboxZoom(true, nx, ny);
    },
    { passive: true }
  );

  // Tournament Disciplines & 4-Stage Workflow
  dom.disciplineBtns.forEach((btn) => {
    btn.addEventListener('click', () => renderTournamentDiscipline(btn.dataset.discipline));
  });

  dom.workflowSteps?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-workflow-idx]');
    if (!btn) return;
    scrollToTournamentStage(Number(btn.dataset.workflowIdx));
  });

  dom.stagePrev?.addEventListener('click', () => scrollToTournamentStage(state.tournamentStageIdx - 1));
  dom.stageNext?.addEventListener('click', () => scrollToTournamentStage(state.tournamentStageIdx + 1));

  dom.jumpToNetworkPricing?.addEventListener('click', () => {
    state.compareCategory = 'network';
    dom.compareTabs.forEach((tab) => {
      const active = tab.dataset.compareCat === 'network';
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    syncSegIndicator(dom.compareTabs[0]?.closest('.gd-seg-group'));
    renderComparisonTable();
    selectTier('gold');
    const target = document.getElementById('pricing');
    if (target) {
      const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 68);
      window.scrollTo({ top, behavior: reducedMotionQuery.matches ? 'auto' : 'smooth' });
    }
  });

  // Plan Finder
  dom.finderOptions?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-need-id]');
    if (!chip) return;
    const id = chip.dataset.needId;
    if (state.selectedNeeds.has(id)) state.selectedNeeds.delete(id);
    else state.selectedNeeds.add(id);
    renderPlanFinder();

    const match = recommendPlansForNeeds(Array.from(state.selectedNeeds));
    if (match.primaryTierId) {
      selectTier(match.primaryTierId);
    }
  });

  dom.finderReset?.addEventListener('click', () => {
    state.selectedNeeds.clear();
    renderPlanFinder();
    selectTier('ultimate');
  });

  // Pricing Cards & Comparison Inspector — Add directly to Shopping Cart (no personal info form)
  dom.pricingGrid?.addEventListener('click', async (e) => {
    const cartBtn = e.target.closest('[data-add-to-cart]');
    if (cartBtn) {
      e.stopPropagation();
      const planId = cartBtn.dataset.addToCart;
      const summary = await addPlan(planId, 1, Boolean(cartState.customerSession?.authenticated));
      renderCartDrawer(summary);
      openCartDrawer();
      const plan = getPlanById(planId);
      showCartToast(`${plan ? plan.title : 'پلن انتخابی'} به سبد خرید اضافه شد.`);
      return;
    }
    const card = e.target.closest('[data-tier-card]');
    if (card) selectTier(card.dataset.tierCard);
  });

  dom.planSwitchBtns.forEach((btn) => {
    btn.addEventListener('click', () => selectTier(btn.dataset.selectTier));
  });

  dom.compareTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      state.compareCategory = tab.dataset.compareCat || 'all';
      dom.compareTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      syncSegIndicator(tab.closest('.gd-seg-group'));
      renderComparisonTable();
    });
  });

  dom.diffToggle?.addEventListener('click', () => {
    state.differencesOnly = !state.differencesOnly;
    dom.diffToggle.setAttribute('aria-pressed', String(state.differencesOnly));
    renderComparisonTable();
  });

  // FAQ
  dom.faqItems.forEach((item) => {
    const trigger = item.querySelector('.gd-faq-trigger');
    trigger?.addEventListener('click', () => {
      applyFaqState(toggleFaqState(state.openFaqId, item.dataset.faqId));
    });
  });

  // Global Inquiry Openers & Modal
  document.querySelectorAll('[data-open-inquiry]').forEach((btn) => {
    if (btn.closest('#gdPricingGrid')) return;
    btn.addEventListener('click', () => openInquiryModal(btn.dataset.openInquiry));
  });

  dom.closeModalBtn?.addEventListener('click', closeInquiryModal);
  dom.successDoneBtn?.addEventListener('click', closeInquiryModal);
  dom.modalBackdrop?.addEventListener('click', (e) => {
    if (e.target === dom.modalBackdrop) closeInquiryModal();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.lightboxOpen) closePreviewLightbox();
      if (state.modalOpen) closeInquiryModal();
      if (state.mobileMenuOpen) setMobileMenu(false);
    } else if (state.lightboxOpen) {
      if (e.key === 'ArrowLeft') renderLightboxModule(state.lightboxModuleIndex + 1);
      else if (e.key === 'ArrowRight') renderLightboxModule(state.lightboxModuleIndex - 1);
    }
  });

  // Interactive Purchase Modal Controls: Plan Picker, Contact Channel, Steppers, Features & Logo Upload
  dom.planPicker?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-modal-tier]');
    if (btn) setModalTierSelection(btn.dataset.modalTier);
  });

  dom.channelPicker?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-contact-channel]');
    if (btn) setContactChannelSelection(btn.dataset.contactChannel);
  });

  dom.inquiryForm?.addEventListener('click', (e) => {
    const stepBtn = e.target.closest('[data-step-dir]');
    if (!stepBtn) return;
    const item = stepBtn.closest('[data-stepper-key]');
    const input = item?.querySelector('input[type="number"]');
    if (!input) return;
    const delta = Number(stepBtn.dataset.stepDir) || 0;
    const min = Number(input.min || 0);
    const max = Number(input.max || 200);
    const current = Number(input.value) || 0;
    input.value = String(Math.max(min, Math.min(max, current + delta)));
  });

  dom.featurePicker?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-feature-id]');
    if (!btn) return;
    const id = btn.dataset.featureId;
    if (selectedInquiryFeatures.has(id)) {
      selectedInquiryFeatures.delete(id);
      btn.classList.remove('is-active');
      btn.setAttribute('aria-pressed', 'false');
    } else {
      selectedInquiryFeatures.add(id);
      btn.classList.add('is-active');
      btn.setAttribute('aria-pressed', 'true');
    }
  });

  dom.logoInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) processLogoFile(file);
  });

  dom.logoRemoveBtn?.addEventListener('click', () => {
    clearUploadedLogo();
    const logoErrEl = dom.inquiryForm?.querySelector('[data-error-for="logo"]');
    if (logoErrEl) logoErrEl.textContent = '';
  });

  if (dom.logoDropzone) {
    ['dragenter', 'dragover'].forEach((evt) => {
      dom.logoDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dom.logoDropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dom.logoDropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dom.logoDropzone.classList.remove('is-dragover');
      });
    });
    dom.logoDropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) processLogoFile(file);
    });
  }

  dom.inquiryForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors();
    const formData = new FormData(dom.inquiryForm);
    const result = validateDemoInquiry({
      fullName: formData.get('fullName'),
      centerName: formData.get('centerName'),
      phone: formData.get('phone'),
      city: formData.get('city'),
      email: formData.get('email'),
      contactChannel: formData.get('contactChannel'),
      tierId: formData.get('tierId'),
      equipment: {
        consoles: formData.get('eqConsoles'),
        pcs: formData.get('eqPcs'),
        billiard: formData.get('eqBilliard'),
        other: formData.get('eqOther'),
      },
      requestedFeatures: Array.from(selectedInquiryFeatures),
      notes: formData.get('notes'),
      logoDataUrl: uploadedLogoDataUrl,
    });

    if (!result.ok) {
      Object.entries(result.errors).forEach(([field, msg]) => {
        const errEl = dom.inquiryForm.querySelector(`[data-error-for="${field}"]`);
        if (errEl) errEl.textContent = msg;
      });
      return;
    }

    const savedLogoForSuccess = result.normalized.logoDataUrl;
    if (dom.inquirySubmitBtn) {
      dom.inquirySubmitBtn.disabled = true;
      dom.inquirySubmitBtn.textContent = 'در حال ثبت سفارش...';
    }

    try {
      const response = await fetch('/api/control-center/public/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: result.normalized.fullName,
          centerName: result.normalized.centerName,
          city: result.normalized.city,
          phone: result.normalized.phone,
          email: result.normalized.email,
          planId: result.normalized.planId,
          source: 'landing_page',
          stationCount: result.normalized.stationCount,
          contactChannel: result.normalized.contactChannel,
          requestedFeatures: result.normalized.requestedFeatures,
          internalNotes: result.normalized.notes,
          logoDataUrl: result.normalized.logoDataUrl,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || 'خطا در ثبت سفارش. لطفاً دوباره تلاش کنید.');
      }

      dom.inquiryForm.hidden = true;
      if (dom.inquirySuccess) dom.inquirySuccess.hidden = false;
      if (dom.successLogoWrap && dom.successLogoImg) {
        if (savedLogoForSuccess) {
          dom.successLogoImg.src = savedLogoForSuccess;
          dom.successLogoWrap.hidden = false;
        } else {
          dom.successLogoImg.src = '';
          dom.successLogoWrap.hidden = true;
        }
      }
      if (dom.successDetail) {
        const equipText = result.normalized.stationCount ? ` (${result.normalized.stationCount})` : '';
        dom.successDetail.textContent = `سفارش «${result.normalized.centerName}»${equipText} برای ${result.normalized.tierLabel} ثبت شد. پس از تماس با ${result.normalized.phone} و فعال‌سازی، پنل اختصاصی شما خودکار آماده می‌شود.`;
      }
      if (dom.successTracking) {
        if (payload.requestId) {
          dom.successTracking.textContent = '';
          dom.successTracking.appendChild(document.createTextNode('کد پیگیری: '));
          const codeEl = document.createElement('bdi');
          codeEl.dir = 'ltr';
          codeEl.textContent = String(payload.requestId);
          dom.successTracking.appendChild(codeEl);
          dom.successTracking.hidden = false;
        } else {
          dom.successTracking.hidden = true;
        }
      }
      dom.inquiryForm.reset();
      resetInquiryInteractiveState(state.selectedTierId || 'ultimate');
    } catch (err) {
      if (dom.formServerError) {
        dom.formServerError.textContent = err.message || 'امکان ثبت درخواست در حال حاضر وجود ندارد.';
      }
    } finally {
      if (dom.inquirySubmitBtn) {
        dom.inquirySubmitBtn.disabled = false;
        dom.inquirySubmitBtn.textContent = 'ثبت سفارش و درخواست راه‌اندازی';
      }
    }
  });
}

/* ==========================================================================
   11. BOOTSTRAP
   ========================================================================== */
function init() {
  bracketPaths = dom.bracketSvg ? Array.from(dom.bracketSvg.querySelectorAll('.gd-bracket-path')) : [];

  renderExplorerLayers();
  applyTheme(state.theme, false);
  setHeroTab('overview', false);
  renderProblemSolutionLedger();
  updateBeforeAfter(50, 'split', false);
  renderExplorerNav();
  applyExplorerMetadata(0, !isDesktopMotionActive());
  renderWorkflowSteps();
  setTournamentStage(0, false);
  renderTournamentDiscipline('video');
  renderPricingCards();
  renderPlanFinder();
  selectTier('ultimate');
  renderComparisonTable();
  applyFaqState('faq-1');

  bindEvents();
  initObservers();
  initMicroInteractions();

  measureLayout();
  syncAllSegIndicators();
  syncExplorerNavIndicator();
  updateOnScroll();

  // Re-sync sliding pill indicators once web fonts settle
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      measureLayout();
      syncAllSegIndicators();
      syncExplorerNavIndicator();
      updateOnScroll();
    });
  }
}

/* ==========================================================================
   10.5 SHOPPING CART DRAWER & CUSTOMER SESSION INTEGRATION
   ========================================================================== */
const cartState = {
  open: false,
  customerSession: { authenticated: false, customer: null },
  summary: calculateCartSummary([]),
  toastTimer: null,
};

const cartDom = {
  toggleBtn: document.getElementById('gdCartToggleBtn'),
  badge: document.getElementById('gdCartBadge'),
  accountLink: document.getElementById('gdHeaderAccountLink'),
  backdrop: document.getElementById('gdCartBackdrop'),
  closeBtn: document.getElementById('gdCartCloseBtn'),
  items: document.getElementById('gdCartItems'),
  footer: document.getElementById('gdCartFooter'),
  totalMonths: document.getElementById('gdCartTotalMonths'),
  totalAmount: document.getElementById('gdCartTotalAmount'),
  checkoutBtn: document.getElementById('gdCartCheckoutBtn'),
  toast: document.getElementById('gdCartToast'),
};

function showCartToast(message) {
  if (!cartDom.toast) return;
  cartDom.toast.textContent = message;
  cartDom.toast.classList.add('is-visible');
  clearTimeout(cartState.toastTimer);
  cartState.toastTimer = setTimeout(() => {
    cartDom.toast.classList.remove('is-visible');
  }, 2600);
}

function openCartDrawer() {
  if (!cartDom.backdrop) return;
  cartState.open = true;
  cartDom.backdrop.classList.add('is-open');
  cartDom.backdrop.setAttribute('aria-hidden', 'false');
}

function closeCartDrawer() {
  if (!cartDom.backdrop) return;
  cartState.open = false;
  cartDom.backdrop.classList.remove('is-open');
  cartDom.backdrop.setAttribute('aria-hidden', 'true');
}

function renderCartDrawer(summary) {
  cartState.summary = summary || calculateCartSummary(readLocalCart());
  const { items, itemCount, totalMonths, totalFormatted } = cartState.summary;

  if (cartDom.badge) {
    cartDom.badge.hidden = itemCount === 0;
    cartDom.badge.textContent = toPersianDigits(itemCount);
  }
  if (cartDom.totalMonths) {
    cartDom.totalMonths.textContent = `${toPersianDigits(totalMonths)} ماه`;
  }
  if (cartDom.totalAmount) {
    cartDom.totalAmount.textContent = totalFormatted;
  }
  if (cartDom.checkoutBtn) {
    cartDom.checkoutBtn.disabled = itemCount === 0;
  }
  if (!cartDom.items) return;

  if (items.length === 0) {
    cartDom.items.innerHTML = '';
    const empty = document.createElement('div');
    empty.className = 'gd-cart-empty';
    const title = document.createElement('strong');
    title.textContent = 'سبد خرید شما خالی است';
    const desc = document.createElement('span');
    desc.textContent = 'از بخش پلن‌ها، اشتراک مناسب گیم‌نت خود را اضافه کنید.';
    empty.append(title, desc);
    cartDom.items.appendChild(empty);
    return;
  }

  cartDom.items.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'gd-cart-item';

    const top = document.createElement('div');
    top.className = 'gd-cart-item-top';
    const info = document.createElement('div');
    const h = document.createElement('h4');
    h.className = 'gd-cart-item-title';
    h.textContent = item.title;
    const sub = document.createElement('p');
    sub.className = 'gd-cart-item-sub';
    sub.textContent = `${item.subtitle} · ${item.unitPriceFormatted} در ماه`;
    info.append(h, sub);

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'gd-cart-remove';
    rmBtn.textContent = 'حذف';
    rmBtn.addEventListener('click', async () => {
      const next = await removePlan(item.planId, Boolean(cartState.customerSession?.authenticated));
      renderCartDrawer(next);
    });
    top.append(info, rmBtn);

    const bottom = document.createElement('div');
    bottom.className = 'gd-cart-item-bottom';

    const qty = document.createElement('div');
    qty.className = 'gd-cart-qty';
    const dec = document.createElement('button');
    dec.type = 'button';
    dec.setAttribute('aria-label', 'کاهش مدت اشتراک');
    dec.textContent = '−';
    dec.addEventListener('click', async () => {
      const next = await setPlanQuantity(item.planId, item.quantity - 1, Boolean(cartState.customerSession?.authenticated));
      renderCartDrawer(next);
    });
    const label = document.createElement('span');
    label.textContent = item.termLabel;
    const inc = document.createElement('button');
    inc.type = 'button';
    inc.setAttribute('aria-label', 'افزایش مدت اشتراک');
    inc.textContent = '+';
    inc.addEventListener('click', async () => {
      const next = await setPlanQuantity(item.planId, item.quantity + 1, Boolean(cartState.customerSession?.authenticated));
      renderCartDrawer(next);
    });
    qty.append(dec, label, inc);

    const price = document.createElement('strong');
    price.className = 'gd-cart-price';
    price.textContent = item.lineTotalFormatted;

    bottom.append(qty, price);
    row.append(top, bottom);
    cartDom.items.appendChild(row);
  }
}

async function initCartAndAccount() {
  renderCartDrawer(calculateCartSummary(readLocalCart()));

  cartDom.toggleBtn?.addEventListener('click', () => {
    renderCartDrawer(calculateCartSummary(readLocalCart()));
    openCartDrawer();
  });
  cartDom.closeBtn?.addEventListener('click', closeCartDrawer);
  cartDom.backdrop?.addEventListener('click', (e) => {
    if (e.target === cartDom.backdrop) closeCartDrawer();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cartState.open) closeCartDrawer();
  });

  cartDom.checkoutBtn?.addEventListener('click', async () => {
    if (cartState.summary.itemCount === 0) return;
    const session = cartState.customerSession;
    if (session?.authenticated && session.profileComplete) {
      window.location.href = '/checkout.html';
      return;
    }
    if (session?.authenticated && !session.profileComplete) {
      window.location.href = '/login.html?tab=customer&step=profile&return=%2Fcheckout.html';
      return;
    }
    window.location.href = '/login.html?tab=customer&return=%2Fcheckout.html';
  });

  const session = await fetchCustomerSession();
  cartState.customerSession = session;
  const merged = hydrateCartFromSession(session);
  renderCartDrawer(merged);

  if (cartDom.accountLink && session?.authenticated && session.customer) {
    const label = session.customer.centerName || session.customer.fullName || 'حساب کاربری';
    cartDom.accountLink.textContent = label;
    cartDom.accountLink.href = '/profile.html';
  }
}

initCartAndAccount();
init();
