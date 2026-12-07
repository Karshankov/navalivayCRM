import { afterEach, expect, it, vi } from 'vitest'
import { fetchCustomerHub } from '@/utils/crmCustomerHubApi'

afterEach(() => {
  window.localStorage.removeItem('admin_token')
  vi.unstubAllGlobals()
})

it('sends the existing CRM token and includes cookies', async () => {
  window.localStorage.setItem('admin_token', 'test-token')
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
  vi.stubGlobal('fetch', fetchMock)
  await fetchCustomerHub('alice')
  expect(fetchMock).toHaveBeenCalledWith('/api/admin/crm/customer-hub/alice', expect.objectContaining({
    credentials: 'include', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
  }))
})
