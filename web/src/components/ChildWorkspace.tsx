import type { Copy } from '../i18n'
import type { Account, Language, Progress } from '../types'
import { ProgressView } from './ProgressView'

interface ChildWorkspaceProps {
  account: Account
  language: Language
  progress: Progress
  copy: Copy
}

export function ChildWorkspace({ account, language, progress, copy }: ChildWorkspaceProps) {
  return (
    <>
      <header className="page-heading child-heading">
        <p className="eyebrow">{copy.child.title}</p>
        <h1>
          {copy.child.greeting}, {account.displayName}
        </h1>
        <p className="lede">{copy.child.intro}</p>
      </header>
      <ProgressView progress={progress} language={language} copy={copy} variant="child" />
    </>
  )
}
