import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useLogin } from './useLogin'

const state = vi.hoisted(() => ({ login: vi.fn(), guard: vi.fn(() => '') }))
vi.mock('@/store/token', () => ({ useTokenStore: () => ({ login: state.login }) }))
vi.mock('@/tabbar/store', () => ({ getTabbarRedirectPath: state.guard }))

beforeEach(() => {
  state.login.mockReset().mockResolvedValue({})
  state.guard.mockReset().mockReturnValue('')
  vi.mocked(uni.reLaunch).mockReset().mockImplementation((options) => {
    options.success?.({ errMsg: 'reLaunch:ok' })
  })
})

describe('login submit flow', () => {
  it('starts neutral and focuses the first empty field only after submit', async () => {
    const login = useLogin()
    expect(login.usernameError.value).toBe('')
    await login.submit('')
    expect(login.usernameError.value).toBe('请输入用户名')
    expect(login.focusField.value).toBe('username')
    expect(state.login).not.toHaveBeenCalled()
  })

  it('preserves password whitespace and returns to a registered page after login', async () => {
    const login = useLogin()
    login.username.value = ' alice '
    login.password.value = ' secret '
    await login.submit('/pages/me/me?from=login')
    expect(state.login).toHaveBeenCalledExactlyOnceWith({ username: 'alice', password: ' secret ' })
    expect(uni.reLaunch).toHaveBeenCalledWith(expect.objectContaining({ url: '/pages/me/me?from=login' }))
    expect(login.password.value).toBe('')
    expect(login.submitting.value).toBe(false)
  })

  it('prevents duplicate submissions while the login request is pending', async () => {
    let finish: () => void = () => {}
    state.login.mockImplementation(() => new Promise<void>((resolve) => {
      finish = resolve
    }))
    const login = useLogin()
    login.username.value = 'alice'
    login.password.value = 'secret'
    const pending = login.submit('')
    await login.submit('')
    expect(state.login).toHaveBeenCalledTimes(1)
    finish()
    await pending
  })

  it('shows backend failure and permits retry without navigating', async () => {
    state.login.mockRejectedValue({ message: '用户名或密码错误' })
    const login = useLogin()
    login.username.value = 'alice'
    login.password.value = 'secret'
    await login.submit('')
    expect(login.error.value).toBe('用户名或密码错误')
    expect(login.submitting.value).toBe(false)
    expect(uni.reLaunch).not.toHaveBeenCalled()
  })

  it('rechecks role permissions on return navigation', async () => {
    state.guard.mockReturnValue('/pages/me/me')
    const login = useLogin()
    login.username.value = 'alice'
    login.password.value = 'secret'
    await login.submit('/pages/about/about')
    expect(uni.reLaunch).toHaveBeenCalledWith(expect.objectContaining({ url: '/pages/me/me' }))
  })
})
