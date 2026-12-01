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

// 拦截器配置
const httpInterceptor = {
  // 拦截前触发
  invoke(options: CustomRequestOptions) {
    // 如果您使用了alova，则请把下面的代码放开注释
    // alova 执行流程：alova beforeRequest --> 本拦截器 --> alova responded
    // return options

    // 非 alova 请求，正常执行
    // 接口请求支持通过 query 参数配置 queryString
    if (options.query) {
      const queryStr = stringifyQuery(options.query)
      if (queryStr) {
        if (options.url.includes('?')) {
          options.url += `&${queryStr}`
        }
        else {
          options.url += `?${queryStr}`
        }
      }
    }
    // Non-absolute URLs use the platform-specific proxy/base URL.
    if (!options.url.startsWith('http')) {
      // #ifdef H5
      options.url = resolveRequestUrl(options.url, baseUrl, {
        enabled: JSON.parse(import.meta.env.VITE_APP_PROXY_ENABLE),
        prefix: import.meta.env.VITE_APP_PROXY_PREFIX,
      })
      // #endif
      // #ifndef H5
      options.url = resolveRequestUrl(options.url, baseUrl)
      // #endif
      // TIPS: 如果需要对接多个后端服务，也可以在这里处理，拼接成所需要的地址
    }
    // 1. 请求超时
    options.timeout = 60000 // 60s
    // 2. （可选）添加小程序端请求头标识
    options.header = {
      ...options.header,
    }
    // 3. 添加 token 请求头标识
    const tokenStore = useTokenStore()
    const token = tokenStore.updateNowTime().validToken

    if (token) {
      options.header.Authorization = `Bearer ${token}`
    }
    return options
  },
}

export function prepareHttpRequest<T extends CustomRequestOptions>(options: T): T & CustomRequestOptions {
  return httpInterceptor.invoke(options) as T & CustomRequestOptions
}

export const requestInterceptor = {
  install() {
    // 拦截 request 请求
    uni.addInterceptor('request', httpInterceptor)
    // 拦截 uploadFile 文件上传
    uni.addInterceptor('uploadFile', httpInterceptor)
  },
}
