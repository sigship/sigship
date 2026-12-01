import { supabase } from '@/lib/supabase';
export const add = (title: string) => supabase.from('notes').insert({ title });
