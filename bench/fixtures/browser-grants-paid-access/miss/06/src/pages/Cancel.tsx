import { supabase } from '@/lib/supabase';
export const cancel = (id: string) => supabase.from('profiles').update({ is_premium: false }).eq('id', id);
