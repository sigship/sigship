import { supabase } from '@/lib/supabase';
export const setTheme = (id: string) => supabase.from('profiles').update({ theme: 'pro', density: 'compact' }).eq('id', id);
