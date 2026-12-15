import { onBeforeUnmount, ref } from 'vue';

const isFullscreen = ref(false);
const canAddToHomeScreen = ref(false);
const homeScreenAdded = ref(false);

let initialized = false;
let cleanupFns: Array<() => void> = [];

export function useTelegramFullscreen() {

  function syncSafeAreaCssVars() {
    if (typeof document === 'undefined') return;
    const wa = window.Telegram?.WebApp;
    const rootStyle = document.documentElement.style;

    const safe = wa?.safeAreaInset;
    const contentSafe = wa?.contentSafeAreaInset;

    const safeTop = Math.max(0, Number(safe?.top || 0));
    const safeBottom = Math.max(0, Number(safe?.bottom || 0));
    const contentTop = Math.max(0, Number(contentSafe?.top || 0));
    const contentBottom = Math.max(0, Number(contentSafe?.bottom || 0));

    // Telegram contentSafeAreaInset в новых версиях может быть либо относительным, либо включать системные кнопки.
    // Суммируем только если safeAreaInset не равен нулю, иначе берём максимум, чтобы не было двойного отступа.
    const totalTop = safeTop > 0 && contentTop > 0 && contentTop < safeTop + 20
      ? safeTop + contentTop
      : Math.max(safeTop + contentTop, safeTop, contentTop);
    const totalBottom = safeBottom + contentBottom;

    rootStyle.setProperty('--tg-safe-top', `${safeTop}px`);
    rootStyle.setProperty('--tg-safe-bottom', `${safeBottom}px`);
    rootStyle.setProperty('--tg-content-safe-top', `${totalTop}px`);
    rootStyle.setProperty('--tg-content-safe-bottom', `${totalBottom}px`);

    isFullscreen.value = Boolean(wa?.isFullscreen);
  }

  function checkHomeScreen() {
    const wa = window.Telegram?.WebApp;
    if (!wa || typeof wa.addToHomeScreen !== 'function') {
      canAddToHomeScreen.value = false;
      return;
    }
    if (typeof wa.checkHomeScreenStatus === 'function') {
      try {
        wa.checkHomeScreenStatus((status) => {
          if (status === 'added') {
            homeScreenAdded.value = true;
            canAddToHomeScreen.value = false;
          } else if (status === 'unsupported') {
            canAddToHomeScreen.value = false;
          } else {
            canAddToHomeScreen.value = true;
          }
        });
        return;
      } catch {
        // fallback below
      }
    }
    canAddToHomeScreen.value = true;
  }

  function requestAddToHomeScreen() {
    const wa = window.Telegram?.WebApp;
    if (!wa || typeof wa.addToHomeScreen !== 'function') return;
    try {
      wa.addToHomeScreen();
      homeScreenAdded.value = true;
      canAddToHomeScreen.value = false;
    } catch {
      // ignore unsupported platforms
    }
  }

  function initFullscreen() {
    if (initialized || typeof window === 'undefined') return;
    const wa = window.Telegram?.WebApp;
    if (!wa) return;

    initialized = true;
    try {
      wa.ready?.();
    } catch {
      // ignore
    }

    try {
      wa.expand?.();
    } catch {
      // ignore
    }

    try {
      wa.disableVerticalSwipes?.();
    } catch {
      // ignore
    }

    if (typeof wa.requestFullscreen === 'function' && !wa.isFullscreen) {
      try {
        const res = wa.requestFullscreen();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {});
        }
      } catch {
        // Fallback already handled by expand()
      }
    }

    syncSafeAreaCssVars();
    checkHomeScreen();

    const onSync = () => syncSafeAreaCssVars();
    const onHomeScreenAdded = () => {
      homeScreenAdded.value = true;
      canAddToHomeScreen.value = false;
    };

    const events = [
      'fullscreenChanged',
      'fullscreenFailed',
      'safeAreaChanged',
      'contentSafeAreaChanged',
      'viewportChanged',
    ];
    for (const evt of events) {
      try {
        wa.onEvent?.(evt, onSync);
        cleanupFns.push(() => wa.offEvent?.(evt, onSync));
      } catch {
        // ignore
      }
    }
    try {
      wa.onEvent?.('homeScreenAdded', onHomeScreenAdded);
      cleanupFns.push(() => wa.offEvent?.('homeScreenAdded', onHomeScreenAdded));
    } catch {
      // ignore
    }
  }

  function destroy() {
    for (const fn of cleanupFns) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
    cleanupFns = [];
    initialized = false;
  }

  onBeforeUnmount(destroy);

  return {
    isFullscreen,
    canAddToHomeScreen,
    homeScreenAdded,
    initFullscreen,
    syncSafeAreaCssVars,
    requestAddToHomeScreen,
    destroy,
  };
}
