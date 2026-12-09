import type { CustomRequestOptions } from '@/http/types'
import { useTokenStore } from '@/store'
import { getEnvBaseUrl } from '@/utils'
import { stringifyQuery } from './tools/queryString'

interface IRequestUrlProxy {
  enabled: boolean
  prefix: string
}

export function resolveRequestUrl(url: string, requestBaseUrl: string, proxy?: IRequestUrlProxy): string {
  if (url.startsWith('http')) {
    return url
  }
  if (proxy?.enabled) {
    return proxy.prefix + url
  }
  return requestBaseUrl + url
}

// 请求基准地址
const baseUrl = getEnvBaseUrl()

/** Prepare a copy so retries never append the same query twice. */
export function prepareHttpRequest<T extends CustomRequestOptions>(options: T): T & CustomRequestOptions {
  const prepared = {
    ...options,
    header: { ...options.header },
  } as T & CustomRequestOptions

  if (prepared.query) {
    const queryStr = stringifyQuery(prepared.query)
    if (queryStr) {
      prepared.url += prepared.url.includes('?') ? `&${queryStr}` : `?${queryStr}`
    }
  }

  if (!prepared.url.startsWith('http')) {
    // #ifdef H5
    prepared.url = resolveRequestUrl(prepared.url, baseUrl, {
      enabled: import.meta.env.VITE_APP_PROXY_ENABLE === 'true',
      prefix: import.meta.env.VITE_APP_PROXY_PREFIX,
    })
    // #endif
    // #ifndef H5
    prepared.url = resolveRequestUrl(prepared.url, baseUrl)
    // #endif
  }

  prepared.timeout = 60000

  if (prepared.skipAuth) {
    delete prepared.header.Authorization
    delete prepared.header.authorization
    return prepared
  }

  const token = useTokenStore().updateNowTime().validToken
  if (token) {
    prepared.header.Authorization = `Bearer ${token}`
  }
  return prepared
}

export const requestInterceptor = {
  install() {
    uni.addInterceptor('request', { invoke: prepareHttpRequest })
    uni.addInterceptor('uploadFile', { invoke: prepareHttpRequest })
  },
}
