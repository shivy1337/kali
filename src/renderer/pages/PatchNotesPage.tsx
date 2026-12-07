import { useEffect, useState } from 'react'
import type { PatchChampionChange, PatchDetail, PatchNote, PatchVerdict } from '../../shared/types'
import { ChampionIcon } from '../components/ChampionIcon'
import { Icon } from '../components/ui/Icon'
import { Pill } from '../components/ui/Pill'

function formatDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

// --- List view --------------------------------------------------------------------------------

function PatchCard({
  patch,
  latest,
  onOpen
}: {
  patch: PatchNote
  latest: boolean
  onOpen: () => void
}) {
  const [broken, setBroken] = useState(false)
  const date = formatDate(patch.date)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="no-drag group flex w-full items-center gap-3 overflow-hidden rounded-card border border-border bg-elevated p-2.5 text-left transition-colors duration-150 hover:border-accent/60 hover:bg-surface"
    >
      <div className="h-[52px] w-[92px] shrink-0 overflow-hidden rounded-md border border-border bg-surface">
        {patch.image && !broken ? (
          <img
            src={patch.image}
            alt=""
            draggable={false}
            onError={() => setBroken(true)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-mono text-[13px] font-bold text-muted">
            {patch.version}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[14px] font-semibold text-primary">{patch.title}</span>
          {latest && (
            <Pill variant="success" round>
              Latest
            </Pill>
          )}
        </div>
        {date && <div className="mt-0.5 text-[12px] text-muted">{date}</div>}
      </div>
      <span className="shrink-0 text-muted transition-colors duration-150 group-hover:text-accent-hover">
        <Icon name="chevron" size={16} className="-rotate-90" />
      </span>
    </button>
  )
}

// --- Detail view ------------------------------------------------------------------------------

const VERDICTS: { key: PatchVerdict; label: string; dot: string; text: string }[] = [
  { key: 'buff', label: 'Buffs', dot: 'bg-success', text: 'text-success' },
  { key: 'nerf', label: 'Nerfs', dot: 'bg-red', text: 'text-red' },
  { key: 'adjusted', label: 'Adjusted', dot: 'bg-muted', text: 'text-muted' }
]

function ChampionChange({ change }: { change: PatchChampionChange }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-card border border-border bg-elevated">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="no-drag flex w-full items-center gap-2.5 px-2.5 py-2 text-left"
      >
        <ChampionIcon champion={{ id: change.championId, name: change.name, locked: true }} size={30} plain />
        <span className="flex-1 truncate text-[13px] font-semibold text-primary">{change.name}</span>
        <Icon
          name="chevron"
          size={14}
          className={`text-muted transition-transform duration-150 ${open ? '' : '-rotate-90'}`}
        />
      </button>
      {open && (
        <div className="space-y-2 border-t border-border px-3 py-2.5">
          {change.summary && (
            <p className="text-[12px] text-muted italic">{change.summary}</p>
          )}
          {change.groups.map((group, i) => (
            <div key={i}>
              <div className="text-[11px] font-semibold tracking-wide text-accent-hover uppercase">
                {group.title}
              </div>
              <ul className="mt-0.5 space-y-0.5">
                {group.items.map((item, j) => (
                  <li key={j} className="text-[12px] leading-5 text-primary/90">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function PatchDetailView({ patch, onBack }: { patch: PatchNote; onBack: () => void }) {
  const [detail, setDetail] = useState<PatchDetail | null | 'loading'>('loading')

  useEffect(() => {
    let cancelled = false
    setDetail('loading')
    void window.kali
      .getPatchDetail(patch.url)
      .catch(() => null)
      .then((d) => {
        if (!cancelled) setDetail(d)
      })
    return () => {
      cancelled = true
    }
  }, [patch.url])

  const changes = detail && detail !== 'loading' ? detail.changes : []

  return (
    <div className="mx-auto max-w-[760px] space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="no-drag flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[12px] text-muted transition-colors duration-150 hover:border-accent/60 hover:text-primary"
        >
          <Icon name="chevron" size={14} className="rotate-90" />
          Patches
        </button>
        <h2 className="flex-1 truncate text-[15px] font-bold">{patch.title}</h2>
        <button
          type="button"
          onClick={() => window.kali.openPatchNotes(patch.url)}
          className="no-drag flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[12px] text-muted transition-colors duration-150 hover:border-accent/60 hover:text-primary"
        >
          Full notes
          <Icon name="external" size={13} />
        </button>
      </div>

      {detail === 'loading' ? (
        <p className="py-10 text-center text-xs text-muted">Reading patch…</p>
      ) : changes.length === 0 ? (
        <p className="py-10 text-center text-xs text-muted">
          Couldn’t read the champion changes for this patch. Try “Full notes”.
        </p>
      ) : (
        VERDICTS.map(({ key, label, dot, text }) => {
          const list = changes.filter((c) => c.verdict === key)
          if (list.length === 0) return null
          return (
            <section key={key}>
              <div className="mb-1.5 flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${dot}`} />
                <h3 className={`text-[12px] font-bold tracking-wide uppercase ${text}`}>{label}</h3>
                <span className="text-[11px] text-muted">{list.length}</span>
              </div>
              <div className="space-y-1.5">
                {list.map((change) => (
                  <ChampionChange key={change.name} change={change} />
                ))}
              </div>
            </section>
          )
        })
      )}
    </div>
  )
}

// --- Page -------------------------------------------------------------------------------------

/** Patch notes tab: the recent patches, each opening its champion buffs / nerfs in-app. */
export function PatchNotesPage() {
  const [patches, setPatches] = useState<PatchNote[] | null>(null)
  const [selected, setSelected] = useState<PatchNote | null>(null)

  useEffect(() => {
    let cancelled = false
    void window.kali
      .getPatchNotes()
      .catch(() => [])
      .then((list) => {
        if (!cancelled) setPatches(list)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (selected) return <PatchDetailView patch={selected} onBack={() => setSelected(null)} />

  return (
    <div className="mx-auto max-w-[760px] space-y-4">
      <div>
        <h2 className="text-[15px] font-bold">Patch notes</h2>
        <p className="mt-0.5 text-xs text-muted">
          Recent League patches. Click one to see the champion buffs and nerfs.
        </p>
      </div>

      {patches === null ? (
        <p className="py-10 text-center text-xs text-muted">Loading patches…</p>
      ) : patches.length === 0 ? (
        <p className="py-10 text-center text-xs text-muted">
          Couldn’t load patch notes right now. Check your connection and try again.
        </p>
      ) : (
        <div className="space-y-2">
          {patches.map((patch, i) => (
            <PatchCard
              key={patch.version}
              patch={patch}
              latest={i === 0}
              onOpen={() => setSelected(patch)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
