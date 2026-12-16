const ENTER_DURATION_MS = 260;
const ENTER_OPACITY_MS = 200;
const LEAVE_DURATION_MS = 220;
const LEAVE_OPACITY_MS = 160;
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

function clearInlineStyles(el: HTMLElement) {
  el.style.height = "";
  el.style.overflow = "";
  el.style.transition = "";
  el.style.willChange = "";
  const content = getContentEl(el);
  if (content) {
    content.style.transform = "";
    content.style.opacity = "";
    content.style.transition = "";
    content.style.willChange = "";
  }
}

function cancelActive(el: Element) {
  const cleanup = activeCleanups.get(el);
  if (cleanup) {
    activeCleanups.delete(el);
    cleanup();
  }
}

function onEnter(rawEl: Element, done: () => void) {
  const el = rawEl as HTMLElement;
  cancelActive(el);

  const content = getContentEl(el);
  const targetHeight = content ? content.scrollHeight : el.scrollHeight;

  if (prefersReducedMotion() || targetHeight <= 0) {
    clearInlineStyles(el);
    done();
    return;
  }

  // Начальное состояние до старта анимации
  el.style.transition = "none";
  el.style.overflow = "clip";
  el.style.height = "0px";
  el.style.willChange = "height";

  if (content) {
    content.style.transition = "none";
    content.style.opacity = "0";
    content.style.transform = "translate3d(0, -10px, 0)";
    content.style.willChange = "transform, opacity";
  }

  let finished = false;
  let raf1 = 0;
  let raf2 = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const finish = () => {
    if (finished) return;
    finished = true;
    activeCleanups.delete(el);
    if (raf1) cancelAnimationFrame(raf1);
    if (raf2) cancelAnimationFrame(raf2);
    if (timer !== null) clearTimeout(timer);
    el.removeEventListener("transitionend", onEnd);
    clearInlineStyles(el);
    done();
  };

  const onEnd = (event: TransitionEvent) => {
    if (event.target === el && event.propertyName === "height") {
      finish();
    }
  };

  activeCleanups.set(el, () => {
    finished = true;
    if (raf1) cancelAnimationFrame(raf1);
    if (raf2) cancelAnimationFrame(raf2);
    if (timer !== null) clearTimeout(timer);
    el.removeEventListener("transitionend", onEnd);
  });

  // Двойной rAF гарантирует, что монтаж DOM завершён до первого кадра анимации (без потери кадров на 120Hz)
  raf1 = requestAnimationFrame(() => {
    if (finished) return;
    const measured = content ? content.scrollHeight : el.scrollHeight;
    if (measured <= 0) {
      finish();
      return;
    }
    raf2 = requestAnimationFrame(() => {
      if (finished) return;
      el.addEventListener("transitionend", onEnd);
      el.style.transition = `height ${ENTER_DURATION_MS}ms ${EASING}`;
      el.style.height = `${measured}px`;
      if (content) {
        content.style.transition = `transform ${ENTER_DURATION_MS}ms ${EASING}, opacity ${ENTER_OPACITY_MS}ms ${EASING}`;
        content.style.transform = "translate3d(0, 0, 0)";
        content.style.opacity = "1";
      }
      timer = setTimeout(finish, ENTER_DURATION_MS + 60);
    });
  });
}

function onLeave(rawEl: Element, done: () => void) {
  const el = rawEl as HTMLElement;
  cancelActive(el);

  const startHeight = el.getBoundingClientRect().height || el.scrollHeight;
  if (prefersReducedMotion() || startHeight <= 0) {
    clearInlineStyles(el);
    done();
    return;
  }

  const content = getContentEl(el);

  el.style.transition = "none";
  el.style.overflow = "clip";
  el.style.height = `${startHeight}px`;
  el.style.willChange = "height";

  if (content) {
    content.style.transition = "none";
    content.style.opacity = "1";
    content.style.transform = "translate3d(0, 0, 0)";
    content.style.willChange = "transform, opacity";
  }

  let finished = false;
  let raf = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const finish = () => {
    if (finished) return;
    finished = true;
    activeCleanups.delete(el);
    if (raf) cancelAnimationFrame(raf);
    if (timer !== null) clearTimeout(timer);
    el.removeEventListener("transitionend", onEnd);
    clearInlineStyles(el);
    done();
  };

  const onEnd = (event: TransitionEvent) => {
    if (event.target === el && event.propertyName === "height") {
      finish();
    }
  };

  activeCleanups.set(el, () => {
    finished = true;
    if (raf) cancelAnimationFrame(raf);
    if (timer !== null) clearTimeout(timer);
    el.removeEventListener("transitionend", onEnd);
  });

  raf = requestAnimationFrame(() => {
    if (finished) return;
    el.addEventListener("transitionend", onEnd);
    el.style.transition = `height ${LEAVE_DURATION_MS}ms ${EASING}`;
    el.style.height = "0px";
    if (content) {
      content.style.transition = `transform ${LEAVE_OPACITY_MS}ms ${EASING}, opacity ${LEAVE_OPACITY_MS}ms ease`;
      content.style.transform = "translate3d(0, -8px, 0)";
      content.style.opacity = "0";
    }
    timer = setTimeout(finish, LEAVE_DURATION_MS + 60);
  });
}

function onCancelled(rawEl: Element) {
  cancelActive(rawEl);
}

/**
 * Единые обработчики для Vue `<Transition>` раскрытия линеек в каталоге:
 * - измеряют высоту 1 раз вместо 2-pass CSS Grid `grid-template-rows: 0fr -> 1fr`;
 * - двигают содержимое одним GPU-слоем (`translate3d` + `opacity`);
 * - чистят `will-change` и inline-стили сразу после завершения.
 */
export const catalogExpandTransition = {
  css: false,
  onEnter,
  onLeave,
  onEnterCancelled: onCancelled,
  onLeaveCancelled: onCancelled,
};
