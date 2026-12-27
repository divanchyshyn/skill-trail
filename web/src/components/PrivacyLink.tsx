import { PRIVACY_ADDRESS } from '../emailLink'
import type { Copy } from '../i18n'

export function PrivacyLink({ copy }: { copy: Copy }) {
  return (
    <a className="text-link" href={PRIVACY_ADDRESS}>
      {copy.common.privacy}
    </a>
  )
}
