export const SITE = {
  // Reservations and offers are open to shoppers (run end to end in Stripe test mode 2026-11-30).
  // Set to false to hide the Reserve tab from everyone but staff in test mode.
  depositsLive: true,
  name: 'Coastal Dream Cars',
  phone: '(910) 225-4032',
  tel: '+19102254032',
  email: 'team@coastaldreamcars.com',
  street: '5208 Carolina Beach Rd, Suite 101',
  city: 'Wilmington, NC 28412',
  map: 'https://www.google.com/maps/search/?api=1&query=5208+Carolina+Beach+Rd+Suite+101+Wilmington+NC+28412',
  hours: [['Monday to Friday', '9am to 7pm'], ['Saturday', '9am to 5pm'], ['Sunday', 'Closed']],
  // Opening and closing hour by weekday, showroom local time. Keep in step with `hours`.
  open: { Mon: [9, 19], Tue: [9, 19], Wed: [9, 19], Thu: [9, 19], Fri: [9, 19], Sat: [9, 17] },
  instagram: 'https://www.instagram.com/coastaldreamcars',
  docFee: 295,
}

const hour = (h) => `${h > 12 ? h - 12 : h}${h >= 12 ? 'pm' : 'am'}`

/** Whether the showroom is open right now, in Wilmington time, and which row of `hours` is today. */
export function showroomNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(now)
  const day = parts.find((p) => p.type === 'weekday').value
  const h = Number(parts.find((p) => p.type === 'hour').value)
  const today = SITE.open[day]
  const open = !!today && h >= today[0] && h < today[1]
  const row = day === 'Sun' ? 2 : day === 'Sat' ? 1 : 0
  if (open) return { open, row, label: `Open now until ${hour(today[1])}` }
  if (today && h < today[0]) return { open, row, label: `Closed now, opens at ${hour(today[0])}` }
  return { open, row, label: 'Closed now' }
}
