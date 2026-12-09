import { useTokenStore } from '@/store'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareHttpRequest, resolveRequestUrl } from './interceptor'

vi.mock('@/store', () => ({
  useTokenStore: vi.fn(),
}))

const updateNowTime = vi.fn(() => ({ validToken: 'access-token' }))

beforeEach(() => {
  vi.mocked(useTokenStore).mockReturnValue({
    updateNowTime,
  } as unknown as ReturnType<typeof useTokenStore>)
})

describe('prepareHttpRequest', () => {
  it('adds the token and serializes query parameters without losing an existing query', () => {
    const options = {
      url: 'https://api.example.test/items?existing=1',
      method: 'GET' as const,
      query: { search: 'a b', tag: ['one', 'two'], ignored: null },
      header: { 'X-Trace': 'trace-id' },
    }

    const prepared = prepareHttpRequest(options)

    expect(prepared.url).toBe('https://api.example.test/items?existing=1&search=a%20b&tag=one&tag=two')
    expect(prepared.timeout).toBe(60000)
    expect(prepared.header).toEqual({
      'X-Trace': 'trace-id',
      'Authorization': 'Bearer access-token',
    })
    expect(updateNowTime).toHaveBeenCalledOnce()
  })

  it('does not add a dangling query separator when all query values are empty', () => {
    const prepared = prepareHttpRequest({
      url: 'https://api.example.test/items',
      query: { ignored: undefined, alsoIgnored: null },
    })

    expect(prepared.url).toBe('https://api.example.test/items')
  })

  it('skips authentication and removes a caller-provided authorization header', () => {
    const prepared = prepareHttpRequest({
      url: 'https://api.example.test/public',
      header: { 'Authorization': 'Bearer stale', 'X-Trace': 'trace-id' },
      skipAuth: true,
    })

    expect(prepared.header).toEqual({ 'X-Trace': 'trace-id' })
    expect(updateNowTime).not.toHaveBeenCalled()
  })

  it('does not mutate the source options while preparing a request', () => {
    const options = {
      url: '/items',
      query: { page: 1 },
      header: { 'X-Trace': 'trace-id' },
    }

    const prepared = prepareHttpRequest(options)

    expect(options).toEqual({
      url: '/items',
      query: { page: 1 },
      header: { 'X-Trace': 'trace-id' },
    })
    expect(prepared).not.toBe(options)
  })

  it('preserves native upload fields while adding authorization', () => {
    const uploadFields = {
      filePath: '_doc/avatar.png',
      name: 'file',
      formData: { folder: 'avatars' },
    }

    const prepared = prepareHttpRequest({
      url: 'https://api.example.test/upload',
      ...uploadFields,
    })

    expect(prepared).toMatchObject({
      ...uploadFields,
      url: 'https://api.example.test/upload',
      header: { Authorization: 'Bearer access-token' },
    })
  })
})

describe('resolveRequestUrl', () => {
  it('uses the proxy prefix for H5 proxy requests', () => {
    expect(resolveRequestUrl('/users', 'https://api.example.test', {
      enabled: true,
      prefix: '/fg-api',
    })).toBe('/fg-api/users')
  })

  it('uses the base URL when proxying is disabled and preserves absolute URLs', () => {
    expect(resolveRequestUrl('/users', 'https://api.example.test', {
      enabled: false,
      prefix: '/fg-api',
    })).toBe('https://api.example.test/users')
    expect(resolveRequestUrl('https://other.example.test/users', 'https://api.example.test')).toBe('https://other.example.test/users')
  })
})
