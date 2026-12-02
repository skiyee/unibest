import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  validToken: 'access-token',
  sessionVersion: 0,
  clearTokenInfo: vi.fn(),
  toLoginPage: vi.fn(),
}))

vi.mock('@/store', () => ({
  useTokenStore: () => ({
    validToken: mocks.validToken,
    sessionVersion: mocks.sessionVersion,
    clearTokenInfo: mocks.clearTokenInfo,
    updateNowTime: () => ({ validToken: mocks.validToken }),
  }),
}))

vi.mock('@/utils/toLoginPage', () => ({
  toLoginPage: mocks.toLoginPage,
}))

vi.mock('@/utils', () => ({
  getEnvBaseUrl: () => 'https://api.example.test',
}))

const requestMock = uni.request as unknown as ReturnType<typeof vi.fn>
let alovaHttp: typeof import('./alova')['http']

function mockResponse(data: unknown, statusCode = 200) {
  requestMock.mockImplementation((options: UniApp.RequestOptions) => {
    const success = options.success as (result: UniApp.RequestSuccessCallbackResult) => void
    success({
      data,
      statusCode,
      header: {},
      cookies: [],
    } as UniApp.RequestSuccessCallbackResult)
    return { abort: vi.fn() }
  })
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(async () => {
  vi.resetModules()
  requestMock.mockReset()
  mocks.validToken = 'access-token'
  mocks.sessionVersion = 0
  mocks.clearTokenInfo.mockReset().mockImplementation(() => {
    mocks.sessionVersion += 1
    mocks.validToken = ''
  })
  mocks.toLoginPage.mockReset()
  mockResponse({ code: 0, data: 'ok' }, 200)
  alovaHttp = (await import('./alova')).http
})

describe('alova Vapor request preparation', () => {
  it('uses the effective token, custom domain and encoded query once', async () => {
    await expect(alovaHttp.Get('/foo', {
      params: { q: 'a b', tag: ['one', 'two'] },
      meta: { domain: 'https://secondary.example.test' },
    })).resolves.toBe('ok')

    const options = requestMock.mock.calls[0][0] as UniApp.RequestOptions
    expect(options.url).toBe('https://secondary.example.test/foo?q=a%20b&tag=one&tag=two')
    expect(options.header).toMatchObject({ Authorization: 'Bearer access-token' })
  })

  it('does not attach authorization when meta.ignoreAuth is true', async () => {
    await expect(alovaHttp.Get('/public', {
      meta: { ignoreAuth: true },
    })).resolves.toBe('ok')

    const options = requestMock.mock.calls[0][0] as UniApp.RequestOptions
    expect(options.header).not.toHaveProperty('Authorization')
  })

  it.each([
    [401, { code: 401, message: 'http expired' }, 'http expired'],
    [200, { code: 401, message: 'business expired' }, 'business expired'],
  ])('clears and redirects on status %s auth failure', async (statusCode, data, message) => {
    mockResponse(data, statusCode)

    await expect(alovaHttp.Get('/private')).rejects.toThrow(message)
    expect(mocks.clearTokenInfo).toHaveBeenCalledOnce()
    expect(mocks.toLoginPage).toHaveBeenCalledWith({ mode: 'reLaunch' })
  })

  it('does not clear a newer session when an old Alova request returns 401', async () => {
    let respond: (data: unknown, statusCode: number) => void = () => {}
    requestMock.mockImplementation((options: UniApp.RequestOptions) => {
      const success = options.success as (result: UniApp.RequestSuccessCallbackResult) => void
      respond = (data, statusCode) => success({
        data,
        statusCode,
        header: {},
        cookies: [],
      } as UniApp.RequestSuccessCallbackResult)
      return { abort: vi.fn() }
    })
    const promise = alovaHttp.Get('/private')
    const expectation = expect(promise).rejects.toThrow('old session expired')
    await flushMicrotasks()

    mocks.sessionVersion += 1
    respond({ code: 401, message: 'old session expired' }, 401)

    await expectation
    expect(mocks.clearTokenInfo).not.toHaveBeenCalled()
    expect(mocks.toLoginPage).not.toHaveBeenCalled()
  })

  it.each([
    [401, { code: 401, message: 'http expired' }],
    [200, { code: 401, message: 'business expired' }],
  ])('does not clear the session for ignoreAuth status %s', async (statusCode, data) => {
    mockResponse(data, statusCode)

    await expect(alovaHttp.Get('/public', { meta: { ignoreAuth: true } })).rejects.toThrow()
    expect(mocks.clearTokenInfo).not.toHaveBeenCalled()
    expect(mocks.toLoginPage).not.toHaveBeenCalled()
  })
})
