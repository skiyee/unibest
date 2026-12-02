/* eslint-disable style/indent */
import type { PageMetaDatum, SubPackages } from '@uni-helper/vite-plugin-uni-pages'
/** 如果是运行抖音小程序，就不引入 @uni-helper/uni-env，否则运行报错（找不到process) */
import { isMpWeixin } from '@uni-helper/uni-env'

import { pages, subPackages } from '@/pages.json'
import { isRecord } from './validation'

export interface PageInstance {
  route?: string
  options?: Record<string, string | number | boolean | null | undefined>
}

export function getLastPage() {
  const pages = getCurrentPages()
  return pages[pages.length - 1] as PageInstance | undefined
}

/**
 * 获取当前页面路由的 path 路径和 redirectPath 路径
 * path 如 '/pages/login/login'
 * redirectPath 如 '/pages/demo/base/route-interceptor'
 */
export function currRoute() {
  const lastPage = getLastPage()
  if (!lastPage) {
    return {
      path: '',
      query: {},
    }
  }
  const route = lastPage.route
  if (typeof route !== 'string' || !route) {
    return { path: '', query: {} }
  }
  const query: Record<string, string> = {}
  if (isRecord(lastPage.options)) {
    Object.entries(lastPage.options).forEach(([key, value]) => {
      if (['__proto__', 'constructor', 'prototype'].includes(key))
        return
      if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) {
        query[key] = String(value ?? '')
      }
    })
  }
  return { path: route.startsWith('/') ? route : `/${route}`, query }
}

/** Decode one URL encoding layer; malformed external input remains readable. */
export function ensureDecodeURIComponent(value: unknown): string {
  if (typeof value !== 'string')
    return ''
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '))
  }
  catch {
    return value
  }
}

/** Parse route query flags/empty values without throwing on untrusted input. */
export function parseUrlToObj(url: string) {
  const fragmentless = url.split('#', 1)[0]
  const separator = fragmentless.indexOf('?')
  const path = separator < 0 ? fragmentless : fragmentless.slice(0, separator)
  const query: Record<string, string> = {}
  if (separator >= 0) {
    for (const item of fragmentless.slice(separator + 1).split('&')) {
      if (!item)
        continue
      const equals = item.indexOf('=')
      const key = ensureDecodeURIComponent(equals < 0 ? item : item.slice(0, equals))
      if (!key || ['__proto__', 'constructor', 'prototype'].includes(key))
        continue
      query[key] = ensureDecodeURIComponent(equals < 0 ? '' : item.slice(equals + 1))
    }
  }
  return { path, query }
}
/**
 * 得到所有的需要登录的 pages，包括主包和分包的
 * 这里设计得通用一点，可以传递 key 作为判断依据，默认是 excludeLoginPath, 与 route-block 配对使用
 * 如果没有传 key，则表示所有的 pages，如果传递了 key, 则表示通过 key 过滤
 */
export function getAllPages(key?: string) {
  // 这里处理主包
  const mainPages = (pages as PageMetaDatum[])
    .filter(page => !key || page[key])
    .map(page => ({
      ...page,
      path: `/${page.path}`,
    }))

  // 这里处理分包
  const subPages: PageMetaDatum[] = []
    ; (subPackages as SubPackages).forEach((subPageObj) => {
      // console.log(subPageObj)
      const { root } = subPageObj
      subPageObj.pages
        .filter(page => !key || page[key])
        .forEach((page) => {
          subPages.push({
            ...page,
            path: `/${root}/${page.path}`,
          })
        })
    })
  const result = [...mainPages, ...subPages]
  // console.log(`getAllPages by ${key} result: `, result)
  return result
}

export function getCurrentPageI18nKey() {
  const routeObj = currRoute()
  const currPage = (pages as PageMetaDatum[]).find(page => `/${page.path}` === routeObj.path)
  if (!currPage) {
    console.warn('路由不正确')
    return ''
  }
  console.log(currPage)
  console.log(currPage.style.navigationBarTitleText)
  return currPage.style?.navigationBarTitleText || ''
}

/**
 * 根据微信小程序当前环境，判断应该获取的 baseUrl
 */
export function getEnvBaseUrl() {
  // 默认请求地址。微信小程序如果没有配置专用地址，也会回退到这个地址。
  let baseUrl = import.meta.env.VITE_SERVER_BASEURL

  // 微信小程序端环境区分
  if (isMpWeixin) {
    const {
      miniProgram: { envVersion },
    } = uni.getAccountInfoSync()
    const weixinBaseUrlMap: Record<string, string | undefined> = {
      develop: import.meta.env.VITE_SERVER_BASEURL__WEIXIN_DEVELOP,
      trial: import.meta.env.VITE_SERVER_BASEURL__WEIXIN_TRIAL,
      release: import.meta.env.VITE_SERVER_BASEURL__WEIXIN_RELEASE,
    }

    baseUrl = weixinBaseUrlMap[envVersion] || baseUrl
  }

  return baseUrl
}

/**
 * 是否是双token模式
 */
export const isDoubleTokenMode = import.meta.env.VITE_AUTH_MODE === 'double'

/**
 * 首页路径，通过 page.json 里面的 type 为 home 的页面获取，如果没有，则默认是第一个页面
 * 通常为 /pages/index/index
 */
export const HOME_PAGE = `/${(pages as PageMetaDatum[]).find(page => page.type === 'home')?.path || (pages as PageMetaDatum[])[0].path}`
