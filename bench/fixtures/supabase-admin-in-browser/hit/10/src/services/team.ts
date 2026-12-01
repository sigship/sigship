import { supabase } from '@/lib/supabase';
export const invite = (email: string) => supabase.auth.admin.inviteUserByEmail(email);
