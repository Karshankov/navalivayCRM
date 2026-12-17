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
