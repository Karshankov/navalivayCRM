import {
  inject,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  ref,
  type InjectionKey,
  type Ref,
} from "vue";
import type { RouteLocationRaw, Router } from "vue-router";

export interface PageContext {
  scroller: Ref<HTMLElement | null>;
  isActive: Ref<boolean>;
  registerActivated: (fn: () => void) => () => void;
  registerDeactivated: (fn: () => void) => () => void;
}

export const PAGE_CONTEXT_KEY: InjectionKey<PageContext> = Symbol("page-context");

const fallbackScroller = ref<HTMLElement | null>(null);
const fallbackActive = ref(true);

export function usePageContext(): PageContext | null {
  return inject(PAGE_CONTEXT_KEY, null);
}

/**
 * Возвращает ref на скролл-контейнер текущей страницы стека (или null вне PageStack).
 */
export function usePageScroller(): Ref<HTMLElement | null> {
  const ctx = usePageContext();
  return ctx ? ctx.scroller : fallbackScroller;
}

/**
 * Активна ли текущая страница стека (верхняя в истории).
 */
export function usePageActive(): Ref<boolean> {
  const ctx = usePageContext();
  return ctx ? ctx.isActive : fallbackActive;
}

/**
 * Хук активации страницы в стеке. Вне PageStack (например, в тестах)
 * прозрачно делегирует в стандартный onActivated из Vue.
 */
export function onPageActivated(fn: () => void): void {
  const ctx = usePageContext();
  if (!ctx) {
    let first = true;
    onActivated(() => {
      if (first) {
        first = false;
        return;
      }
      fn();
    });
    return;
  }
  const unregister = ctx.registerActivated(fn);
  onBeforeUnmount(unregister);
}

/**
 * Хук деактивации страницы в стеке. Вне PageStack прозрачно делегирует в onDeactivated.
 */
export function onPageDeactivated(fn: () => void): void {
  const ctx = usePageContext();
  if (!ctx) {
    onDeactivated(fn);
    return;
  }
  const unregister = ctx.registerDeactivated(fn);
  onBeforeUnmount(unregister);
}

/**
 * Скроллит контейнер текущей страницы (или window, если страница вне PageStack).
 */
export function scrollPageTo(
  scroller: Ref<HTMLElement | null> | HTMLElement | null | undefined,
  top: number,
  left = 0,
): void {
  const el = scroller && "value" in scroller ? scroller.value : scroller;
  if (el) {
    el.scrollTo(left, top);
  } else if (typeof window !== "undefined") {
    window.scrollTo(left, top);
  }
}

/**
 * Сдвигает скролл контейнера текущей страницы на dx/dy.
 */
export function scrollPageBy(
  scroller: Ref<HTMLElement | null> | HTMLElement | null | undefined,
  dx: number,
  dy: number,
): void {
  const el = scroller && "value" in scroller ? scroller.value : scroller;
  if (el) {
    el.scrollBy(dx, dy);
  } else if (typeof window !== "undefined") {
    window.scrollBy(dx, dy);
  }
}

/**
 * Текущая вертикальная позиция скролла страницы.
 */
export function getPageScrollTop(
  scroller: Ref<HTMLElement | null> | HTMLElement | null | undefined,
): number {
  const el = scroller && "value" in scroller ? scroller.value : scroller;
  if (el) return el.scrollTop;
  return typeof window !== "undefined" ? window.scrollY : 0;
}

/**
 * Проверяет, есть ли безопасная предыдущая запись в истории витрины.
 */
export function hasSafeHistoryBack(): boolean {
  if (typeof window === "undefined") return false;
  const back = window.history.state?.back;
  return typeof back === "string" && back.length > 0 && !back.startsWith("/admin");
}

/**
 * Возврат назад: использует router.back(), если есть предыдущий экран в истории,
 * иначе переходит на fallback через router.replace().
 */
export function goBack(router: Router, fallback: RouteLocationRaw = "/"): void {
  if (hasSafeHistoryBack() && typeof router.back === "function") {
    router.back();
  } else if (typeof router.replace === "function") {
    void router.replace(fallback);
  } else if (typeof router.push === "function") {
    void router.push(fallback);
  }
}
