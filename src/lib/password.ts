export interface PasswordRequirement {
  label: string
  short: string
  met: boolean
}

export function passwordRequirements(password: string): PasswordRequirement[] {
  return [
    { label: 'At least 8 characters', short: '8 characters', met: password.length >= 8 },
    { label: 'At least one letter', short: 'a letter', met: /[a-zA-Z]/.test(password) },
    { label: 'At least one uppercase letter', short: 'a CAPITAL letter', met: /[A-Z]/.test(password) },
    { label: 'At least one number', short: 'a number', met: /[0-9]/.test(password) },
    { label: 'At least one symbol', short: 'a symbol like !', met: /[^a-zA-Z0-9]/.test(password) },
  ]
}
