import { computed, ref, watch } from "vue";

export type AppTheme = "light" | "dark";

const STORAGE_KEY = "navalivay_theme";
const LIGHT_BG = "#f5f7fa";
const DARK_BG = "#0b0c0f";
const DARK_SURFACE = "#16181d";

const THEME_FEATURE_ENABLED = false;

function readStoredTheme(): AppTheme {
  if (!THEME_FEATURE_ENABLED || typeof window === "undefined") return "light";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // ignore storage errors
  }
  return "light";
}

const currentTheme = ref<AppTheme>(readStoredTheme());
let adminModeActive = false;

function syncTelegramChrome(theme: AppTheme) {
  if (typeof window === "undefined") return;
  const wa = window.Telegram?.WebApp as
    | (NonNullable<typeof window.Telegram>["WebApp"] & {
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
      })
    | undefined;
  if (!wa) return;
  try {
    const bg = theme === "dark" ? DARK_BG : LIGHT_BG;
    const header = theme === "dark" ? DARK_SURFACE : LIGHT_BG;
    wa.setBackgroundColor?.(bg);
    wa.setHeaderColor?.(header);
  } catch {
    // ignore unsupported Telegram WebApp methods
  }
}

export function applyThemeToDocument(theme: AppTheme = currentTheme.value, isAdmin = adminModeActive) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (!THEME_FEATURE_ENABLED || isAdmin || theme === "light") {
    root.removeAttribute("data-theme");
    root.style.colorScheme = "light";
  } else {
    root.setAttribute("data-theme", "dark");
    root.style.colorScheme = "dark";
  }
  if (!isAdmin) {
    syncTelegramChrome(THEME_FEATURE_ENABLED ? theme : "light");
  }
}

export function setAdminThemeLock(isAdmin: boolean) {
  adminModeActive = isAdmin;
  applyThemeToDocument(currentTheme.value, isAdmin);
}

watch(
  currentTheme,
  (next) => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
    }
    applyThemeToDocument(next, adminModeActive);
  },
  { flush: "sync" },
);

export function useTheme() {
  const isDark = computed(() => currentTheme.value === "dark");

  function setTheme(theme: AppTheme) {
    currentTheme.value = theme;
  }

  function toggleTheme() {
    currentTheme.value = currentTheme.value === "dark" ? "light" : "dark";
  }

  return {
    theme: currentTheme,
    isDark,
    setTheme,
    toggleTheme,
    applyThemeToDocument,
  };
}
