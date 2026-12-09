import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
  login: vi.fn(),
  logout: vi.fn(),
  getUserInfo: vi.fn(),
  refreshToken: vi.fn(),
  wxLogin: vi.fn(),
  getWxCode: vi.fn(),
}))

const authMode = vi.hoisted(() => ({ double: false }))

vi.mock('@/api/login', () => apiMocks)
vi.mock('@/utils', () => ({
  get isDoubleTokenMode() {
    return authMode.double
  },
}))

let useTokenStore: typeof import('./token')['useTokenStore']
let useUserStore: typeof import('./user')['useUserStore']

async function loadStores(double = false) {
  authMode.double = double
  vi.resetModules()
  useTokenStore = (await import('./token')).useTokenStore
  useUserStore = (await import('./user')).useUserStore
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(async () => {
  apiMocks.login.mockReset()
  apiMocks.logout.mockReset()
  apiMocks.getUserInfo.mockReset()
  apiMocks.refreshToken.mockReset()
  apiMocks.wxLogin.mockReset()
  apiMocks.getWxCode.mockReset()
  const storage = new Map<string, unknown>()
  vi.mocked(uni.getStorageSync).mockImplementation(key => storage.get(key) ?? null)
  vi.mocked(uni.setStorageSync).mockImplementation((key, value) => {
    storage.set(key, value)
  })
  vi.mocked(uni.removeStorageSync).mockImplementation((key) => {
    storage.delete(key)
  })
  await loadStores()
})

describe('token store boundary', () => {
  it('rejects null, wrong mode and malformed token without changing state', () => {
    const store = useTokenStore()
    for (const value of [null, [], 'token', { token: 'x', expiresIn: '60' }, { token: '', expiresIn: 60 }, { token: 'x', expiresIn: Number.NaN }]) {
      expect(() => store.setTokenInfo(value)).toThrow('登录凭证格式不正确')
    }
    expect(store.hasLogin).toBe(false)
    expect(uni.setStorageSync).not.toHaveBeenCalled()
  })

  it('clears local session without calling backend logout', () => {
    const store = useTokenStore()
    store.setTokenInfo({ token: 'active', expiresIn: 60 })
    useUserStore().setUserInfo({ userId: 1, username: 'u', nickname: 'U' })
    store.clearTokenInfo()
    expect(store.validToken).toBe('')
    expect(useUserStore().userInfo.userId).toBe(-1)
    expect(apiMocks.logout).not.toHaveBeenCalled()
    expect(uni.removeStorageSync).toHaveBeenCalledWith('token')
  })

  it('increments the non-persisted session version on set and clear', () => {
    const store = useTokenStore()
    const initialVersion = store.sessionVersion
    store.setTokenInfo({ token: 'same', expiresIn: 60 })
    const loggedInVersion = store.sessionVersion
    store.setTokenInfo({ token: 'same', expiresIn: 60 })
    expect(loggedInVersion).toBe(initialVersion + 1)
    expect(store.sessionVersion).toBe(loggedInVersion + 1)
    store.clearTokenInfo()
    expect(store.sessionVersion).toBe(loggedInVersion + 2)
  })

  it('does not accept invalid persisted expiry as a valid login', () => {
    const store = useTokenStore()
    store.setTokenInfo({ token: 'active', expiresIn: 60 })
    for (const expiry of ['9999999999999', {}, Number.NaN, Number.POSITIVE_INFINITY]) {
      vi.mocked(uni.getStorageSync).mockReturnValue(expiry)
      expect(store.updateNowTime().validToken).toBe('')
    }
  })

  it('rolls back credentials when user information fails validation after login', async () => {
    apiMocks.login.mockResolvedValue({ token: 'active', expiresIn: 60 })
    apiMocks.getUserInfo.mockResolvedValue(null)
    const store = useTokenStore()
    await expect(store.login({ username: 'u', password: 'p' })).rejects.toThrow('用户信息格式不正确')
    expect(store.validToken).toBe('')
    expect(useUserStore().userInfo.userId).toBe(-1)
  })

  it('clears the local session even when explicit backend logout fails', async () => {
    apiMocks.logout.mockRejectedValue(new Error('offline'))
    const store = useTokenStore()
    store.setTokenInfo({ token: 'active', expiresIn: 60 })
    await store.logout()
    expect(apiMocks.logout).toHaveBeenCalledOnce()
    expect(store.validToken).toBe('')
  })

  it('logs only the authentication error message, not raw response data', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    apiMocks.login.mockRejectedValue({ message: 'invalid credentials', raw: { token: 'secret-token' } })
    try {
      await expect(useTokenStore().login({ username: 'u', password: 'p' })).rejects.toMatchObject({ message: 'invalid credentials' })
      expect(errorSpy).toHaveBeenCalledWith('登录失败: invalid credentials')
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('secret-token')
    }
    finally {
      errorSpy.mockRestore()
    }
  })
})

describe('token store session races', () => {
  it('does not commit a refresh response after the session was cleared', async () => {
    await loadStores(true)
    const store = useTokenStore()
    store.setTokenInfo({
      accessToken: 'old-access',
      refreshToken: 'old-refresh',
      accessExpiresIn: 60,
      refreshExpiresIn: 60,
    })
    let resolveRefresh: (value: unknown) => void = () => {}
    apiMocks.refreshToken.mockReturnValue(new Promise((resolve) => {
      resolveRefresh = resolve
    }))
    const promise = store.refreshToken()

    store.clearTokenInfo()
    resolveRefresh({
      accessToken: 'stale-access',
      refreshToken: 'stale-refresh',
      accessExpiresIn: 60,
      refreshExpiresIn: 60,
    })

    await expect(promise).rejects.toThrow('登录会话已变化')
    expect(store.validToken).toBe('')
    expect(useUserStore().userInfo.userId).toBe(-1)
  })

  it('does not let a pending logout clear a login that completed later', async () => {
    const store = useTokenStore()
    store.setTokenInfo({ token: 'old-token', expiresIn: 60 })
    let resolveLogout: () => void = () => {}
    apiMocks.logout.mockReturnValue(new Promise<void>((resolve) => {
      resolveLogout = resolve
    }))
    const logoutPromise = store.logout()

    apiMocks.login.mockResolvedValue({ token: 'new-token', expiresIn: 60 })
    apiMocks.getUserInfo.mockResolvedValue({ userId: 2, username: 'new', nickname: 'New' })
    await store.login({ username: 'new', password: 'secret' })
    resolveLogout()
    await logoutPromise

    expect(store.validToken).toBe('new-token')
    expect(useUserStore().userInfo.userId).toBe(2)
  })

  it('does not let stale login user info overwrite a newer session', async () => {
    const store = useTokenStore()
    apiMocks.login.mockResolvedValue({ token: 'old-token', expiresIn: 60 })
    let resolveUser: (value: unknown) => void = () => {}
    apiMocks.getUserInfo.mockReturnValue(new Promise((resolve) => {
      resolveUser = resolve
    }))
    const loginPromise = store.login({ username: 'old', password: 'secret' })
    await flushMicrotasks()

    store.setTokenInfo({ token: 'new-token', expiresIn: 60 })
    useUserStore().setUserInfo({ userId: 2, username: 'new', nickname: 'New' })
    resolveUser({ userId: 1, username: 'old', nickname: 'Old' })

    await expect(loginPromise).rejects.toThrow('登录会话已变化')
    expect(store.validToken).toBe('new-token')
    expect(useUserStore().userInfo.userId).toBe(2)
  })

  it('does not let a stale wxLogin user info response overwrite a newer session', async () => {
    const store = useTokenStore()
    apiMocks.getWxCode.mockResolvedValue({ code: 'wx-code' })
    apiMocks.wxLogin.mockResolvedValue({ token: 'old-token', expiresIn: 60 })
    let resolveUser: (value: unknown) => void = () => {}
    apiMocks.getUserInfo.mockReturnValue(new Promise((resolve) => {
      resolveUser = resolve
    }))
    const loginPromise = store.wxLogin()
    await flushMicrotasks()

    store.setTokenInfo({ token: 'new-token', expiresIn: 60 })
    resolveUser({ userId: 1, username: 'old', nickname: 'Old' })

    await expect(loginPromise).rejects.toThrow('登录会话已变化')
    expect(store.validToken).toBe('new-token')
  })
})
