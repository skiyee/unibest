import type {
  ILoginForm,
} from '@/api/login'
import type { IAuthLoginRes } from '@/api/types/login'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue' // 修复：导入 computed
import {
  login as _login,
  logout as _logout,
  refreshToken as _refreshToken,
  wxLogin as _wxLogin,
  getUserInfo,
  getWxCode,
} from '@/api/login'
import { isDoubleTokenRes, isSingleTokenRes } from '@/api/types/login'
import { isDoubleTokenMode } from '@/utils'
import { useUserStore } from './user'

// 初始化状态
const tokenInfoState = isDoubleTokenMode
  ? {
      accessToken: '',
      accessExpiresIn: 0,
      refreshToken: '',
      refreshExpiresIn: 0,
    }
  : {
      token: '',
      expiresIn: 0,
    }

const SESSION_CHANGED_MESSAGE = '登录会话已变化'

function getAuthErrorMessage(error: unknown): string {
  if (error instanceof Error)
    return error.message
  if (typeof error === 'string')
    return error
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string')
    return error.message
  return '未知错误'
}

function logAuthError(message: string, error: unknown) {
  console.error(`${message}: ${getAuthErrorMessage(error)}`)
}

export const useTokenStore = defineStore(
  'token',
  () => {
    // 定义用户信息
    const tokenInfo = ref<IAuthLoginRes>({ ...tokenInfoState })
    // 每次本地会话提交或清除都会递增，用于拒绝过期异步响应。
    const sessionVersion = ref(0)

    // 添加一个时间戳 ref 作为响应式依赖
    const nowTime = ref(Date.now())
    /**
     * 更新响应式数据:now
     * 确保isTokenExpired/isRefreshTokenExpired重新计算,而不是用错误过期缓存值
     * 可useTokenStore内部适时调用;也可链式调用:tokenStore.updateNowTime().hasLogin
     * @returns 最新的tokenStore实例
     */
    const updateNowTime = () => {
      nowTime.value = Date.now()
      return useTokenStore()
    }

    // 设置用户信息
    const setTokenInfo = (val: unknown) => {
      const valid = isDoubleTokenMode ? isDoubleTokenRes(val) : isSingleTokenRes(val)
      if (!valid || (!isSingleTokenRes(val) && !isDoubleTokenRes(val))) {
        throw new Error('登录凭证格式不正确')
      }
      sessionVersion.value += 1
      updateNowTime()
      const now = Date.now()
      if (isSingleTokenRes(val)) {
        tokenInfo.value = { token: val.token, expiresIn: val.expiresIn }
        uni.setStorageSync('accessTokenExpireTime', now + val.expiresIn * 1000)
        uni.removeStorageSync('refreshTokenExpireTime')
      }
      else {
        tokenInfo.value = {
          accessToken: val.accessToken,
          refreshToken: val.refreshToken,
          accessExpiresIn: val.accessExpiresIn,
          refreshExpiresIn: val.refreshExpiresIn,
        }
        uni.setStorageSync('accessTokenExpireTime', now + val.accessExpiresIn * 1000)
        uni.setStorageSync('refreshTokenExpireTime', now + val.refreshExpiresIn * 1000)
      }
    }

    /** Authentication expiry only clears local state; it must never make a request. */
    const clearTokenInfo = () => {
      sessionVersion.value += 1
      tokenInfo.value = { ...tokenInfoState }
      updateNowTime()
      uni.removeStorageSync('accessTokenExpireTime')
      uni.removeStorageSync('refreshTokenExpireTime')
      uni.removeStorageSync('token')
      useUserStore().clearUserInfo()
    }

    /**
     * 判断token是否过期
     */
    const isTokenExpired = computed(() => {
      if (!tokenInfo.value) {
        return true
      }

      const now = nowTime.value
      const expireTime = uni.getStorageSync('accessTokenExpireTime')

      return typeof expireTime !== 'number' || !Number.isFinite(expireTime) || now >= expireTime
    })

    /**
     * 判断refreshToken是否过期
     */
    const isRefreshTokenExpired = computed(() => {
      if (!isDoubleTokenMode)
        return true

      const now = nowTime.value
      const refreshExpireTime = uni.getStorageSync('refreshTokenExpireTime')

      return typeof refreshExpireTime !== 'number' || !Number.isFinite(refreshExpireTime) || now >= refreshExpireTime
    })

    /** 登录成功后先提交 Token，再按会话代际提交用户信息。 */
    async function _postLogin(tokenInfo: IAuthLoginRes, expectedVersion: number) {
      if (expectedVersion !== sessionVersion.value) {
        throw new Error(SESSION_CHANGED_MESSAGE)
      }
      setTokenInfo(tokenInfo)
      const committedVersion = sessionVersion.value
      try {
        const userInfo = await getUserInfo()
        if (committedVersion !== sessionVersion.value) {
          throw new Error(SESSION_CHANGED_MESSAGE)
        }
        useUserStore().setUserInfo(userInfo)
        return committedVersion
      }
      catch (error) {
        if (committedVersion === sessionVersion.value) {
          clearTokenInfo()
        }
        throw error
      }
    }

    /** 普通登录。 */
    const login = async (loginForm: ILoginForm) => {
      const requestVersion = sessionVersion.value
      try {
        const res = await _login(loginForm)
        if (requestVersion !== sessionVersion.value) {
          throw new Error(SESSION_CHANGED_MESSAGE)
        }
        const committedVersion = await _postLogin(res, requestVersion)
        if (committedVersion !== sessionVersion.value) {
          throw new Error(SESSION_CHANGED_MESSAGE)
        }
        uni.showToast({ title: '登录成功', icon: 'success' })
        return res
      }
      catch (error) {
        logAuthError('登录失败', error)
        uni.showToast({ title: '登录失败，请重试', icon: 'error' })
        throw error
      }
      finally {
        updateNowTime()
      }
    }

    /** 微信登录。 */
    const wxLogin = async () => {
      const requestVersion = sessionVersion.value
      try {
        const code = await getWxCode()
        if (requestVersion !== sessionVersion.value) {
          throw new Error(SESSION_CHANGED_MESSAGE)
        }
        const res = await _wxLogin(code)
        if (requestVersion !== sessionVersion.value) {
          throw new Error(SESSION_CHANGED_MESSAGE)
        }
        const committedVersion = await _postLogin(res, requestVersion)
        if (committedVersion !== sessionVersion.value) {
          throw new Error(SESSION_CHANGED_MESSAGE)
        }
        uni.showToast({ title: '登录成功', icon: 'success' })
        return res
      }
      catch (error) {
        logAuthError('微信登录失败', error)
        uni.showToast({ title: '微信登录失败，请重试', icon: 'error' })
        throw error
      }
      finally {
        updateNowTime()
      }
    }

    /** 主动退出登录；仅清除发起退出时的同一会话。 */
    const logout = async () => {
      const requestVersion = sessionVersion.value
      try {
        await _logout()
      }
      catch (error) {
        logAuthError('退出登录失败', error)
      }
      finally {
        if (requestVersion === sessionVersion.value) {
          clearTokenInfo()
        }
      }
    }

    /** 刷新 Token；旧会话的刷新响应不得覆盖新会话。 */
    const refreshToken = async () => {
      if (!isDoubleTokenMode) {
        throw new Error('单token模式不支持刷新token')
      }
      const requestVersion = sessionVersion.value
      try {
        updateNowTime()
        if (isRefreshTokenExpired.value) {
          throw new Error('refreshToken已过期')
        }
        if (!isDoubleTokenRes(tokenInfo.value) || !tokenInfo.value.refreshToken) {
          throw new Error('无效的refreshToken')
        }

        const refreshToken = tokenInfo.value.refreshToken
        const res = await _refreshToken(refreshToken)
        if (requestVersion !== sessionVersion.value) {
          throw new Error(SESSION_CHANGED_MESSAGE)
        }
        setTokenInfo(res)
        return res
      }
      catch (error) {
        logAuthError('刷新token失败', error)
        throw error
      }
      finally {
        updateNowTime()
      }
    }

    /**
     * 获取有效的token
     * 注意：在computed中不直接调用异步函数，只做状态判断
     * 实际的刷新操作应由调用方处理
     * 建议这样使用 tokenStore.updateNowTime().validToken
     */
    const getValidToken = computed(() => {
      // token已过期，返回空
      if (isTokenExpired.value) {
        return ''
      }

      if (!isDoubleTokenMode) {
        return isSingleTokenRes(tokenInfo.value) ? tokenInfo.value.token : ''
      }
      else {
        return isDoubleTokenRes(tokenInfo.value) ? tokenInfo.value.accessToken : ''
      }
    })

    /**
     * 检查是否有登录信息（不考虑token是否过期）
     */
    const hasLoginInfo = computed(() => {
      if (!tokenInfo.value) {
        return false
      }
      if (isDoubleTokenMode) {
        return isDoubleTokenRes(tokenInfo.value) && !!tokenInfo.value.accessToken
      }
      else {
        return isSingleTokenRes(tokenInfo.value) && !!tokenInfo.value.token
      }
    })

    /**
     * 检查是否已登录且token有效
     * 建议这样使用tokenStore.updateNowTime().hasLogin
     */
    const hasValidLogin = computed(() => {
      return hasLoginInfo.value && !isTokenExpired.value
    })

    /**
     * 尝试获取有效的token，如果过期且可刷新，则刷新token
     * @returns 有效的token或空字符串
     */
    const tryGetValidToken = async (): Promise<string> => {
      updateNowTime()
      if (!getValidToken.value && isDoubleTokenMode && !isRefreshTokenExpired.value) {
        try {
          await refreshToken()
          return getValidToken.value
        }
        catch (error) {
          logAuthError('尝试刷新token失败', error)
          return ''
        }
      }
      return getValidToken.value
    }

    return {
      // 核心API方法
      login,
      wxLogin,
      logout,
      clearTokenInfo,

      // 认证状态判断（最常用的）
      hasLogin: hasValidLogin,

      // 内部系统使用的方法
      refreshToken,
      isRefreshTokenExpired,
      tryGetValidToken,
      validToken: getValidToken,

      // 调试或特殊场景可能需要直接访问的信息
      tokenInfo,
      sessionVersion,
      setTokenInfo,
      updateNowTime,
    }
  },
  {
    // 添加持久化配置，确保刷新页面后token信息不丢失
    persist: { paths: ['tokenInfo'] },
  },
)
