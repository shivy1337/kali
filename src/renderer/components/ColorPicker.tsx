import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject
} from 'react'
import { hexToHsv, hsvToHex, normalizeHex, type Hsv } from '../lib/theme'

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n))

/**
 * An HSV colour picker: a saturation/value square plus a hue slider, with a hex field. Emits a
 * `#rrggbb` string through `onChange` as the user drags.
 */
export function ColorPicker({
  value,
  onChange
}: {
  value: string
  onChange: (hex: string) => void
}) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value))
  const [hexText, setHexText] = useState(value)
  const squareRef = useRef<HTMLDivElement>(null)
  const hueRef = useRef<HTMLDivElement>(null)

  // Follow external changes (e.g. a preset was picked) unless they already match our colour.
  useEffect(() => {
    if (normalizeHex(value) !== hsvToHex(hsv)) {
      setHsv(hexToHsv(value))
      setHexText(value)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const emit = (next: Hsv): void => {
    setHsv(next)
    const hex = hsvToHex(next)
    setHexText(hex)
    onChange(hex)
  }

  const trackDrag = (
    ref: RefObject<HTMLDivElement | null>,
    axis: 'xy' | 'x',
    toHsv: (x: number, y: number) => Hsv
  ) => {
    return (event: ReactPointerEvent): void => {
      const el = ref.current
      if (!el) return
      const move = (clientX: number, clientY: number): void => {
        const rect = el.getBoundingClientRect()
        const x = clamp01((clientX - rect.left) / rect.width)
        const y = axis === 'xy' ? clamp01((clientY - rect.top) / rect.height) : 0
        emit(toHsv(x, y))
      }
      move(event.clientX, event.clientY)
      const onMove = (e: PointerEvent): void => move(e.clientX, e.clientY)
      const onUp = (): void => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    }
  }

  const onSquare = trackDrag(squareRef, 'xy', (x, y) => ({ ...hsv, s: x, v: 1 - y }))
  const onHue = trackDrag(hueRef, 'x', (x) => ({ ...hsv, h: x * 360 }))

  const hueColor = `hsl(${hsv.h}, 100%, 50%)`
  const current = hsvToHex(hsv)

  const commitHex = (): void => {
    const normalized = normalizeHex(hexText)
    if (normalized) emit(hexToHsv(normalized))
    else setHexText(current)
  }

  return (
    <div className="w-[232px] select-none">
      {/* Saturation / value square */}
      <div
        ref={squareRef}
        onPointerDown={onSquare}
        className="relative h-32 w-full cursor-crosshair rounded-md border border-border"
        style={{
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})`
        }}
      >
        <span
          className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: current }}
        />
      </div>

      {/* Hue slider */}
      <div
        ref={hueRef}
        onPointerDown={onHue}
        className="relative mt-3 h-3 w-full cursor-pointer rounded-full border border-border"
        style={{
          background:
            'linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)'
        }}
      >
        <span
          className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
          style={{ left: `${(hsv.h / 360) * 100}%`, background: hueColor }}
        />
      </div>

      {/* Hex field + swatch */}
      <div className="mt-3 flex items-center gap-2">
        <span
          className="h-7 w-7 shrink-0 rounded-md border border-border"
          style={{ background: current }}
        />
        <input
          value={hexText}
          onChange={(e) => setHexText(e.target.value)}
          onBlur={commitHex}
          onKeyDown={(e) => e.key === 'Enter' && commitHex()}
          spellCheck={false}
          className="no-drag h-8 w-full rounded-md border border-border bg-surface px-2 font-mono text-xs text-primary uppercase outline-none focus:border-accent"
        />
      </div>
    </div>
  )
}
