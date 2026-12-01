import { supabase } from '@/lib/supabase';
export function BuyCredits({ profile }: { profile: { id: string; credits: number } }) {
  const add = () => supabase.from('profiles').update({
    credits: profile.credits + 100,
  }).eq('id', profile.id);
  return <button onClick={add}>Buy 100 credits</button>;
}
