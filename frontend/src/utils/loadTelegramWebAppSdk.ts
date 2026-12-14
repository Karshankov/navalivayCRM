const TELEGRAM_WEB_APP_SDK_URL =
  "https://telegram.org/js/telegram-web-app.js?59";

let sdkLoadPromise: Promise<void> | null = null;

/** Нужен только в Mini App; в /admin и в обычном Chrome не дергаем telegram.org. */
export function shouldLoadTelegramWebAppSdk(): boolean {
  if (typeof window === "undefined") return false;
  if (window.location.pathname.startsWith("/admin")) return false;
  if (window.Telegram?.WebApp) return false;

  const hash = window.location.hash || "";
  const search = window.location.search || "";
  if (hash.includes("tgWebAppData") || search.includes("tgWebAppData")) {
    return true;
  }

  const ua = navigator.userAgent || "";
  return /\bTelegram\b/i.test(ua) || /\btgios\b/i.test(ua);
}

/** Подгружает SDK без блокировки HTML; при ошибке сети админка не страдает. */
export function loadTelegramWebAppSdk(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!shouldLoadTelegramWebAppSdk()) return Promise.resolve();
  if (window.Telegram?.WebApp) return Promise.resolve();

  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-telegram-web-app-sdk="1"]');
    if (existing?.dataset.sdkState === "loaded") {
      resolve();
      return;
    }
    if (existing?.dataset.sdkState === "error") {
      existing.remove();
      reject(new Error("Telegram SDK unavailable"));
      return;
    }
    const script = existing ?? document.createElement("script");
    const finish = (ok: boolean) => {
      clearTimeout(timeout);
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
      if (ok) {
        script.dataset.sdkState = "loaded";
        resolve();
      } else {
        script.dataset.sdkState = "error";
        script.remove();
        reject(new Error("Telegram SDK unavailable"));
      }
    };
    const onLoad = () => finish(true);
    const onError = () => finish(false);
    const timeout = window.setTimeout(onError, 10000);
    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
    if (!script.isConnected) {
      script.src = TELEGRAM_WEB_APP_SDK_URL;
      script.async = true;
      script.dataset.telegramWebAppSdk = "1";
      document.head.appendChild(script);
    }
  }).catch((error) => { sdkLoadPromise = null; throw error; });
  return sdkLoadPromise;
}
