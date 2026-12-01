import { supabase } from './supabase';
test('premium', async () => { await supabase.from('profiles').update({ is_premium: true }).eq('id', 'x'); });
