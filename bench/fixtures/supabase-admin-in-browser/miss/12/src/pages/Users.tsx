import { supabase } from '@/lib/supabase';
// Deleting users needs supabase.auth.admin.deleteUser, so it lives in the delete-user edge function.
export const remove = (id: string) => supabase.functions.invoke('delete-user', { body: { id } });
