import type { Copy } from '../i18n'

interface CodeFieldProps {
  copy: Copy
  value: string
  onChange: (value: string) => void
}

/** Six digits from the authenticator app. */
export function CodeField({ copy, value, onChange }: CodeFieldProps) {
  return (
    <>
      <label htmlFor="admin-code">{copy.admin.code}</label>
      <input
        id="admin-code"
        className="large-field"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </>
  )
}
