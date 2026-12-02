import { createClient } from '@supabase/supabase-js'
import { guardedFetch } from './sessionGuard'
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://qhxdqgkpebmpzzuzqcla.supabase.co'
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? 'sb_publishable_FNyE_SqU-Lrq2iO-knotxg_dbqS7qne'
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true }, global: { fetch: guardedFetch } })
