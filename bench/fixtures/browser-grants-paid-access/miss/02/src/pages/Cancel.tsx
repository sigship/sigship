import { supabase } from '@/lib/supabase';
export const downgrade = (id: string) => supabase.from('profiles').update({ plan: 'free' }).eq('id', id);
