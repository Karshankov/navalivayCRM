import { ref } from 'vue';

export interface BuildInfo {
  version: string;
  commit: string | null;
  branch: string | null;
  builtAt: string | null;
  deployedAt: string | null;
}

const loaded = ref(false);
const loading = ref(false);
const isBetaEnv = ref(false);
const appEnv = ref<'local' | 'beta' | 'production'>('local');
const outgoingEnabled = ref(true);
const buildInfo = ref<BuildInfo>({
  version: 'dev',
  commit: null,
  branch: null,
  builtAt: null,
  deployedAt: null,
});

let inflight: Promise<void> | null = null;

export async function loadSystemEnv(force = false): Promise<void> {
  if (loaded.value && !force) return;
  if (inflight && !force) return inflight;

  loading.value = true;
  inflight = (async () => {
    try {
      const res = await fetch('/api/system/env', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && typeof data === 'object') {
        isBetaEnv.value = Boolean(data.isBeta);
        if (data.appEnv === 'beta' || data.appEnv === 'production' || data.appEnv === 'local') {
          appEnv.value = data.appEnv;
        }
        outgoingEnabled.value = Boolean(data.outgoingEnabled);
        if (data.build && typeof data.build === 'object') {
          buildInfo.value = {
            version: String(data.build.version || 'dev'),
            commit: data.build.commit ? String(data.build.commit) : null,
            branch: data.build.branch ? String(data.build.branch) : null,
            builtAt: data.build.builtAt ? String(data.build.builtAt) : null,
            deployedAt: data.build.deployedAt ? String(data.build.deployedAt) : null,
          };
        }
        loaded.value = true;
      }
    } catch {
      // ignore network failure
    } finally {
      loading.value = false;
      inflight = null;
    }
  })();

  return inflight;
}

export function useSystemEnv() {
  if (!loaded.value && !loading.value) {
    void loadSystemEnv();
  }
  return {
    loaded,
    isBetaEnv,
    appEnv,
    outgoingEnabled,
    buildInfo,
    loadSystemEnv,
  };
}
