import { computed, ref } from 'vue'
import { useTokenStore } from '@/store/token'
import { getTabbarRedirectPath } from '@/tabbar/store'
import { getLoginRedirect } from '@/utils/toLoginPage'
import { isRecord } from '@/utils/validation'

/** Shared submit flow keeps native and Web forms on the same API boundary. */
export function useLogin() {
  const username = ref('')
  const password = ref('')
  const submitting = ref(false)
  const attempted = ref(false)
  const error = ref('')
  const focusField = ref('')
  const usernameError = computed(() => attempted.value && !username.value.trim() ? '请输入用户名' : '')
  const passwordError = computed(() => attempted.value && !password.value ? '请输入密码' : '')

  async function submit(redirect: unknown) {
    if (submitting.value)
      return
    attempted.value = true
    error.value = ''
    focusField.value = ''
    if (usernameError.value || passwordError.value) {
      focusField.value = usernameError.value ? 'username' : 'password'
      return
    }
    submitting.value = true
    try {
      await useTokenStore().login({ username: username.value.trim(), password: password.value })
      password.value = ''
      const destination = getLoginRedirect(redirect)
      const url = getTabbarRedirectPath(destination) || destination
      await new Promise<void>((resolve, reject) => {
        uni.reLaunch({ url, success: () => resolve(), fail: reject })
      })
    }
    catch (cause) {
      error.value = isRecord(cause) && typeof cause.message === 'string'
        ? cause.message
        : cause instanceof Error ? cause.message : '登录失败，请重试'
    }
    finally {
      submitting.value = false
    }
  }

  return { username, password, submitting, attempted, error, focusField, usernameError, passwordError, submit }
}
