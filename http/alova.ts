import AdapterUniapp from '@alova/adapter-uniapp'
import { createAlova } from 'alova'
import VueHook from 'alova/vue'
import { prepareHttpRequest } from '@/http/interceptor'
import { isRecord, parseResponseEnvelope } from '@/http/response'
import { useTokenStore } from '@/store'
import { toLoginPage } from '@/utils/toLoginPage'
import { ContentTypeEnum, isSuccessResultCode, ResultEnum, ShowMessage } from './tools/enum'

export const API_DOMAINS = {
  DEFAULT: import.meta.env.VITE_SERVER_BASEURL,
  SECONDARY: import.meta.env.VITE_SERVER_BASEURL_SECONDARY,
}

function resolveDomainUrl(url: string, domain?: string): string {
  if (!domain || /^https?:\/\//i.test(url)) {
    return url
  }
  return `${domain.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`
}

function getQueryRecord(params: unknown): Record<string, unknown> {
  return isRecord(params) ? params : {}
}

function getRawQuery(params: unknown): string {
  return typeof params === 'string' ? params.replace(/^\?/, '') : ''
}

function logAuthError(message: string, error: unknown) {
  const detail = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : isRecord(error) && typeof error.message === 'string' ? error.message : '未知错误'
  console.error(`${message}: ${detail}`)
}

const alovaInstance = createAlova({
  baseURL: API_DOMAINS.DEFAULT,
  ...AdapterUniapp(),
  timeout: 60000,
  statesHook: VueHook,
  beforeRequest(method) {
    const meta = isRecord(method.config.meta) ? method.config.meta : {}
    const ignoreAuth = meta.ignoreAuth === true
    const domain = typeof meta.domain === 'string' && meta.domain ? meta.domain : undefined
    const tokenStore = useTokenStore()
    const sessionVersion = tokenStore.sessionVersion
    const headers: Record<string, unknown> = isRecord(method.config.headers) ? { ...method.config.headers } : {}

    headers['Content-Type'] = headers['Content-Type'] || ContentTypeEnum.JSON
    headers.Accept = headers.Accept || 'application/json, text/plain, */*'
    if (ignoreAuth) {
      delete headers.Authorization
      delete headers.authorization
    }
    else {
      const token = tokenStore.updateNowTime().validToken
      if (token) {
        headers.Authorization = `Bearer ${token}`
      }
    }
    method.config.headers = headers
    Object.assign(method.config, { skipAuth: ignoreAuth, authSessionVersion: sessionVersion })

    if (domain) {
      method.baseURL = domain
    }

    // Native Vapor has no global request interceptor. Prepare the final URL,
    // query, timeout and auth header here, then prevent Alova from appending
    // the same params a second time.
    // #ifdef VUE3-VAPOR
    let url = resolveDomainUrl(method.url, domain)
    const rawQuery = getRawQuery(method.config.params)
    if (rawQuery) {
      url += url.includes('?') ? `&${rawQuery}` : `?${rawQuery}`
    }
    const prepared = prepareHttpRequest({
      url,
      query: getQueryRecord(method.config.params),
      header: headers,
      timeout: method.config.timeout,
      skipAuth: ignoreAuth,
    })
    method.url = prepared.url
    method.config.headers = prepared.header
    method.config.timeout = prepared.timeout
    method.config.params = {}
    // #endif
  },
  responded(response, method) {
    const requestType = method.config.requestType
    if (requestType === 'upload' || requestType === 'download') {
      return response
    }

    const responseRecord: Record<string, unknown> = isRecord(response) ? response : {}
    const statusCode = responseRecord.statusCode
    const rawData = responseRecord.data
    const responseData = parseResponseEnvelope(rawData)
    const meta = isRecord(method.config.meta) ? method.config.meta : {}
    const ignoreAuth = meta.ignoreAuth === true
    const toast = meta.toast !== false

    if (statusCode === ResultEnum.Unauthorized || responseData?.code === ResultEnum.Unauthorized) {
      const message = responseData?.message || responseData?.msg || ShowMessage(ResultEnum.Unauthorized)
      const requestSessionVersion = (method.config as unknown as Record<string, unknown>).authSessionVersion
      const tokenStore = useTokenStore()
      const sameSession = typeof requestSessionVersion === 'number'
        && tokenStore.sessionVersion === requestSessionVersion
      if (!ignoreAuth && sameSession) {
        try {
          tokenStore.clearTokenInfo()
        }
        catch (error) {
          logAuthError('清理失效认证状态失败', error)
        }
        try {
          toLoginPage({ mode: 'reLaunch' })
        }
        catch (error) {
          logAuthError('跳转登录页失败', error)
        }
      }
      if (toast) {
        uni.showToast({ title: message, icon: 'none' })
      }
      throw new Error(message)
    }

    if (typeof statusCode !== 'number' || statusCode < 200 || statusCode >= 300) {
      const message = typeof statusCode === 'number' ? ShowMessage(statusCode) : '响应缺少有效的状态码'
      if (toast) {
        uni.showToast({ title: message, icon: 'none' })
      }
      throw new Error(message)
    }

    if (!responseData) {
      const message = '响应格式错误'
      if (toast) {
        uni.showToast({ title: message, icon: 'none' })
      }
      throw new Error(message)
    }

    if (!isSuccessResultCode(responseData.code)) {
      const message = responseData.message || responseData.msg || `请求错误(${responseData.code})`
      if (toast) {
        uni.showToast({ title: message, icon: 'none' })
      }
      throw new Error(message)
    }

    return responseData.data
  },
})

export const http = alovaInstance
