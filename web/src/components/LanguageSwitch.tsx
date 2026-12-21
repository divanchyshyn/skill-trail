import type { Language } from '../types'

interface LanguageSwitchProps {
  language: Language
  label: string
  onChange: (language: Language) => void
  disabled?: boolean
}

export function LanguageSwitch({
  language,
  label,
  onChange,
  disabled = false,
}: LanguageSwitchProps) {
  return (
    <div className="language-switch" role="group" aria-label={label}>
      <button
        type="button"
        className="language-option"
        aria-pressed={language === 'nb'}
        onClick={() => onChange('nb')}
        disabled={disabled}
        lang="nb"
      >
        Norsk
      </button>
      <button
        type="button"
        className="language-option"
        aria-pressed={language === 'en'}
        onClick={() => onChange('en')}
        disabled={disabled}
        lang="en"
      >
        English
      </button>
    </div>
  )
}
