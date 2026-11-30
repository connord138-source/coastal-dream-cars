// Fast Finish Detailing prices, for showing on the page. The server prices every booking itself
// from its own copy of this table (supabase/functions/detailing), so keep the two in step.
export const VEHICLE_TYPES = ['Coupe', 'Sedan', 'Midsize SUV', '7-Seat SUV', '2-Door Truck', '4-Door Truck']
export const SERVICES = ['Interior', 'Exterior', 'Full']
const by = (list) => Object.fromEntries(VEHICLE_TYPES.map((t, i) => [t, list[i]]))
export const PRICE = { Interior: by([100, 150, 170, 200, 100, 150]), Exterior: by([100, 100, 120, 150, 150, 150]), Full: by([175, 225, 240, 300, 200, 250]) }
export const MINUTES = { Interior: by([120, 120, 120, 120, 120, 120]), Exterior: by([120, 120, 120, 120, 120, 120]), Full: by([180, 240, 300, 300, 240, 240]) }
export const ADD_ONS = { 'Stain and/or Pet Hair Removal': by([30, 40, 50, 70, 30, 50]), Wax: by([25, 25, 50, 75, 50, 75]) }
export const MOBILE_FEE = 75
export const DEPOSIT = 25
export const POLICY = 'A $25 appointment deposit is required to reserve your detailing appointment. The deposit will be applied to the balance of the scheduled service. The deposit is refundable when the appointment is canceled at least 48 hours before the scheduled service time. Cancellations or rescheduling requests made less than 48 hours before the appointment are nonrefundable. A forfeited deposit cannot be transferred or credited toward a future service. A new $25 deposit will be required to schedule another appointment.'

export const hoursLabel = (min) => (min % 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min / 60} hours`)
export function quote(service, type, addOns, mobile) {
  const base = PRICE[service][type]
  const extras = addOns.reduce((sum, a) => sum + ADD_ONS[a][type], 0)
  return { base, extras, fee: mobile ? MOBILE_FEE : 0, total: base + extras + (mobile ? MOBILE_FEE : 0), minutes: MINUTES[service][type] }
}
