const ENTER_DURATION_MS = 260;
const LEAVE_DURATION_MS = 210;
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

const activeCleanups = new WeakMap<Element, () => void>();

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getContentEl(el: HTMLElement): HTMLElement | null {
  const first = el.firstElementChild;
  return first instanceof HTMLElement ? first : null;
}

function collectVisibleSiblingsBelow(el: HTMLElement, deltaY: number): HTMLElement[] {
  const boundary = el.closest(
    ".liquid-showcase-container, .group-list-container, .list, main",
  );
  // el уже находится в потоке с высотой deltaY (и при enter, и при leave),
  // поэтому соседи, которые были на экране ДО раскрытия (или появятся ПОСЛЕ закрытия),
  // сейчас сдвинуты вниз на deltaY. Обязательно прибавляем deltaY к порогу!
  const maxY =
    (typeof window !== "undefined" ? window.innerHeight : 900) + deltaY + 320;
  const result: HTMLElement[] = [];

  let curr: HTMLElement | null = el;
  while (curr && curr !== boundary) {
    let sib = curr.nextElementSibling;
    while (sib) {
      if (sib instanceof HTMLElement) {
        const top = sib.getBoundingClientRect().top;
        if (top <= maxY) {
          result.push(sib);
        } else {
          break;
        }
      }
      sib = sib.nextElementSibling;
    }
    curr = curr.parentElement;
  }

  return result;
}

function cancelActive(el: Element) {
  const cleanup = activeCleanups.get(el);
  if (cleanup) {
    activeCleanups.delete(el);
    cleanup();
  }
}

function runGpuExpand(
  el: HTMLElement,
  direction: "enter" | "leave",
  done: () => void,
) {
  cancelActive(el);

  if (
    prefersReducedMotion() ||
    typeof el.animate !== "function"
  ) {
    done();
    return;
  }

  // Используем offsetHeight (немасштабированную layout-высоту), чтобы активный
  // scale3d(0.97) от нажатия пальцем не искажал расчёт deltaY.
  const deltaY = Math.round(el.offsetHeight || el.getBoundingClientRect().height);
  if (deltaY <= 0) {
    done();
    return;
  }

  const duration = direction === "enter" ? ENTER_DURATION_MS : LEAVE_DURATION_MS;
  const content = getContentEl(el);
  const card = el.closest<HTMLElement>(".liquid-line-card, .group-line-item--leaf");
  const clipTarget = card ?? el;
  const siblings = collectVisibleSiblingsBelow(el, deltaY);
  const animations: Animation[] = [];

  // Прямоугольный inset(...) без `round 20px` обрабатывается GPU-композитором
  // через аппаратный scissor-quad без растеризации векторной маски всей карточки на CPU.
  const isEnter = direction === "enter";
  const clipFrom = isEnter ? `inset(0 0 ${deltaY}px 0)` : "inset(0 0 0px 0)";
  const clipTo = isEnter ? "inset(0 0 0px 0)" : `inset(0 0 ${deltaY}px 0)`;

  clipTarget.style.willChange = "clip-path";
  animations.push(
    clipTarget.animate(
      [{ clipPath: clipFrom }, { clipPath: clipTo }],
      { duration, easing: EASING, fill: "forwards" },
    ),
  );

  if (content) {
    content.style.willChange = "transform, opacity";
    animations.push(
      content.animate(
        isEnter
          ? [
              { transform: "translate3d(0, -10px, 0)", opacity: 0 },
              { transform: "translate3d(0, 0, 0)", opacity: 1 },
            ]
          : [
              { transform: "translate3d(0, 0, 0)", opacity: 1 },
              { transform: "translate3d(0, -8px, 0)", opacity: 0 },
            ],
        { duration, easing: EASING, fill: "forwards" },
      ),
    );
  }

  const sibFrom = isEnter ? `translate3d(0, ${-deltaY}px, 0)` : "translate3d(0, 0, 0)";
  const sibTo = isEnter ? "translate3d(0, 0, 0)" : `translate3d(0, ${-deltaY}px, 0)`;

  for (const sib of siblings) {
    sib.style.willChange = "transform";
    animations.push(
      sib.animate(
        [{ transform: sibFrom }, { transform: sibTo }],
        { duration, easing: EASING, fill: "forwards" },
      ),
    );
  }

  let finished = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cleanupStylesAndAnimations = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    for (const anim of animations) {
      try {
        anim.cancel();
      } catch {
        /* noop */
      }
    }
    clipTarget.style.willChange = "";
    if (content) content.style.willChange = "";
    for (const sib of siblings) {
      sib.style.willChange = "";
    }
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    activeCleanups.delete(el);
    cleanupStylesAndAnimations();
    done();
  };

  activeCleanups.set(el, () => {
    finished = true;
    cleanupStylesAndAnimations();
  });

  const primary = animations[0];
  if (primary && typeof primary.finished?.then === "function") {
    void primary.finished.then(finish, finish);
  }
  timer = setTimeout(finish, duration + 40);
}

function onEnter(rawEl: Element, done: () => void) {
  runGpuExpand(rawEl as HTMLElement, "enter", done);
}

function onLeave(rawEl: Element, done: () => void) {
  runGpuExpand(rawEl as HTMLElement, "leave", done);
}

function onCancelled(rawEl: Element) {
  cancelActive(rawEl);
}

/**
 * Чистая GPU FLIP-анимация раскрытия линеек в каталоге (60-120 FPS):
 * - Layout выполняется ровно 1 раз в начале, ни одного reflow во время анимации;
 * - на протяжении всей анимации работают только GPU-свойства
 *   (`transform: translate3d`, `clip-path`, `opacity`).
 */
export const catalogExpandTransition = {
  css: false,
  onEnter,
  onLeave,
  onEnterCancelled: onCancelled,
  onLeaveCancelled: onCancelled,
};

const PARENT_ENTER_DURATION_MS = 260;
const PARENT_LEAVE_DURATION_MS = 250;

export interface ParentGroupExpandOptions {
  getRootEl: () => HTMLElement | null;
  getScroller?: () => HTMLElement | null;
  consumeScrollToParent?: () => boolean;
  onLeaveStart?: () => void;
  onLeaveEnd?: (didScroll: boolean) => void;
}

function resolveScroller(
  el: HTMLElement,
  getScroller?: () => HTMLElement | null,
): HTMLElement | null {
  const explicit = getScroller?.() ?? null;
  if (explicit) return explicit;
  const pageScroller = el.closest<HTMLElement>(".page-stack__scroller");
  if (pageScroller) return pageScroller;
  if (typeof document !== "undefined" && document.scrollingElement instanceof HTMLElement) {
    return document.scrollingElement;
  }
  return null;
}

function collectVisibleSiblingsAbove(
  el: HTMLElement,
  scroller: HTMLElement | null,
  viewportShiftY: number,
): HTMLElement[] {
  const boundary =
    scroller ??
    el.closest<HTMLElement>(".liquid-showcase-container, .group-list-container, .list, main");
  if (!boundary) return [];
  const minBottom = -Math.max(0, viewportShiftY) - 240;
  const result: HTMLElement[] = [];

  let curr: HTMLElement | null = el;
  while (curr && curr !== boundary) {
    let sib = curr.previousElementSibling;
    while (sib) {
      if (sib instanceof HTMLElement) {
        const pos = typeof window !== "undefined" ? window.getComputedStyle(sib).position : "";
        const hasFixed =
          pos === "fixed" || Boolean(sib.querySelector(".search-box--pinned, .qnav-dock"));
        if (!hasFixed) {
          const rect = sib.getBoundingClientRect();
          if (rect.bottom >= minBottom) {
            result.push(sib);
          } else {
            break;
          }
        }
      }
      sib = sib.previousElementSibling;
    }
    curr = curr.parentElement;
  }

  return result;
}

/**
 * Чистая GPU FLIP-анимация (Web Animations API) для родительских линеек («папок»):
 * - Никакого изменения height и scrollTop в rAF — 0 reflow/repaint во время анимации (60–120 FPS).
 * - При сворачивании по кнопке «Свернуть …» заранее рассчитывает итоговый scrollTop
 *   и двигает на GPU-композиторе:
 *   1) шапку + верхние карточки на `viewportShiftY`,
 *   2) нижние карточки на `viewportShiftY - deltaY` (впритык за нижней границей папки),
 *   3) прямоугольный clip-path родительской папки (аппаратный scissor-quad),
 *   а после завершения в одном синхронном тике скрывает блок и применяет `scrollTop`.
 */
export function createParentGroupExpandTransition(options: ParentGroupExpandOptions) {
  function runParentGpuAnimation(
    el: HTMLElement,
    direction: "enter" | "leave",
    done: () => void,
  ) {
    cancelActive(el);

    const isEnter = direction === "enter";
    const content = getContentEl(el);
    const shouldScrollRequested = !isEnter && Boolean(options.consumeScrollToParent?.());

    if (!isEnter) {
      options.onLeaveStart?.();
    }

    const deltaY = Math.round(el.offsetHeight || el.getBoundingClientRect().height);
    const rootEl = options.getRootEl();
    const scroller = resolveScroller(el, options.getScroller);

    let startScrollTop = 0;
    let targetScrollTop = 0;
    let scrollDelta = 0;

    if (!isEnter && deltaY > 0 && rootEl && scroller) {
      startScrollTop = scroller.scrollTop;
      let desiredScrollTop = startScrollTop;

      if (shouldScrollRequested) {
        const parentRect = rootEl.getBoundingClientRect();
        const isDocScroller =
          typeof document !== "undefined" && scroller === document.scrollingElement;
        const scrollerTop = isDocScroller ? 0 : scroller.getBoundingClientRect().top;
        const viewportHeight = isDocScroller
          ? (typeof window !== "undefined" ? window.innerHeight : scroller.clientHeight)
          : scroller.clientHeight;
        const scrollMarginTop =
          typeof window !== "undefined"
            ? parseFloat(window.getComputedStyle(rootEl).scrollMarginTop) || 64
            : 64;

        const relTop = parentRect.top - scrollerTop;
        const needsScroll = relTop < scrollMarginTop + 16 || relTop > viewportHeight * 0.7;
        if (needsScroll) {
          desiredScrollTop = Math.max(0, startScrollTop + (relTop - scrollMarginTop));
        }
      }

      const maxScrollAfter = Math.max(
        0,
        scroller.scrollHeight - deltaY - scroller.clientHeight,
      );
      targetScrollTop = Math.min(desiredScrollTop, maxScrollAfter);
      scrollDelta = targetScrollTop - startScrollTop;
    }

    const shouldScroll = Math.abs(scrollDelta) > 0.5;
    const viewportShiftY = shouldScroll ? -scrollDelta : 0;

    if (
      prefersReducedMotion() ||
      typeof el.animate !== "function" ||
      deltaY <= 0
    ) {
      done();
      if (shouldScroll && scroller) {
        scroller.scrollTop = targetScrollTop;
      }
      if (!isEnter) {
        options.onLeaveEnd?.(shouldScroll);
      }
      return;
    }

    const duration = isEnter ? PARENT_ENTER_DURATION_MS : PARENT_LEAVE_DURATION_MS;
    const clipTarget = rootEl ?? el;
    const siblingsBelow = collectVisibleSiblingsBelow(el, deltaY);
    const siblingsAbove =
      !isEnter && Math.abs(viewportShiftY) > 0.5
        ? collectVisibleSiblingsAbove(rootEl ?? el, scroller, viewportShiftY)
        : [];
    const animations: Animation[] = [];

    if (isEnter) {
      clipTarget.style.willChange = "clip-path";
      animations.push(
        clipTarget.animate(
          [
            { clipPath: `inset(0 0 ${deltaY}px 0)` },
            { clipPath: "inset(0 0 0px 0)" },
          ],
          { duration, easing: EASING, fill: "forwards" },
        ),
      );

      if (content) {
        content.style.willChange = "transform, opacity";
        animations.push(
          content.animate(
            [
              { transform: "translate3d(0, -10px, 0)", opacity: 0 },
              { transform: "translate3d(0, 0, 0)", opacity: 1 },
            ],
            { duration, easing: EASING, fill: "forwards" },
          ),
        );
      }

      for (const sib of siblingsBelow) {
        sib.style.willChange = "transform";
        animations.push(
          sib.animate(
            [
              { transform: `translate3d(0, ${-deltaY}px, 0)` },
              { transform: "translate3d(0, 0, 0)" },
            ],
            { duration, easing: EASING, fill: "forwards" },
          ),
        );
      }
    } else {
      clipTarget.style.willChange = shouldScroll ? "transform, clip-path" : "clip-path";
      const clipFrom: Keyframe = shouldScroll
        ? { transform: "translate3d(0, 0, 0)", clipPath: "inset(0 0 0px 0)" }
        : { clipPath: "inset(0 0 0px 0)" };
      const clipTo: Keyframe = shouldScroll
        ? {
            transform: `translate3d(0, ${viewportShiftY}px, 0)`,
            clipPath: `inset(0 0 ${deltaY}px 0)`,
          }
        : { clipPath: `inset(0 0 ${deltaY}px 0)` };

      animations.push(
        clipTarget.animate([clipFrom, clipTo], {
          duration,
          easing: EASING,
          fill: "forwards",
        }),
      );

      if (content) {
        content.style.willChange = "opacity";
        animations.push(
          content.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: Math.round(duration * 0.85),
            easing: "ease-out",
            fill: "forwards",
          }),
        );
      }

      for (const sib of siblingsAbove) {
        sib.style.willChange = "transform";
        animations.push(
          sib.animate(
            [
              { transform: "translate3d(0, 0, 0)" },
              { transform: `translate3d(0, ${viewportShiftY}px, 0)` },
            ],
            { duration, easing: EASING, fill: "forwards" },
          ),
        );
      }

      const belowToY = viewportShiftY - deltaY;
      for (const sib of siblingsBelow) {
        sib.style.willChange = "transform";
        animations.push(
          sib.animate(
            [
              { transform: "translate3d(0, 0, 0)" },
              { transform: `translate3d(0, ${belowToY}px, 0)` },
            ],
            { duration, easing: EASING, fill: "forwards" },
          ),
        );
      }
    }

    let finished = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanupStylesAndAnimations = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      for (const anim of animations) {
        try {
          anim.cancel();
        } catch {
          /* noop */
        }
      }
      clipTarget.style.willChange = "";
      if (content) content.style.willChange = "";
      for (const sib of siblingsAbove) {
        sib.style.willChange = "";
      }
      for (const sib of siblingsBelow) {
        sib.style.willChange = "";
      }
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      activeCleanups.delete(el);
      done();
      if (shouldScroll && scroller) {
        scroller.scrollTop = targetScrollTop;
      }
      cleanupStylesAndAnimations();
      if (!isEnter) {
        options.onLeaveEnd?.(shouldScroll);
      }
    };

    activeCleanups.set(el, () => {
      finished = true;
      cleanupStylesAndAnimations();
    });

    const primary = animations[0];
    if (primary && typeof primary.finished?.then === "function") {
      void primary.finished.then(finish, finish);
    }
    timer = setTimeout(finish, duration + 40);
  }

  return {
    css: false,
    onEnter(rawEl: Element, done: () => void) {
      runParentGpuAnimation(rawEl as HTMLElement, "enter", done);
    },
    onLeave(rawEl: Element, done: () => void) {
      runParentGpuAnimation(rawEl as HTMLElement, "leave", done);
    },
    onEnterCancelled: onCancelled,
    onLeaveCancelled: onCancelled,
  };
}
