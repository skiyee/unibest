import { afterEach, describe, expect, it } from 'vitest'
import { configureLoginWebForm } from './loginWebForm'

function formFixture() {
  document.body.innerHTML = `
    <uni-input id="login-username"><input></uni-input>
    <uni-input id="login-password"><input type="password"></uni-input>
    <button id="login-password-toggle">显示密码</button>
  `
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('web login input enhancement', () => {
  it('sets autofill and validation on real inputs instead of wrapper elements', () => {
    formFixture()
    configureLoginWebForm({ usernameError: '', passwordError: '', showPassword: false })
    const password = document.querySelector<HTMLInputElement>('#login-password input')!
    expect(password.id).toBe('login-password-control')
    expect(password.name).toBe('password')
    expect(password.autocomplete).toBe('current-password')
    expect(password.required).toBe(true)
    expect(password.getAttribute('aria-invalid')).toBe('false')
    expect(password.hasAttribute('aria-describedby')).toBe(false)
    expect(document.querySelector('#login-password')!.hasAttribute('required')).toBe(false)
  })

  it('reapplies attributes after a disabled-state replacement and clears old errors', () => {
    formFixture()
    configureLoginWebForm({ usernameError: '', passwordError: '请输入密码', showPassword: false })
    expect(document.querySelector('#login-password input')!.getAttribute('aria-describedby')).toBe('login-password-error')
    document.querySelector('#login-password')!.innerHTML = '<input>'
    configureLoginWebForm({ usernameError: '', passwordError: '', showPassword: true })
    expect(document.querySelector('#login-password input')!.getAttribute('autocomplete')).toBe('current-password')
    expect(document.querySelector('#login-password input')!.getAttribute('aria-invalid')).toBe('false')
    expect(document.querySelector('#login-password input')!.hasAttribute('aria-describedby')).toBe(false)
    expect(document.querySelector('#login-password-toggle')!.getAttribute('aria-pressed')).toBe('true')
  })
})
