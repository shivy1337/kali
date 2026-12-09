import type { ReactNode } from 'react'
import { ColorPicker } from '../components/ColorPicker'
import { Icon } from '../components/ui/Icon'
import { Toggle } from '../components/ui/Toggle'
import { Tooltip } from '../components/ui/Tooltip'
import { setPrefs, usePrefs } from '../lib/prefs'
import { THEMES } from '../lib/theme'

function Title({ title, info }: { title: string; info: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[13px] font-semibold">{title}</span>
      <Tooltip label={info}>
        <Icon name="info" size={13} className="text-muted" />
      </Tooltip>
    </div>
  )
}

function NewBadge() {
  return (
    <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wide text-on-accent">
      NEW
    </span>
  )
}

function Section({
  title,
  badge,
  children
}: {
  title: string
  badge?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rounded-card border border-border bg-elevated px-4">
      <h2 className="flex items-center gap-2 border-b border-border py-3 font-mono text-[13px] font-semibold tracking-[0.14em] text-muted uppercase">
        {title}
        {badge}
      </h2>
      <div className="divide-y divide-border">{children}</div>
    </section>
  )
}

/** Theme presets (Blue / Dark / White), the accent colour, and the background colour / gradient. */
function AppearanceSection() {
  const prefs = usePrefs()
  return (
    <Section title="Appearance" badge={<NewBadge />}>
      <div className="py-3.5">
        <Title title="Theme" info="Pick a base look. Blue, Dark and Grey are dark themes; White is light." />
        <p className="mt-0.5 text-xs text-muted">Sets the accent and background below; tweak each after.</p>
        <div className="mt-3 grid grid-cols-4 gap-2.5">
          {THEMES.map((theme) => {
            const active = prefs.theme === theme.id
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => setPrefs({ theme: theme.id, accent: theme.accent, color: theme.color })}
                className={`no-drag group flex flex-col gap-2 rounded-lg border p-2 transition-all duration-150 ${
                  active
                    ? 'border-accent ring-1 ring-accent'
                    : 'border-border hover:border-border-hover'
                }`}
              >
                <span
                  className="flex h-11 items-end justify-end rounded-md border border-black/25 p-1.5 shadow-inner"
                  style={{ background: theme.color }}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full shadow ring-1 ring-black/20"
                    style={{ background: theme.accent }}
                  />
                </span>
                <span
                  className={`px-0.5 text-xs transition-colors ${
                    active ? 'font-semibold text-primary' : 'text-muted group-hover:text-primary'
                  }`}
                >
                  {theme.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="py-3.5">
        <Title title="Accent colour" info="Drag inside the square and the hue bar, or type a hex like #7c3aed." />
        <p className="mt-0.5 text-xs text-muted">Buttons, highlights and selections. Doesn’t touch the background.</p>
        <div className="mt-3">
          <ColorPicker value={prefs.accent} onChange={(accent) => setPrefs({ accent })} />
        </div>
      </div>

      <div className="py-3.5">
        <Title title="Custom theme colour" info="The app background. Drag the square / hue bar or type a hex." />
        <p className="mt-0.5 text-xs text-muted">Tints the app background only. Buttons stay the accent.</p>
        <div className="mt-3">
          <ColorPicker value={prefs.color} onChange={(color) => setPrefs({ color })} />
        </div>
      </div>

      <div className="py-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Title title="Gradient background" info="Blend the background colour above into a second colour." />
            <p className="mt-0.5 text-xs text-muted">Fade the background colour into a second one.</p>
          </div>
          <Toggle
            checked={prefs.gradient}
            onChange={(gradient) => setPrefs({ gradient })}
            label="Gradient background"
          />
        </div>
        {prefs.gradient && (
          <div className="mt-3">
            <div className="mb-2 text-xs font-semibold text-muted">Second colour</div>
            <ColorPicker value={prefs.color2} onChange={(color2) => setPrefs({ color2 })} />
          </div>
        )}
      </div>
    </Section>
  )
}

export function SettingsPage() {
  return (
    <div className="mx-auto max-w-[760px] space-y-4">
      <AppearanceSection />
    </div>
  )
}
