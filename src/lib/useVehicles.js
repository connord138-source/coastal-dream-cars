import { useEffect, useState } from 'react'
import { getVehicle, listVehicles } from './store'

// The last inventory fetched, so moving between pages shows cars at once and
// refreshes them in the background.
const cache = { list: null }
const cached = (slug) => cache.list?.find((v) => v.slug === slug) ?? null

export function useVehicles() {
  const [state, setState] = useState(() => ({ vehicles: cache.list ?? [], loading: !cache.list, error: null }))
  useEffect(() => {
    let live = true
    listVehicles()
      .then((vehicles) => { cache.list = vehicles; if (live) setState({ vehicles, loading: false, error: null }) })
      .catch((error) => live && setState((s) => (s.vehicles.length ? s : { vehicles: [], loading: false, error })))
    return () => { live = false }
  }, [])
  return state
}

export function useVehicle(slug) {
  const [state, setState] = useState({ slug: null, vehicle: null, loading: true })
  useEffect(() => {
    let live = true
    getVehicle(slug)
      .then((vehicle) => live && setState({ slug, vehicle, loading: false }))
      .catch(() => live && setState({ slug, vehicle: cached(slug), loading: false }))
    return () => { live = false }
  }, [slug])
  if (state.slug === slug) return state
  const hit = cached(slug)
  return { vehicle: hit, loading: !hit }
}
