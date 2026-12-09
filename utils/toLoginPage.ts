import { getAllPages, getLastPage, HOME_PAGE, parseUrlToObj } from '@/utils'
import { debounce } from '@/utils/debounce'

export const LOGIN_PAGE = '/pages/login/index'

interface ToLoginPageOptions {
  mode?: 'navigateTo' | 'reLaunch'
  queryString?: string
}

/** Navigation options are already decoded by uni-app; never decode them again. */
export function getLoginRedirect(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.split('').some(character => character.charCodeAt(0) <= 32)) {
    return HOME_PAGE
  }
  const { path } = parseUrlToObj(value)
  if (path === LOGIN_PAGE || !getAllPages().some(page => page.path === path)) {
    return HOME_PAGE
  }
  return value
}

/** Debounce expired-session navigation and preserve a validated local return route. */
export const toLoginPage = debounce((options: ToLoginPageOptions = {}) => {
  const currentPage = getLastPage()
  const route = currentPage?.route
  const currentPath = typeof route === 'string' ? (route.startsWith('/') ? route : `/${route}`) : ''
  if (currentPath === LOGIN_PAGE) {
    return
  }
  let queryString = options.queryString || ''
  if (!queryString && currentPath) {
    const redirect = getLoginRedirect(currentPath)
    queryString = `?redirect=${encodeURIComponent(redirect)}`
  }
  const url = `${LOGIN_PAGE}${queryString}`
  if (options.mode === 'reLaunch') {
    uni.reLaunch({ url })
  }
  else {
    uni.navigateTo({ url })
  }
}, 500)
