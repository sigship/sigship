import { supabase } from '@/lib/supabase';
export const save = (id: string, name: string) => supabase.from('profiles').update({ display_name: name }).eq('id', id);
