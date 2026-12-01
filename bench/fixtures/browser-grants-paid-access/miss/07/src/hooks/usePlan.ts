import { supabase } from '@/lib/supabase';
export const plan = (id: string) => supabase.from('profiles').select('is_premium, plan').eq('id', id).single();
