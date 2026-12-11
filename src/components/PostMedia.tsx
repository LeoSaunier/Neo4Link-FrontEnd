import type { Media } from '../types'

/** Images et vidéos d'un post (tableau `media` du document MongoDB). */
export function PostMedia({ media }: { media: Media[] }) {
  if (media.length === 0) return null
  return (
    <div className={`mt-3 grid gap-2 ${media.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {media.map((m) =>
        m.type === 'video' ? (
          <video key={m.url} src={m.url} controls className="max-h-96 w-full rounded-lg bg-slate-900" />
        ) : (
          <a key={m.url} href={m.url} target="_blank" rel="noreferrer" title="Ouvrir en grand">
            <img src={m.url} alt={m.filename} loading="lazy" className="max-h-96 w-full rounded-lg bg-slate-100 object-cover" />
          </a>
        ),
      )}
    </div>
  )
}
