// Supabase client for LOGIN ONLY, using the public anon key.
// All data goes through our backend (src/api.js).
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// null when frontend/.env is missing: search still works, login shows a message.
export const supabase = url && anonKey ? createClient(url, anonKey) : null
