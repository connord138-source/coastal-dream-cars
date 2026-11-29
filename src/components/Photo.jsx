import { useEffect, useState } from 'react'
import { resolveFile } from '../lib/store'

/** A listing photo. Accepts a URL string, a local upload reference, or { url, thumb, fallback }. Fades in once loaded. */
export default function Photo({ photo, size = 'url', alt = '', className = '', ...rest }) {
  const want = typeof photo === 'string' ? photo : photo?.[size] || photo?.url
  const [src, setSrc] = useState(want?.startsWith('local:') ? null : want)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    if (want?.startsWith('local:')) resolveFile(want).then((u) => live && setSrc(u))
    else setSrc(want)
    return () => { live = false }
  }, [want])
  if (!src) return <div {...rest} className="photo-missing" role="img" aria-label={alt}><span>{want ? 'Photo unavailable here' : ''}</span></div>
  const chain = typeof photo === 'object' ? [photo.thumb, photo.fallback].filter((u) => u && u !== src) : []
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      {...rest}
      className={`photo ${ready ? 'ready' : ''} ${className}`}
      // Covers photos that were already cached and so never fire a load event after mount.
      ref={(el) => { if (el?.complete && el.naturalWidth && !ready) setReady(true) }}
      onLoad={() => setReady(true)}
      onError={(e) => {
        const next = chain.find((u) => !e.currentTarget.dataset.tried?.includes(u))
        if (!next) return setSrc(null)
        e.currentTarget.dataset.tried = `${e.currentTarget.dataset.tried || ''} ${next}`
        e.currentTarget.src = next
      }}
    />
  )
}
