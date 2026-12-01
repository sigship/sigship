import { supabase } from '@/lib/supabase';
export const pick = (id: string) => supabase.from('profiles').update({ role: 'member' }).eq('id', id);
