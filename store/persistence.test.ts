import { createPinia, setActivePinia } from 'pinia'
import { createPersistedState } from 'pinia-plugin-persistedstate'
import { createApp, nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { persistedStateStorage } from './persistence'
import { useTokenStore } from './token'
import { useUserStore } from './user'

beforeEach(() => {
  vi.mocked(uni.getStorageSync).mockReturnValue(null)
})

function restore(values: Record<string, unknown>) {
  vi.mocked(uni.getStorageSync).mockImplementation(key => values[key])
  vi.mocked(uni.setStorageSync).mockImplementation((key, value) => {
    values[key] = value
  })
  vi.mocked(uni.removeStorageSync).mockImplementation((key) => {
    delete values[key]
  })
  const pinia = createPinia().use(createPersistedState({ storage: persistedStateStorage }))
  createApp({}).use(pinia)
  setActivePinia(pinia)
  return { token: useTokenStore(), user: useUserStore() }
}

describe('pinia persistence boundary', () => {
  it('discards malformed credential and user state before Pinia hydration', () => {
    const { token, user } = restore({ token: '{broken', user: JSON.stringify({ userInfo: { roles: ['admin'] } }) })
    expect(token.hasLogin).toBe(false)
    expect(user.userInfo.userId).toBe(-1)
    expect(uni.removeStorageSync).toHaveBeenCalledWith('token')
    expect(uni.removeStorageSync).toHaveBeenCalledWith('user')
  })

  it('restores valid data but does not hydrate a persisted stale clock or extra state', () => {
    const { token, user } = restore({
      token: JSON.stringify({ tokenInfo: { token: 'valid', expiresIn: 60 }, nowTime: 1 }),
      user: JSON.stringify({ userInfo: { userId: 7, username: 'u', nickname: 'U', roles: ['user'] } }),
      accessTokenExpireTime: Date.now() - 1,
    })
    expect(token.validToken).toBe('')
    expect(user.userInfo.userId).toBe(7)
    expect(token.$state).not.toHaveProperty('nowTime')
  })

  it('rejects role data with a non-string member', () => {
    const { user } = restore({ user: { userInfo: { userId: 1, username: 'u', nickname: 'U', roles: [7] } } })
    expect(user.userInfo.roles).toBeUndefined()
  })

  it('keeps storage cleared after Pinia subscriptions flush', async () => {
    const values: Record<string, unknown> = {}
    const { token, user } = restore(values)
    token.setTokenInfo({ token: 'active', expiresIn: 60 })
    user.setUserInfo({ userId: 1, username: 'u', nickname: 'U' })
    await nextTick()
    expect(values.token).toBeDefined()
    token.clearTokenInfo()
    await nextTick()
    expect(values.token).toBeUndefined()
    expect(values.user).toBeUndefined()
  })

  it('does not hydrate token data from a different auth mode', () => {
    const { token } = restore({ token: JSON.stringify({ tokenInfo: {
      accessToken: 'a',
      refreshToken: 'r',
      accessExpiresIn: 60,
      refreshExpiresIn: 3600,
    } }) })
    expect(token.tokenInfo).toEqual({ token: '', expiresIn: 0 })
    expect(uni.removeStorageSync).toHaveBeenCalledWith('token')
  })
})
