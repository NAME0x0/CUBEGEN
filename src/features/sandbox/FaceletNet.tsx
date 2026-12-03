import { UNKNOWN, type DraftFacelet } from '../../core/cube'
import { faceletLabel } from '../../core/geometry'
import { FACES } from '../../core/notation'
import { PALETTE, stickerStyle } from './palette'

const colors = [...FACES, UNKNOWN]

type Props = {
  facelets: readonly DraftFacelet[]
  layer: ReadonlySet<number>
  changed: ReadonlySet<number>
  editor:
    | {
        onSelect: (index: number) => void
        onPaint: (index: number, color: DraftFacelet) => void
      }
    | undefined
}

export function FaceletNet({ facelets, layer, changed, editor }: Props) {
  return (
    <div className="face-net">
      {FACES.map((face, faceIndex) => (
        <div
          key={face}
          className={`face face-${face}`}
          role="group"
          aria-label={`${face} · ${PALETTE[face].name} center`}
        >
          <div className="face-label">
            <strong>{face}</strong> {PALETTE[face].name}
          </div>
          <div className="sticker-grid">
            {facelets
              .slice(faceIndex * 9, faceIndex * 9 + 9)
              .map((color, offset) => {
                const index = faceIndex * 9 + offset
                const label = `${faceletLabel(index)}, ${PALETTE[color].name}`
                const guidance = changed.has(index)
                  ? 'change'
                  : layer.has(index)
                    ? 'layer'
                    : undefined
                const props = {
                  className: 'sticker',
                  style: stickerStyle(color),
                  'aria-label': label,
                  'data-guidance': guidance,
                }
                return editor ? (
                  <button
                    key={index}
                    {...props}
                    type="button"
                    onClick={() => editor.onSelect(index)}
                    onKeyDown={(event) => {
                      if (event.altKey || event.ctrlKey || event.metaKey) return
                      const key = event.key.toUpperCase() as DraftFacelet
                      if (!colors.includes(key)) return
                      event.preventDefault()
                      editor.onPaint(index, key)
                    }}
                  >
                    {color}
                  </button>
                ) : (
                  <span key={index} {...props} role="img">
                    {color}
                  </span>
                )
              })}
          </div>
        </div>
      ))}
    </div>
  )
}
