import type { CustomRequestOptions, HttpError } from '@/http/types'
import { prepareHttpRequest } from '@/http/interceptor'
import { isRecord, parseResponseEnvelope } from '@/http/response'
import { useTokenStore } from '@/store/token'
import { isDoubleTokenMode } from '@/utils'
import { toLoginPage } from '@/utils/toLoginPage'
import { createHttpError, getResponseMessage, HttpErrorType, isSuccessResultCode, ResultEnum, ShowMessage } from './tools/enum'

interface RefreshTask {
  retry: () => void
  reject: (error: HttpError<unknown>) => void
}

const refreshInFlight = new Map<number, Promise<void>>()
const refreshQueues = new Map<number, RefreshTask[]>()
let observedSessionVersion = -1
let authFailureHandled = false

function createAuthError(raw: unknown, statusCode?: number, code?: number, message = '登录已过期，请重新登录'): HttpError<unknown> {
  return createHttpError({
    type: HttpErrorType.Auth,
    code,
    statusCode,
    message: getResponseMessage(raw, message),
    raw,
  })
}

function getAuthErrorMessage(error: unknown): string {
  if (error instanceof Error)
    return error.message
  if (typeof error === 'string')
    return error
  if (isRecord(error) && typeof error.message === 'string')
    return error.message
  return '未知错误'
}

function logAuthError(message: string, error: unknown) {
  console.error(`${message}: ${getAuthErrorMessage(error)}`)
}

function showToastSafely(options: UniApp.ShowToastOptions) {
  try {
    uni.showToast(options)
  }
  catch (error) {
    logAuthError('显示提示失败', error)
  }
}

function clearAuthAndRedirect(expectedSessionVersion: number) {
  const tokenStore = useTokenStore()
  if (tokenStore.sessionVersion !== expectedSessionVersion || authFailureHandled) {
    return
  }
  authFailureHandled = true
  try {
    tokenStore.clearTokenInfo()
  }
  catch (error) {
    logAuthError('清理失效认证状态失败', error)
  }
  showToastSafely({ title: '登录已过期，请重新登录', icon: 'none' })
  try {
    toLoginPage()
  }
  catch (error) {
    logAuthError('跳转登录页失败', error)
  }
}

function observeCurrentToken() {
  const tokenStore = useTokenStore()
  const sessionVersion = tokenStore.sessionVersion
  if (sessionVersion !== observedSessionVersion) {
    observedSessionVersion = sessionVersion
    authFailureHandled = false
  }
  return {
    token: tokenStore.updateNowTime().validToken,
    sessionVersion,
  }
}

function getRefreshToken(): string {
  const tokenStore = useTokenStore()
  if (tokenStore.isRefreshTokenExpired) {
    return ''
  }
  const tokenInfo: unknown = tokenStore.tokenInfo
  return isRecord(tokenInfo) && typeof tokenInfo.refreshToken === 'string' ? tokenInfo.refreshToken : ''
}

function enqueueRefresh(task: RefreshTask, sessionVersion: number, authError: HttpError<unknown>) {
  const tokenStore = useTokenStore()
  if (tokenStore.sessionVersion !== sessionVersion) {
    task.reject(authError)
    return
  }

  const queue = refreshQueues.get(sessionVersion) || []
  queue.push(task)
  refreshQueues.set(sessionVersion, queue)
  if (refreshInFlight.has(sessionVersion)) {
    return
  }

  const promise = Promise.resolve()
    .then(() => tokenStore.refreshToken())
    .then(() => {
      refreshInFlight.delete(sessionVersion)
      const queued = refreshQueues.get(sessionVersion) || []
      refreshQueues.delete(sessionVersion)
      const currentToken = useTokenStore().updateNowTime().validToken
      if (!currentToken) {
        queued.forEach(item => item.reject(authError))
        return
      }
      showToastSafely({ title: 'token 刷新成功', icon: 'none' })
      queued.forEach((item) => {
        try {
          item.retry()
        }
        catch (retryError) {
          item.reject(createHttpError({
            type: HttpErrorType.Network,
            message: retryError instanceof Error ? retryError.message : '请求重放失败',
            raw: retryError,
          }))
        }
      })
    })
    .catch((refreshError: unknown) => {
      refreshInFlight.delete(sessionVersion)
      const queued = refreshQueues.get(sessionVersion) || []
      refreshQueues.delete(sessionVersion)
      logAuthError('刷新 token 失败', refreshError)
      clearAuthAndRedirect(sessionVersion)
      queued.forEach(item => item.reject(createAuthError(refreshError, undefined, undefined, '登录已过期，请重新登录')))
    })
  refreshInFlight.set(sessionVersion, promise)
}

function showErrorToast(options: CustomRequestOptions, message: string) {
  if (!options.hideErrorToast) {
    showToastSafely({ icon: 'none', title: message })
  }
}

function runSafely(callback: () => void, onError: (error: unknown) => void) {
  try {
    callback()
  }
  catch (error) {
    onError(error)
  }
}

function executeHttp<T>(options: CustomRequestOptions, allowAuthRefresh: boolean): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      const { token: requestToken, sessionVersion: requestSessionVersion } = observeCurrentToken()
      const requestOptions: CustomRequestOptions = { ...options }
      // Native Vapor does not support these response parsing options.
      // #ifdef APP
      delete requestOptions.dataType
      delete requestOptions.responseType
      // #endif
      // #ifndef APP
      requestOptions.dataType = 'json'
      // #ifndef MP-WEIXIN
      requestOptions.responseType = 'json'
      // #endif
      // #endif

      let interceptedOptions = requestOptions
      // Native Vapor does not support the global request interceptor.
      // #ifdef VUE3-VAPOR
      interceptedOptions = prepareHttpRequest(requestOptions)
      // #endif

      const {
        query: _query,
        hideErrorToast: _hideErrorToast,
        skipAuthRefresh,
        skipAuth,
        ...requestConfig
      } = interceptedOptions

      uni.request({
        ...requestConfig,
        success: res => runSafely(() => {
          const rawData: unknown = res.data
          const responseData = parseResponseEnvelope(rawData)
          const code = responseData?.code

          if (res.statusCode === ResultEnum.Unauthorized || code === ResultEnum.Unauthorized) {
            const authError = createAuthError(rawData, res.statusCode, code)
            if (skipAuthRefresh || skipAuth) {
              reject(authError)
              return
            }
            if (!allowAuthRefresh) {
              clearAuthAndRedirect(requestSessionVersion)
              reject(authError)
              return
            }
            if (authFailureHandled) {
              reject(authError)
              return
            }
            const tokenStore = useTokenStore()
            if (tokenStore.sessionVersion !== requestSessionVersion) {
              const currentToken = tokenStore.updateNowTime().validToken
              if (currentToken) {
                // A refresh or new login committed while this request was in
                // flight. Replay once without touching the newer session.
                executeHttp<T>(options, false).then(resolve, reject)
              }
              else {
                reject(authError)
              }
              return
            }
            const currentToken = tokenStore.updateNowTime().validToken
            if (currentToken && currentToken !== requestToken) {
              executeHttp<T>(options, false).then(resolve, reject)
              return
            }
            if (!isDoubleTokenMode || !getRefreshToken()) {
              clearAuthAndRedirect(requestSessionVersion)
              reject(authError)
              return
            }

            enqueueRefresh({
              retry: () => {
                executeHttp<T>(options, false).then(resolve, reject)
              },
              reject,
            }, requestSessionVersion, authError)
            return
          }

          if (typeof res.statusCode !== 'number') {
            const error = createHttpError({
              type: HttpErrorType.Http,
              message: '响应缺少有效的状态码',
              raw: res,
            })
            showErrorToast(options, error.message)
            reject(error)
            return
          }

          if (res.statusCode >= 200 && res.statusCode < 300) {
            if (!responseData) {
              const error = createHttpError({
                type: HttpErrorType.Business,
                statusCode: res.statusCode,
                message: '响应格式错误',
                raw: rawData,
              })
              showErrorToast(options, error.message)
              reject(error)
              return
            }

            if (!isSuccessResultCode(responseData.code)) {
              const error = createHttpError({
                type: HttpErrorType.Business,
                code: responseData.code,
                statusCode: res.statusCode,
                message: getResponseMessage(rawData),
                data: responseData.data,
                raw: rawData,
              })
              showErrorToast(options, error.message)
              reject(error)
              return
            }

            resolve(responseData.data as T)
            return
          }

          const error = createHttpError({
            type: HttpErrorType.Http,
            code,
            statusCode: res.statusCode,
            message: getResponseMessage(rawData, ShowMessage(res.statusCode)),
            data: responseData?.data,
            raw: rawData,
          })
          showErrorToast(options, error.message)
          reject(error)
        }, (callbackError) => {
          const error = createHttpError({
            type: HttpErrorType.Network,
            message: callbackError instanceof Error ? callbackError.message : '请求回调处理失败',
            raw: callbackError,
          } satisfies HttpError<unknown>)
          showErrorToast(options, error.message)
          reject(error)
        }),
        fail: (err) => {
          const error = createHttpError({
            type: HttpErrorType.Network,
            message: '网络错误，换个网络试试',
            raw: err,
          } satisfies HttpError<unknown>)
          showErrorToast(options, error.message)
          reject(error)
        },
      })
    }
    catch (error) {
      const networkError = createHttpError({
        type: HttpErrorType.Network,
        message: error instanceof Error ? error.message : '请求初始化失败',
        raw: error,
      } satisfies HttpError<unknown>)
      showErrorToast(options, networkError.message)
      reject(networkError)
    }
  })
}

export function http<T>(options: CustomRequestOptions) {
  return executeHttp<T>(options, true)
}

/** GET 请求 */
export function httpGet<T>(url: string, query?: Record<string, any>, header?: Record<string, any>, options?: Partial<CustomRequestOptions>) {
  return http<T>({
    url,
    query,
    method: 'GET',
    header,
    ...options,
  })
}

/** POST 请求，第二参为 body，第三参为 query。 */
export function httpPost<T>(url: string, data?: Record<string, any>, query?: Record<string, any>, header?: Record<string, any>, options?: Partial<CustomRequestOptions>) {
  return http<T>({
    url,
    query,
    data,
    method: 'POST',
    header,
    ...options,
  })
}

/** PUT 请求 */
export function httpPut<T>(url: string, data?: Record<string, any>, query?: Record<string, any>, header?: Record<string, any>, options?: Partial<CustomRequestOptions>) {
  return http<T>({
    url,
    query,
    data,
    method: 'PUT',
    header,
    ...options,
  })
}

/** DELETE 请求，仅 query。 */
export function httpDelete<T>(url: string, query?: Record<string, any>, header?: Record<string, any>, options?: Partial<CustomRequestOptions>) {
  return http<T>({
    url,
    query,
    method: 'DELETE',
    header,
    ...options,
  })
}

http.get = httpGet
http.post = httpPost
http.put = httpPut
http.delete = httpDelete

http.Get = httpGet
http.Post = httpPost
http.Put = httpPut
http.Delete = httpDelete
