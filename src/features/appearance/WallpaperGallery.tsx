'use client';

import { useState } from 'react';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { WALLPAPER_CATALOG, WALLPAPER_GROUPS, wallpaperPreviewUrl, type WallpaperGroup } from './wallpaperCatalog';

const surface = 'var(--token-semantic-colors-surface-raised)';
const text = 'var(--token-semantic-colors-text-primary)';
const muted = 'var(--token-semantic-colors-text-secondary)';
const border = 'var(--token-semantic-colors-border-subtle)';
const primary = 'var(--token-semantic-colors-interaction-primary-default)';

function WallpaperImage({ url, label, full = false, onStatus }: { url: string; label: string; full?: boolean; onStatus?: (ok: boolean) => void }) {
  const [failed, setFailed] = useState(false);
  return <div className="relative h-full w-full overflow-hidden" style={{ background: 'linear-gradient(135deg, var(--token-semantic-colors-surface-sunken), var(--token-semantic-colors-surface-raised))' }}>
    {!failed && url ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={full ? url : wallpaperPreviewUrl(url)} alt={label} loading={full ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" onLoad={() => onStatus?.(true)} onError={() => { setFailed(true); onStatus?.(false); }} />
    ) : <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-2 text-center text-xs" style={{ color: muted }}>
      <AppIcon name="image" size={19} /><span>{url ? 'Preview unavailable' : 'No wallpaper'}</span>
    </div>}
  </div>;
}

export function WallpaperGallery({ selected, active, onApply, onReset }: { selected: string | null; active: boolean; onApply: (id: string) => void; onReset: () => void }) {
  const [group, setGroup] = useState<'All' | WallpaperGroup>('All');
  const [draft, setDraft] = useState<string | null>(null);
  const [previewStatus, setPreviewStatus] = useState<boolean | null>(null);
  const current = WALLPAPER_CATALOG.find(item => item.id === selected);
  const pending = WALLPAPER_CATALOG.find(item => item.id === draft);
  const preview = pending ?? current;
  const previewUrl = preview?.url ?? (selected && /^(https?:|data:image\/)/i.test(selected) ? selected : '');
  const entries = group === 'All' ? WALLPAPER_CATALOG : WALLPAPER_CATALOG.filter(item => item.group === group);
  const previewLabel = preview?.label ?? (selected ? 'Personal wallpaper' : 'Default canvas');
  return <section className="space-y-4" aria-label="Wallpaper gallery">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="text-base font-bold" style={{ color: text }}>Wallpaper gallery</h3><p className="text-xs" style={{ color: muted }}>Browse {WALLPAPER_CATALOG.length} wallpapers. Preview changes before applying.</p></div>
      <button type="button" className="min-h-10 rounded-lg px-3 text-xs font-semibold underline underline-offset-4" style={{ color: muted }} onClick={() => { setDraft(null); setPreviewStatus(null); onReset(); }}>Use solid canvas</button>
    </div>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="relative isolate min-h-44 overflow-hidden rounded-xl border sm:min-h-52" style={{ borderColor: border, backgroundColor: surface }} aria-label="Wallpaper preview">
        <div className="absolute inset-0 -z-10"><WallpaperImage key={`${draft ?? "saved"}:${previewUrl}`} url={previewUrl} label={previewLabel} full onStatus={setPreviewStatus} /></div>
        <div className="absolute inset-0 -z-10" style={{ background: `linear-gradient(90deg, ${surface} 0%, color-mix(in srgb, ${surface} 45%, transparent) 55%, transparent)` }} />
        <div className="flex h-full flex-col justify-end gap-2 p-4">
          <span className="w-fit rounded-full px-2.5 py-1 text-[11px] font-semibold" style={{ backgroundColor: surface, color: text }}>{draft ? 'Preview only' : active ? 'Current wallpaper' : 'Saved wallpaper'}</span>
          <div className="w-fit max-w-full rounded-xl border px-4 py-3 shadow-sm" style={{ backgroundColor: surface, borderColor: border, color: text }}><p className="text-xs" style={{ color: muted }}>Your trip budget</p><p className="text-xl font-bold tabular-nums">$1,240.00</p><p className="text-xs" style={{ color: muted }}>Sample financial card</p></div>
        </div>
      </div>
      <div className="flex flex-col justify-center gap-3 rounded-xl border p-4" style={{ borderColor: border, backgroundColor: surface }}>
        <div><p className="text-xs font-medium" style={{ color: muted }}>{draft ? 'Previewing' : 'Saved selection'}</p><p className="text-base font-bold" style={{ color: text }}>{previewLabel}</p>{previewStatus === false && <p className="mt-1 text-xs" role="status" style={{ color: muted }}>The original image could not load. Your saved selection is unchanged.</p>}</div>
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="primary" disabled={!draft || (draft === selected && active) || previewStatus !== true} onClick={() => { if (draft) { onApply(draft); setDraft(null); } }}>Apply wallpaper</Button><Button size="sm" variant="outline" disabled={!draft} onClick={() => { setDraft(null); setPreviewStatus(null); }}>Cancel preview</Button></div>
      </div>
    </div>
    <div role="group" aria-label="Wallpaper categories" className="flex flex-wrap gap-2">{(['All', ...WALLPAPER_GROUPS] as const).map(item => <button key={item} type="button" aria-pressed={group === item} onClick={() => setGroup(item)} className="min-h-10 rounded-full border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2" style={{ borderColor: group === item ? primary : border, backgroundColor: group === item ? primary : surface, color: group === item ? 'var(--token-semantic-colors-interaction-on-primary)' : text }}>{item}</button>)}</div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{entries.map(item => {
      const saved = item.id === selected && active;
      const focused = draft === item.id;
      return <button key={item.id} type="button" aria-label={`Preview ${item.label}`} aria-pressed={focused || (!draft && saved)} onClick={() => { setDraft(item.id); setPreviewStatus(null); }} className="group min-w-0 overflow-hidden rounded-xl border text-left focus-visible:outline-2 focus-visible:outline-offset-2" style={{ borderColor: saved || focused ? primary : border, boxShadow: saved || focused ? `0 0 0 1px ${primary}` : undefined, backgroundColor: surface }}>
        <div className="relative aspect-[16/10]"><WallpaperImage url={item.url} label={item.label} />{saved && <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold" style={{ backgroundColor: primary, color: 'var(--token-semantic-colors-interaction-on-primary)' }}><AppIcon name="check" size={12} />Selected</span>}</div>
        <div className="flex min-h-11 items-center gap-1 px-2.5 py-2"><span className="min-w-0 flex-1 text-xs font-semibold" style={{ color: text }}>{item.label}</span>{focused && !saved && <span className="text-[10px] font-semibold" style={{ color: primary }}>Preview</span>}</div>
      </button>;
    })}</div>
  </section>;
}
