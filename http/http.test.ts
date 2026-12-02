import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  double: false,
  validToken: 'access-token',
  sessionVersion: 0,
  tokenInfo: { refreshToken: 'refresh-token' } as unknown,
  isRefreshTokenExpired: false,
  refreshToken: vi.fn(),
  clearTokenInfo: vi.fn(),
  toLoginPage: vi.fn(),
}))

vi.mock('@/utils', () => ({
  get isDoubleTokenMode() {
    return mocks.double
  },
}))

vi.mock('@/utils/toLoginPage', () => ({
  toLoginPage: mocks.toLoginPage,
}))

vi.mock('@/store/token', () => ({
  useTokenStore: () => ({
    validToken: mocks.validToken,
    sessionVersion: mocks.sessionVersion,
    tokenInfo: mocks.tokenInfo,
    isRefreshTokenExpired: mocks.isRefreshTokenExpired,
    refreshToken: mocks.refreshToken,
    clearTokenInfo: mocks.clearTokenInfo,
    updateNowTime: () => ({ validToken: mocks.validToken }),
  }),
}))

vi.mock('@/http/interceptor', () => ({
  prepareHttpRequest: <T extends object>(options: T) => options,
}))

const requestMock = uni.request as unknown as ReturnType<typeof vi.fn>
let http: typeof import('./http')['http']

function requestCalls(): UniApp.RequestOptions[] {
  return requestMock.mock.calls.map(([options]) => options as UniApp.RequestOptions)
}

function succeed(index: number, data: unknown, statusCode = 200) {
  const options = requestCalls()[index]
  const success = options.success as (result: UniApp.RequestSuccessCallbackResult) => void
  success({
    data,
    statusCode,
    header: {},
    cookies: [],
  } as UniApp.RequestSuccessCallbackResult)
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(async () => {
  vi.resetModules()
  requestMock.mockReset()
  mocks.double = false
  mocks.validToken = 'access-token'
  mocks.sessionVersion = 0
  mocks.tokenInfo = { refreshToken: 'refresh-token' }
  mocks.isRefreshTokenExpired = false
  mocks.refreshToken.mockReset()
  mocks.clearTokenInfo.mockReset().mockImplementation(() => {
    mocks.sessionVersion += 1
    mocks.validToken = ''
  })
  mocks.toLoginPage.mockReset()
  http = (await import('./http')).http
})

describe('http response boundaries', () => {
  it('parses a JSON string response and resolves business data', async () => {
    const promise = http<string>({ url: '/items' })
    succeed(0, JSON.stringify({ code: 0, data: 'ok' }))

    await expect(promise).resolves.toBe('ok')
  })

  it('rejects a malformed 2xx response as a business error', async () => {
    const promise = http({ url: '/items' })
    succeed(0, '<html>not-json</html>')

    await expect(promise).rejects.toMatchObject({
      type: 'business',
      message: '响应格式错误',
    })
  })

  it('rejects non-2xx responses with an HTTP error', async () => {
    const promise = http({ url: '/items' })
    succeed(0, { code: 500, message: 'server failed' }, 500)

    await expect(promise).rejects.toMatchObject({
      type: 'http',
      statusCode: 500,
      message: 'server failed',
    })
  })

  it('does not forward internal auth/query flags to uni.request', () => {
    void http({
      url: '/items',
      query: { page: 1 },
      hideErrorToast: true,
      skipAuthRefresh: true,
      skipAuth: true,
    })

    expect(requestCalls()[0]).not.toHaveProperty('query')
    expect(requestCalls()[0]).not.toHaveProperty('hideErrorToast')
    expect(requestCalls()[0]).not.toHaveProperty('skipAuthRefresh')
    expect(requestCalls()[0]).not.toHaveProperty('skipAuth')
  })
})

describe('http authentication failures', () => {
  it('clears single-token auth only once for concurrent 401 responses', async () => {
    const first = http({ url: '/first' })
    const second = http({ url: '/second' })
    const firstExpectation = expect(first).rejects.toMatchObject({ type: 'auth' })
    const secondExpectation = expect(second).rejects.toMatchObject({ type: 'auth' })

    succeed(0, { code: 401, message: 'expired' }, 401)
    succeed(1, { code: 401, message: 'expired' }, 401)

    await Promise.all([firstExpectation, secondExpectation])
    expect(mocks.clearTokenInfo).toHaveBeenCalledOnce()
    expect(mocks.toLoginPage).toHaveBeenCalledOnce()
    expect(mocks.refreshToken).not.toHaveBeenCalled()
  })

  it('does not refresh or clear auth for skipAuthRefresh requests', async () => {
    const promise = http({ url: '/auth/login', skipAuthRefresh: true })
    const expectation = expect(promise).rejects.toMatchObject({ type: 'auth' })

    succeed(0, { code: 401, message: 'invalid credentials' }, 401)

    await expectation
    expect(mocks.refreshToken).not.toHaveBeenCalled()
    expect(mocks.clearTokenInfo).not.toHaveBeenCalled()
    expect(mocks.toLoginPage).not.toHaveBeenCalled()
  })

  it('keeps concurrent double-token requests pending and replays them after one refresh', async () => {
    mocks.double = true
    mocks.refreshToken.mockImplementation(async () => {
      mocks.sessionVersion += 1
    })
    const first = http({ url: '/first' })
    const second = http({ url: '/second' })

    succeed(0, { code: 401, message: 'expired' }, 401)
    succeed(1, { code: 401, message: 'expired' }, 401)
    await flushMicrotasks()

    expect(mocks.refreshToken).toHaveBeenCalledOnce()
    succeed(2, { code: 0, data: 'first-ok' })
    succeed(3, { code: 200, data: 'second-ok' })

    await expect(first).resolves.toBe('first-ok')
    await expect(second).resolves.toBe('second-ok')
    expect(requestMock).toHaveBeenCalledTimes(4)
  })

  it('rejects every queued request when refresh fails', async () => {
    mocks.double = true
    mocks.refreshToken.mockRejectedValue(new Error('refresh failed'))
    const first = http({ url: '/first' })
    const second = http({ url: '/second' })
    const firstExpectation = expect(first).rejects.toMatchObject({ type: 'auth' })
    const secondExpectation = expect(second).rejects.toMatchObject({ type: 'auth' })

    succeed(0, { code: 401, message: 'expired' }, 401)
    succeed(1, { code: 401, message: 'expired' }, 401)
    await flushMicrotasks()

    await Promise.all([firstExpectation, secondExpectation])
    expect(mocks.refreshToken).toHaveBeenCalledOnce()
    expect(mocks.clearTokenInfo).toHaveBeenCalledOnce()
    expect(mocks.toLoginPage).toHaveBeenCalledOnce()
  })

  it('does not clear or refresh for anonymous skipAuth requests', async () => {
    const promise = http({ url: '/public', skipAuth: true })
    const expectation = expect(promise).rejects.toMatchObject({ type: 'auth' })

    succeed(0, { code: 401, message: 'anonymous denied' }, 401)

    await expectation
    expect(mocks.refreshToken).not.toHaveBeenCalled()
    expect(mocks.clearTokenInfo).not.toHaveBeenCalled()
    expect(mocks.toLoginPage).not.toHaveBeenCalled()
  })

  it('replays an old 401 after a same-token new login without clearing the new session', async () => {
    const promise = http({ url: '/old-session' })

    mocks.sessionVersion += 1
    succeed(0, { code: 401, message: 'old session expired' }, 401)
    expect(mocks.refreshToken).not.toHaveBeenCalled()
    succeed(1, { code: 0, data: 'new-session-ok' })

    await expect(promise).resolves.toBe('new-session-ok')
    expect(mocks.clearTokenInfo).not.toHaveBeenCalled()
    expect(mocks.toLoginPage).not.toHaveBeenCalled()
  })

  it('does not clear a newer session when an old refresh rejects', async () => {
    mocks.double = true
    let rejectRefresh: (reason?: unknown) => void = () => {}
    mocks.refreshToken.mockImplementation(() => new Promise<void>((_, reject) => {
      rejectRefresh = reject
    }))
    const promise = http({ url: '/items' })
    const expectation = expect(promise).rejects.toMatchObject({ type: 'auth' })

    succeed(0, { code: 401, message: 'expired' }, 401)
    await flushMicrotasks()
    mocks.sessionVersion += 1
    mocks.validToken = 'new-access-token'
    rejectRefresh(new Error('stale refresh failed'))

    await expectation
    expect(mocks.clearTokenInfo).not.toHaveBeenCalled()
    expect(mocks.toLoginPage).not.toHaveBeenCalled()
  })

  it('does not refresh when the refresh token has expired', async () => {
    mocks.double = true
    mocks.isRefreshTokenExpired = true
    const promise = http({ url: '/items' })
    const expectation = expect(promise).rejects.toMatchObject({ type: 'auth' })

    succeed(0, { code: 401, message: 'expired' }, 401)

    await expectation
    expect(mocks.refreshToken).not.toHaveBeenCalled()
    expect(mocks.clearTokenInfo).toHaveBeenCalledOnce()
    expect(mocks.toLoginPage).toHaveBeenCalledOnce()
  })

  it('replays a delayed old-token 401 without starting a second refresh', async () => {
    mocks.double = true
    mocks.refreshToken.mockImplementation(async () => {
      mocks.sessionVersion += 1
    })
    const delayed = http({ url: '/delayed' })
    const first = http({ url: '/first' })

    succeed(1, { code: 401, message: 'expired' }, 401)
    await flushMicrotasks()
    succeed(2, { code: 0, data: 'first-ok' })
    await expect(first).resolves.toBe('first-ok')

    succeed(0, { code: 401, message: 'old token expired' }, 401)
    expect(mocks.refreshToken).toHaveBeenCalledOnce()
    succeed(3, { code: 0, data: 'delayed-ok' })

    await expect(delayed).resolves.toBe('delayed-ok')
    expect(requestMock).toHaveBeenCalledTimes(4)
  })

  it('allows the same token to invalidate again after a new login', async () => {
    const first = http({ url: '/first' })
    const firstExpectation = expect(first).rejects.toMatchObject({ type: 'auth' })
    succeed(0, { code: 401, message: 'expired' }, 401)
    await firstExpectation

    mocks.validToken = 'access-token'
    const second = http({ url: '/second' })
    const secondExpectation = expect(second).rejects.toMatchObject({ type: 'auth' })
    succeed(1, { code: 401, message: 'expired again' }, 401)
    await secondExpectation

    expect(mocks.clearTokenInfo).toHaveBeenCalledTimes(2)
    expect(mocks.toLoginPage).toHaveBeenCalledTimes(2)
  })

  it('rejects instead of hanging when auth cleanup throws', async () => {
    mocks.clearTokenInfo.mockImplementation(() => {
      throw new Error('cleanup failed')
    })
    const promise = http({ url: '/items' })
    const expectation = expect(promise).rejects.toMatchObject({ type: 'auth' })

    succeed(0, { code: 401, message: 'expired' }, 401)

    await expectation
    expect(mocks.toLoginPage).toHaveBeenCalledOnce()
  })

  it('does not retry forever when the replayed request still returns 401', async () => {
    mocks.double = true
    mocks.refreshToken.mockImplementation(async () => {
      mocks.sessionVersion += 1
    })
    const promise = http({ url: '/items' })
    const expectation = expect(promise).rejects.toMatchObject({ type: 'auth' })

    succeed(0, { code: 401, message: 'expired' }, 401)
    await flushMicrotasks()
    succeed(1, { code: 401, message: 'still expired' }, 401)

    await expectation
    expect(mocks.refreshToken).toHaveBeenCalledOnce()
    expect(requestMock).toHaveBeenCalledTimes(2)
    expect(mocks.clearTokenInfo).toHaveBeenCalledOnce()
  })
})
