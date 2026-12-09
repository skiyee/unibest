import { isDoubleTokenRes, isSingleTokenRes, isUserInfoRes } from '@/api/types/login'
import { isRecord } from '@/utils/validation'

function serializeValidatedState(key: string, value: unknown): string | null {
  if (!isRecord(value))
    return null
  if (key === 'token') {
    const valid = import.meta.env.VITE_AUTH_MODE === 'double' ? isDoubleTokenRes(value.tokenInfo) : isSingleTokenRes(value.tokenInfo)
    // Ignore arbitrary persisted fields, including a stale clock/session version.
    return valid ? JSON.stringify({ tokenInfo: value.tokenInfo }) : null
  }
  if (key === 'user') {
    return isUserInfoRes(value.userInfo) ? JSON.stringify({ userInfo: value.userInfo }) : null
  }
  return JSON.stringify(value)
}

/** Validate before both Pinia hydration and asynchronous subscription writes. */
export const persistedStateStorage = {
  getItem(key: string): string | null {
    const raw: unknown = uni.getStorageSync(key)
    if (raw === '' || raw === null || raw === undefined)
      return null
    try {
      const normalized = serializeValidatedState(key, typeof raw === 'string' ? JSON.parse(raw) : raw)
      if (normalized !== null)
        return normalized
    }
    catch {
      // Remove corrupt storage instead of hydrating partially trusted state.
    }
    uni.removeStorageSync(key)
    return null
  },
  setItem(key: string, value: string) {
    let normalized: string | null = null
    try {
      normalized = serializeValidatedState(key, JSON.parse(value))
    }
    catch {
      // In particular, never write the empty logged-out token/user placeholders.
    }
    if (normalized === null)
      uni.removeStorageSync(key)
    else
      uni.setStorageSync(key, normalized)
  },
}
