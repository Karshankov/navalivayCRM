import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import App from '@/App.vue'
const state = vi.hoisted(() => ({ profile: vi.fn(), catalog: vi.fn(), settings: vi.fn(), release: vi.fn() }))
vi.mock('vue-router', () => ({ RouterView: { template: '<div class="real-page" />' }, useRoute: () => ({ path: '/', matched: [{}] }), useRouter: () => ({ isReady: () => Promise.resolve() }) }))
vi.mock('@/utils/startupAccess', () => ({ releaseStartupAccess: state.release }))
vi.mock('@/utils/loadTelegramWebAppSdk', () => ({ loadTelegramWebAppSdk: () => Promise.resolve() }))
vi.mock('@/utils/telegramAuth', () => ({ getTelegramInitData: () => 'signed', withTelegramAuthHeaders: (v = {}) => v }))
vi.mock('@/utils/devTelegramMock', () => ({ isDevTelegramMockActive: () => false }))
vi.mock('@/stores/user', () => ({ CustomerProfileHttpError: class extends Error {}, useUserStore: () => ({ fetchProfile: state.profile }) }))
vi.mock('@/stores/catalog', () => ({ useCatalogStore: () => ({ initialize: state.catalog, offline: false, categories: [] }) }))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => ({ fetchSettings: state.settings, settings: { telegram_bot_username: 'test_bot' } }) }))
vi.mock('@/stores/activeOrder', () => ({ useActiveOrderStore: () => ({ order: null, status: 'idle', checkedAt: 0, refresh: vi.fn().mockResolvedValue(null), setOrder: vi.fn(), clearOrder: vi.fn() }) }))
vi.mock('@/stores/favorites', () => ({ useFavoritesStore: () => ({ hydrateFromBootstrap: vi.fn() }) }))
vi.mock('@/composables/useCustomerBlock', () => {
  const currentBlock = ref<any>(null), isBlocked = ref(false)
  return { useCustomerBlock: () => ({ currentBlock, isBlocked, clearBlock: () => { currentBlock.value = null; isBlocked.value = false }, applyBlockFromResponse: (v: any) => { currentBlock.value = v; isBlocked.value = true } }) }
})
const launchStub = { props: ['screen', 'busy', 'errorVersion', 'firstName', 'blockReason'], emits: ['continue', 'invite', 'check-referral', 'check-username', 'retry'], template: '<div class="launch" :data-screen="screen" />' }
function response(data: any, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }) }
function mountApp() { return mount(App, { global: { stubs: { RezonanceLaunch: launchStub, VapeSmoke: true, BlockedScreen: true } } }) }
function api(status: any, live: any, extra: Record<string, any> = {}) {
  return vi.fn(async (url: string) => {
    if (url.includes('/api/categories')) return response([])
    if (url.includes('/api/bootstrap')) {
      const s = status.clone()
      if (!s.ok) return s
      const accessData = await s.json()
      const l = live.clone()
      const liveData = l.ok ? await l.json() : null
      return response({ access: accessData, username: liveData, ...extra }, s.status)
    }
    return url.includes('username-status') ? live.clone() : status.clone()
  })
}
describe('real launch gate', () => {
  beforeEach(() => { vi.clearAllMocks(); state.profile.mockResolvedValue(undefined); state.catalog.mockResolvedValue(undefined); state.settings.mockResolvedValue({ telegram_bot_username: "test_bot" }) })
  afterEach(() => vi.unstubAllGlobals())
  it('prepares only after access and waits for Continue', async () => {
    vi.stubGlobal('fetch', api(response({ enabled: true, required: false, authorized: true, blocked: false, first_name: 'Ира' }), response({ status: 'confirmed', hasUsername: true, username: 'client' })))
    const w = mountApp(); await flushPromises(); expect(w.get('.launch').attributes('data-screen')).toBe('returning'); expect(state.catalog).toHaveBeenCalledOnce(); expect(w.get('.startup-prepared').attributes('inert')).toBeDefined()
    w.getComponent(launchStub).vm.$emit('continue'); await flushPromises(); expect(w.find('.launch').exists()).toBe(false); w.unmount()
  })
  it('prioritizes confirmed block over missing username', async () => {
    vi.stubGlobal('fetch', api(response({ error: 'customer_blocked', block: { reason: 'причина', block_until: null } }, 403), response({ status: 'missing', hasUsername: false })))
    const w = mountApp(); await flushPromises(); expect(w.get('.launch').attributes('data-screen')).toBe('blocked'); expect(state.catalog).not.toHaveBeenCalled(); w.unmount()
  })
  it('checks a newly added username before referral', async () => {
    const fetcher = api(response({ enabled: true, required: true, authorized: false, blocked: false }), response({ status: 'missing', hasUsername: false }))
    vi.stubGlobal('fetch', fetcher); const w = mountApp(); await flushPromises(); expect(w.get('.launch').attributes('data-screen')).toBe('no-username')
    fetcher.mockImplementation(api(response({ enabled: true, required: true, authorized: false, blocked: false }), response({ status: 'confirmed', hasUsername: true, username: 'client' })))
    w.getComponent(launchStub).vm.$emit('check-username'); await flushPromises(); expect(w.get('.launch').attributes('data-screen')).toBe('referral'); expect(state.catalog).not.toHaveBeenCalled(); w.unmount()
  })
  it('distinguishes network errors and auth failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network'))); const w = mountApp(); await flushPromises(); expect(w.get('.launch').attributes('data-screen')).toBe('offline')
    vi.stubGlobal('fetch', api(response({}, 401), response({}, 401))); w.getComponent(launchStub).vm.$emit('retry'); await flushPromises(); expect(w.get('[role=alert]').text()).toContain('Сессия Telegram'); w.unmount()
  })
  it('blocks duplicate referral requests and displays rejection', async () => {
    let finish!: (v: Response) => void; const pending = new Promise<Response>(resolve => { finish = resolve })
    const fetcher = vi.fn((url: string, init?: RequestInit) => init?.method === 'POST' ? pending : Promise.resolve(response({ access: { enabled: true, required: true, authorized: false, blocked: false }, username: { status: 'confirmed', hasUsername: true, username: 'client' } })))
    vi.stubGlobal('fetch', fetcher); const w = mountApp(); await flushPromises(); const ui = w.getComponent(launchStub)
    ui.vm.$emit('check-referral', 'inviter'); ui.vm.$emit('check-referral', 'inviter'); await flushPromises(); expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
    finish(response({ error: 'referral_inviter_not_eligible' }, 422)); await flushPromises(); expect(ui.props('errorVersion')).toBe(1); w.unmount()
  })
  it('rejects an incomplete access response', async () => {
    vi.stubGlobal('fetch', api(response({ enabled: true, required: false }), response({ status: 'confirmed', hasUsername: true, username: 'client' })))
    const w = mountApp(); await flushPromises(); expect(w.get('.launch').attributes('data-screen')).toBe('offline'); expect(state.catalog).not.toHaveBeenCalled(); w.unmount()
  })
  it('does not enter on an incomplete referral success', async () => {
    const fetcher = vi.fn((url: string, init?: RequestInit) => init?.method === 'POST' ? Promise.resolve(response({ success: true })) : Promise.resolve(response({ access: { enabled: true, required: true, authorized: false, blocked: false }, username: { status: 'confirmed', hasUsername: true, username: 'client' } })))
    vi.stubGlobal('fetch', fetcher); const w = mountApp(); await flushPromises(); w.getComponent(launchStub).vm.$emit('check-referral', 'inviter'); await flushPromises()
    expect(w.get('.launch').attributes('data-screen')).toBe('offline'); expect(state.catalog).not.toHaveBeenCalled(); w.unmount()
  })
  it('enters after the server authorizes a valid inviter', async () => {
    const fetcher = vi.fn((url: string, init?: RequestInit) => init?.method === 'POST' ? Promise.resolve(response({ success: true, enabled: true, required: false, authorized: true, blocked: false })) : Promise.resolve(response({ access: { enabled: true, required: true, authorized: false, blocked: false }, username: { status: 'confirmed', hasUsername: true, username: 'client' } })))
    vi.stubGlobal('fetch', fetcher); const w = mountApp(); await flushPromises(); w.getComponent(launchStub).vm.$emit('check-referral', 'inviter'); await flushPromises()
    expect(w.find('.launch').exists()).toBe(false); expect(state.catalog).toHaveBeenCalledOnce(); w.unmount()
  })
  it('uses a single /api/bootstrap round and handles link-exhausted and link-invalid screens', async () => {
    const f1 = api(response({ enabled: true, required: true, authorized: false, blocked: false, referral_link_status: 'link_exhausted' }), response({ status: 'confirmed', hasUsername: true, username: 'client' }))
    vi.stubGlobal('fetch', f1); const w1 = mountApp(); await flushPromises()
    expect(w1.get('.launch').attributes('data-screen')).toBe('link-exhausted')
    expect(f1.mock.calls.filter(([u]) => String(u).includes('/api/bootstrap'))).toHaveLength(1)
    w1.unmount()

    const f2 = api(response({ enabled: true, required: true, authorized: false, blocked: false, referral_link_status: 'invalid_link' }), response({ status: 'confirmed', hasUsername: true, username: 'client' }))
    vi.stubGlobal('fetch', f2); const w2 = mountApp(); await flushPromises()
    expect(w2.get('.launch').attributes('data-screen')).toBe('link-invalid')
    w2.unmount()
  })

})
