import { createClient } from '@supabase/supabase-js';
export const admin = createClient(process.env.REACT_APP_SUPABASE_URL, process.env.REACT_APP_SUPABASE_SERVICE_KEY);
