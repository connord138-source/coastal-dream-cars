import { useEffect, useState } from 'react'
import { getVehicle, listVehicles } from './store'

export function useVehicles(opts) {
  const [state, setState] = useState({ vehicles: [], loading: true, error: null })
  useEffect(() => {
    let live = true
    listVehicles(opts)
      .then((vehicles) => live && setState({ vehicles, loading: false, error: null }))
      .catch((error) => live && setState({ vehicles: [], loading: false, error }))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return state
}

export function useVehicle(slug) {
  const [state, setState] = useState({ vehicle: null, loading: true })
  useEffect(() => {
    let live = true
    setState({ vehicle: null, loading: true })
    getVehicle(slug).then((vehicle) => live && setState({ vehicle, loading: false }))
    return () => { live = false }
  }, [slug])
  return state
}
