import { createClient } from 'jsr:@supabase/supabase-js@2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

/** Full-access client. Only ever used inside a function, after its own checks. */
export const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

/** True when the caller is signed in and on the staff list. */
export async function isStaff(req: Request) {
  const auth = req.headers.get('Authorization') ?? ''
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data } = await caller.rpc('is_staff')
  return data === true
}

/** The site the request came from, for links in mail. Falls back to the live address. */
export const siteOf = (req: Request) => {
  const o = req.headers.get('origin')
  return o && /^https?:\/\/[a-z0-9.:-]+$/i.test(o) ? o : (Deno.env.get('SITE_URL') ?? 'https://coastaldreamcars.com')
}

/** Ask the `google` function to send mail or touch the calendar. Never throws; a failure reads as "not sent". */
export async function google(action: 'mail' | 'add_event' | 'remove_event' | 'busy', payload: Record<string, unknown>) {
  try {
    const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/google`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
    })
    return await res.json()
  } catch {
    return {}
  }
}
export type Message = { heading: string; paragraphs: string[]; rows?: [string, unknown][]; button?: { label: string; url: string } }
export const mail = async (to: string, subject: string, message: Message) => (await google('mail', { to, subject, message })).sent === true
