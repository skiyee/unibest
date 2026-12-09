interface LoginFormState {
  usernameError: string
  passwordError: string
  showPassword: boolean
}

/** H5-only DOM enhancement for the native inputs wrapped by uni-input. */
export function configureLoginWebForm(state: LoginFormState, root: Document = document) {
  for (const field of ['username', 'password'] as const) {
    const host = root.getElementById(`login-${field}`)
    const input = host instanceof HTMLInputElement ? host : host?.querySelector('input')
    if (!(input instanceof HTMLInputElement))
      continue
    input.id = `login-${field}-control`
    input.name = field
    input.required = true
    input.autocomplete = field === 'username' ? 'username' : 'current-password'
    input.setAttribute('autocapitalize', 'none')
    input.setAttribute('autocorrect', 'off')
    input.spellcheck = false
    input.setAttribute('aria-label', field === 'username' ? '用户名' : '密码')
    const message = field === 'username' ? state.usernameError : state.passwordError
    input.setAttribute('aria-invalid', String(Boolean(message)))
    if (message)
      input.setAttribute('aria-describedby', `login-${field}-error`)
    else
      input.removeAttribute('aria-describedby')
  }
  root.getElementById('login-password-toggle')?.setAttribute('aria-pressed', String(state.showPassword))
}
