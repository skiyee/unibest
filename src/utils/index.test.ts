import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currRoute } from './index'
import { toLoginPage } from './toLoginPage'

interface MockPage {
  route?: string
  options?: Record<string, string | number | boolean | null | undefined>
  $page?: { fullPath?: string }
}

const getCurrentPagesMock = vi.mocked(getCurrentPages)

describe('currRoute', () => {
  beforeEach(() => {
    getCurrentPagesMock.mockReset()
  })

  it('优先使用旧版 H5 的 $page.fullPath，保留并解码 query', () => {
    getCurrentPagesMock.mockReturnValue([{
      route: 'pages/login/login',
      options: { redirect: 'fallback-value' },
      $page: {
        fullPath: '/pages/login/login?redirect=%2Fpages%2Findex%2Findex%3Ffrom%3Dshare',
      },
    } as MockPage as ReturnType<typeof getCurrentPages>[number]])

    expect(currRoute()).toEqual({
      path: '/pages/login/login',
      query: { redirect: '/pages/index/index?from=share' },
    })
  })

  it('vapor 没有 fullPath 时使用 route/options', () => {
    getCurrentPagesMock.mockReturnValue([{
      route: 'pages/me/me',
      options: { from: 'login', count: 2, empty: null },
    } as MockPage as ReturnType<typeof getCurrentPages>[number]])

    expect(currRoute()).toEqual({
      path: '/pages/me/me',
      query: { from: 'login', count: '2', empty: '' },
    })
  })

  it('没有当前页面时返回空路由', () => {
    getCurrentPagesMock.mockReturnValue([])

    expect(currRoute()).toEqual({ path: '', query: {} })
  })
})

describe('toLoginPage', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    getCurrentPagesMock.mockReturnValue([])
  })

  afterEach(() => {
    toLoginPage.cancel()
    vi.useRealTimers()
  })

  it('空页面栈时仍能防抖跳转到登录页', () => {
    toLoginPage()
    toLoginPage()
    expect(uni.navigateTo).not.toHaveBeenCalled()
    vi.advanceTimersByTime(500)
    expect(uni.navigateTo).toHaveBeenCalledExactlyOnceWith({ url: '/pages/login/index' })
  })

  it('空页面栈时保留 reLaunch 模式和回跳参数', () => {
    toLoginPage({ mode: 'reLaunch', queryString: '?redirect=%2Fpages%2Fme%2Fme' })
    toLoginPage.flush()
    expect(uni.reLaunch).toHaveBeenCalledExactlyOnceWith({ url: '/pages/login/index?redirect=%2Fpages%2Fme%2Fme' })
    expect(uni.navigateTo).not.toHaveBeenCalled()
  })

  it('已经在登录页时不重复跳转', () => {
    getCurrentPagesMock.mockReturnValue([{ route: 'pages/login/index' } as ReturnType<typeof getCurrentPages>[number]])
    toLoginPage()
    vi.advanceTimersByTime(500)
    expect(uni.navigateTo).not.toHaveBeenCalled()
    expect(uni.reLaunch).not.toHaveBeenCalled()
  })
})
