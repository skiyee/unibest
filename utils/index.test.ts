import { beforeEach, describe, expect, it, vi } from 'vitest'
import { currRoute, ensureDecodeURIComponent, getAllPages, parseUrlToObj } from './index'
import { getLoginRedirect, LOGIN_PAGE, toLoginPage } from './toLoginPage'

const getCurrentPagesMock = vi.mocked(getCurrentPages)

beforeEach(() => {
  getCurrentPagesMock.mockReturnValue([])
  toLoginPage.cancel()
})

describe('vapor route boundary', () => {
  it('uses UniPage.route/options even when a stale legacy fullPath is present', () => {
    getCurrentPagesMock.mockReturnValue([{
      route: 'pages/me/me',
      options: { from: 'a b', count: 2, empty: null },
      $page: { fullPath: '/wrong?ignored=true' },
    } as unknown as ReturnType<typeof getCurrentPages>[number]])
    expect(currRoute()).toEqual({ path: '/pages/me/me', query: { from: 'a b', count: '2', empty: '' } })
  })

  it('returns an empty route for an empty page stack', () => {
    expect(currRoute()).toEqual({ path: '', query: {} })
  })

  it('parses flags, equals in values, plus signs and encoded query keys', () => {
    expect(parseUrlToObj('/pages/me/me?flag&a%20b=a%20b&token=a=b&name=a+b&&#fragment')).toEqual({
      path: '/pages/me/me',
      query: { 'flag': '', 'a b': 'a b', 'token': 'a=b', 'name': 'a b' },
    })
  })

  it('does not throw on damaged encoding or recursively decode redirects', () => {
    expect(parseUrlToObj('/?bad=%E0%A4%A&nested=%252Fpages%252Fme%252Fme')).toEqual({
      path: '/',
      query: { bad: '%E0%A4%A', nested: '%2Fpages%2Fme%2Fme' },
    })
    expect(ensureDecodeURIComponent(undefined)).toBe('')
    expect(parseUrlToObj('/?__proto__=x&constructor=x&prototype=x').query).toEqual({})
  })
})

describe('login navigation', () => {
  it('has a registered login route', () => {
    expect(getAllPages().some(page => page.path === LOGIN_PAGE)).toBe(true)
  })

  it('falls back from external, missing, encoded and self redirects', () => {
    for (const route of ['//evil.test', 'https://evil.test', '/pages/missing', LOGIN_PAGE, '%2Fpages%2Fme%2Fme', '/pages/me/me\\evil', '/pages/me/me\n']) {
      expect(getLoginRedirect(route)).toBe('/pages/index/index')
    }
    expect(getLoginRedirect('/pages/me/me?from=login')).toBe('/pages/me/me?from=login')
  })

  it('debounces expiry navigation without copying sensitive query parameters', () => {
    getCurrentPagesMock.mockReturnValue([{
      route: 'pages/me/me',
      options: { token: 'secret', code: 'private' },
    } as unknown as ReturnType<typeof getCurrentPages>[number]])
    toLoginPage()
    toLoginPage()
    expect(uni.navigateTo).not.toHaveBeenCalled()
    toLoginPage.flush()
    expect(uni.navigateTo).toHaveBeenCalledExactlyOnceWith({
      url: '/pages/login/index?redirect=%2Fpages%2Fme%2Fme',
    })
  })

  it('does not navigate when the current route has a leading slash and is already login', () => {
    getCurrentPagesMock.mockReturnValue([{ route: LOGIN_PAGE } as ReturnType<typeof getCurrentPages>[number]])
    toLoginPage()
    toLoginPage.flush()
    expect(uni.navigateTo).not.toHaveBeenCalled()
  })

  it('supports an empty stack and explicit reLaunch', () => {
    toLoginPage({ mode: 'reLaunch', queryString: '?redirect=%2Fpages%2Fme%2Fme' })
    toLoginPage.flush()
    expect(uni.reLaunch).toHaveBeenCalledExactlyOnceWith({ url: '/pages/login/index?redirect=%2Fpages%2Fme%2Fme' })
  })
})
