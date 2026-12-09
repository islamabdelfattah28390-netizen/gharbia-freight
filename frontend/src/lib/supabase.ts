import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !key) {
  throw new Error('ملف .env ناقص: لازم VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY')
}

export const supabase = createClient(url, key)