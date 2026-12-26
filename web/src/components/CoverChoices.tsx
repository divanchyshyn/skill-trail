import type { Copy } from '../i18n'
import type { Edition } from '../types'
import type { CoverChange } from '../useCoverChange'

interface CoverChoicesProps {
  copy: Copy
  editions: Edition[]
  change: CoverChange
}

/** The covers the library has for a title. One tap picks one. */
export function CoverChoices({ copy, editions, change }: CoverChoicesProps) {
  return (
    <ul className="cover-choices">
      {editions.map((edition) => (
        <li key={edition.picture}>
          <button
            type="button"
            aria-pressed={edition.picture === change.saving}
            aria-disabled={change.saving !== null}
            onClick={() => change.choose(edition)}
          >
            <img src={edition.preview} alt="" />
            <span>{edition.title}</span>{' '}
            <small>
              {[edition.year, edition.pages && `${edition.pages} ${copy.covers.pages}`]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </button>
        </li>
      ))}
    </ul>
  )
}
