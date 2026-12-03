/**
 * Zelvo-Inspired Motion Engine for Game District Control Center
 * Pure math helpers + lightweight DOM animation controllers:
 *  - Circular View-Transition theme ripple wipe (Day <-> Night)
 *  - Elastic asymmetric liquid-stretch active pill indicator (RTL-safe)
 *  - Choreographed bento card & bar reveals
 *  - Smooth RAF number count-up / scope interpolation
 */

export const ZELVO_EASE = 'cubic-bezier(.22, 1, .36, 1)';
export const ZELVO_EASE_IN_OUT = 'cubic-bezier(.65, 0, .35, 1)';
export const ZELVO_EASE_EXPO = 'cubic-bezier(.16, 1, .3, 1)';
export const ZELVO_EASE_BACK = 'cubic-bezier(.34, 1.56, .64, 1)';

/**
 * Pure: compute maximum corner radius from a trigger point (x, y) inside a viewport.
 */
export function computeThemeRippleRadius(x, y, viewportWidth, viewportHeight) {
  const safeX = Number.isFinite(x) ? x : viewportWidth / 2;
  const safeY = Number.isFinite(y) ? y : 32;
  const dx = Math.max(Math.abs(safeX), Math.abs(viewportWidth - safeX));
  const dy = Math.max(Math.abs(safeY), Math.abs(viewportHeight - safeY));
  return Math.ceil(Math.hypot(dx, dy));
}

/**
 * Pure: compute asymmetric edge timing for Zelvo's elastic liquid-stretch pill.
 * When sliding from `fromRect` -> `toRect` inside a container of width `containerWidth`:
 *  - The leading edge reaches the destination faster (340ms ease-out).
 *  - The trailing edge follows slightly slower (520ms ease-in-out), creating the elastic stretch.
 */
export function computeElasticPillPlan(fromRect, toRect, containerWidth) {
  const width = Math.max(1, containerWidth || 1);
  const toLeft = Math.max(0, Math.round(toRect.left));
  const toRight = Math.max(0, Math.round(width - (toRect.left + toRect.width)));

  if (!fromRect) {
    return {
      immediate: true,
      left: toLeft,
      right: toRight,
      leftDurationMs: 0,
      rightDurationMs: 0,
      leftEasing: ZELVO_EASE,
      rightEasing: ZELVO_EASE,
    };
  }

  const fromCenter = fromRect.left + fromRect.width / 2;
  const toCenter = toRect.left + toRect.width / 2;
  const movingRight = toCenter >= fromCenter;

  // Leading edge goes fast (340ms); trailing edge stretches behind (520ms)
  return {
    immediate: false,
    left: toLeft,
    right: toRight,
    leftDurationMs: movingRight ? 520 : 340,
    rightDurationMs: movingRight ? 340 : 520,
    leftEasing: movingRight ? ZELVO_EASE_IN_OUT : ZELVO_EASE,
    rightEasing: movingRight ? ZELVO_EASE : ZELVO_EASE_IN_OUT,
  };
}

/**
 * Pure: cubic ease-out interpolation for Zelvo numeric readouts.
 */
export function easeOutCubic(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

export function interpolateCount(from, to, progress) {
  const start = Number.isFinite(from) ? from : 0;
  const end = Number.isFinite(to) ? to : 0;
  const eased = easeOutCubic(progress);
  return Math.round(start + (end - start) * eased);
}

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Execute Day/Night theme swap using Zelvo's exact circular View Transition ripple
 * expanding from the clicked theme toggle button.
 */
export function runThemeRippleTransition(triggerEl, applyThemeFn) {
  if (
    typeof document === 'undefined' ||
    typeof document.startViewTransition !== 'function' ||
    prefersReducedMotion()
  ) {
    applyThemeFn();
    return;
  }

  const rect = triggerEl?.getBoundingClientRect?.();
  const cx = rect ? Math.round(rect.left + rect.width / 2) : window.innerWidth - 44;
  const cy = rect ? Math.round(rect.top + rect.height / 2) : 44;
  const radius = computeThemeRippleRadius(cx, cy, window.innerWidth, window.innerHeight);

  try {
    const transition = document.startViewTransition(() => {
      applyThemeFn();
    });
    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${cx}px ${cy}px)`,
              `circle(${radius}px at ${cx}px ${cy}px)`,
            ],
          },
          {
            duration: 460,
            easing: ZELVO_EASE_IN_OUT,
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {});
  } catch {
    applyThemeFn();
  }
}

/**
 * Position / elastically glide a sliding pill indicator inside a horizontal tab container.
 * Uses offsetLeft/offsetWidth relative to the container so it works cleanly in RTL & with horizontal scroll.
 */
const prevPillRects = new WeakMap();

export function syncElasticPill(containerEl, activeSelector = '.is-active', options = {}) {
  if (!containerEl) return;
  const activeEl = containerEl.querySelector(activeSelector);
  let indicator = containerEl.querySelector(':scope > .cc-elastic-pill');

  if (!activeEl) {
    if (indicator) indicator.style.opacity = '0';
    return;
  }

  if (!indicator) {
    indicator = document.createElement('span');
    indicator.className = 'cc-elastic-pill';
    indicator.setAttribute('aria-hidden', 'true');
    containerEl.prepend(indicator);
  }

  const cRect = containerEl.getBoundingClientRect();
  const aRect = activeEl.getBoundingClientRect();
  if (cRect.width === 0 || aRect.width === 0) return;

  const currentRect = {
    left: aRect.left - cRect.left + containerEl.scrollLeft,
    width: aRect.width,
    top: aRect.top - cRect.top,
    height: aRect.height,
  };

  const prevRect = options.immediate ? null : prevPillRects.get(containerEl) || null;
  const plan = computeElasticPillPlan(prevRect, currentRect, containerEl.scrollWidth || cRect.width);
  prevPillRects.set(containerEl, currentRect);

  const reduced = prefersReducedMotion() || plan.immediate;
  indicator.style.top = `${Math.round(currentRect.top)}px`;
  indicator.style.height = `${Math.round(currentRect.height)}px`;

  if (reduced) {
    indicator.style.transition = 'none';
    indicator.style.left = `${plan.left}px`;
    indicator.style.right = `${plan.right}px`;
    indicator.style.opacity = '1';
    // Force reflow so subsequent clicks animate cleanly
    void indicator.offsetWidth;
    return;
  }

  indicator.style.transition = [
    `left ${plan.leftDurationMs}ms ${plan.leftEasing}`,
    `right ${plan.rightDurationMs}ms ${plan.rightEasing}`,
    `top 240ms ${ZELVO_EASE}`,
    `height 240ms ${ZELVO_EASE}`,
    `opacity 200ms ease`,
  ].join(', ');
  indicator.style.left = `${plan.left}px`;
  indicator.style.right = `${plan.right}px`;
  indicator.style.opacity = '1';
}

/**
 * Smoothly animate a numeric DOM element from `from` to `to` over `durationMs`.
 */
const activeNumberFrames = new WeakMap();

export function animateNumberElement(el, from, to, durationMs = 440) {
  if (!el) return;
  const prevRaf = activeNumberFrames.get(el);
  if (prevRaf) cancelAnimationFrame(prevRaf);

  if (prefersReducedMotion() || from === to || durationMs <= 0) {
    el.textContent = String(to);
    return;
  }

  const start = performance.now();
  el.classList.remove('cc-num-flash');
  void el.offsetWidth;
  el.classList.add('cc-num-flash');

  function step(now) {
    const t = Math.min(1, (now - start) / durationMs);
    el.textContent = String(interpolateCount(from, to, t));
    if (t < 1) {
      activeNumberFrames.set(el, requestAnimationFrame(step));
    } else {
      el.textContent = String(to);
      activeNumberFrames.delete(el);
    }
  }

  activeNumberFrames.set(el, requestAnimationFrame(step));
}

/**
 * Apply Zelvo staggered choreographed entrance to cards, donut segments, bars, and rows inside `rootEl`.
 */
export function runZelvoSectionChoreography(rootEl, { animateNumbers = true } = {}) {
  if (!rootEl) return;
  const reduced = prefersReducedMotion();

  // 1. Stagger bento cards & panels (Zelvo expo.out lift + subtle scale)
  const cards = rootEl.querySelectorAll('.cc-card, .cc-panel, .cc-priority-card, .cc-contact-card, .cc-alert-box');
  cards.forEach((card, idx) => {
    if (reduced) {
      card.style.removeProperty('--cc-enter-delay');
      return;
    }
    card.style.setProperty('--cc-enter-delay', `${Math.min(idx * 55, 330)}ms`);
    card.classList.add('cc-enter-card');
  });

  // 2. Stagger horizontal progress bars (Zelvo scaleX reveal from RTL origin)
  const bars = rootEl.querySelectorAll('.cc-zbar-fill, .cc-bar-fill');
  bars.forEach((bar, idx) => {
    if (reduced) return;
    bar.style.setProperty('--cc-bar-delay', `${160 + idx * 75}ms`);
    bar.classList.add('cc-animate-bar');
  });

  // 3. Stagger donut SVG segments draw-in
  const donutSegs = rootEl.querySelectorAll('.cc-donut-seg');
  donutSegs.forEach((seg, idx) => {
    if (reduced) return;
    seg.style.setProperty('--cc-seg-delay', `${140 + idx * 90}ms`);
    seg.classList.add('cc-animate-seg');
  });

  // 4. Stagger activity rows & kanban columns subtly
  const rows = rootEl.querySelectorAll('.cc-activity-row, .cc-team-chip, .cc-kanban-col');
  rows.forEach((row, idx) => {
    if (reduced) return;
    row.style.setProperty('--cc-row-delay', `${120 + Math.min(idx * 40, 280)}ms`);
    row.classList.add('cc-enter-row');
  });

  // 5. Count-up numeric readouts on initial section entrance
  if (animateNumbers && !reduced) {
    rootEl.querySelectorAll('[data-count-to]').forEach((el) => {
      const target = Number(el.dataset.countTo);
      if (Number.isFinite(target) && target > 0) {
        const from = Number.isFinite(Number(el.dataset.countFrom)) ? Number(el.dataset.countFrom) : 0;
        animateNumberElement(el, from, target, 520);
      }
    });
  }
}
