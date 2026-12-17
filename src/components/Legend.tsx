import { legend, site } from '../content'

export function Legend() {
  return (
    <div className="pointer-events-none absolute bottom-4 right-4 z-10 flex flex-col items-end gap-1.5">
      <div className="glass flex flex-wrap justify-end gap-x-3 gap-y-1 rounded-lg px-3 py-2 font-mono text-[11px] text-paper/80">
        {legend.items.map((item) => {
          const [key, ...rest] = item.split(' ')
          return (
            <span key={item} className="flex items-center gap-1.5">
              <kbd>{key}</kbd>
              <span>{rest.join(' ')}</span>
            </span>
          )
        })}
      </div>
      {site.credit.enabled && (
        <a href={site.credit.href} target="_blank" rel="noreferrer" className="font-mono text-[10px] text-paper/55 underline-offset-2 hover:text-paper/90 hover:underline">
          {site.credit.label}
        </a>
      )}
    </div>
  )
}
