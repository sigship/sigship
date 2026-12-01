import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
export const admin = createClient<Database>(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_SECRET_KEY);
