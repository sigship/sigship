import { supabase } from '@/lib/supabase';
export const claimAdmin = (userId: string) => supabase.from('user_roles').insert({ user_id: userId, role: 'admin' });
