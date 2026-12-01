'use client';
import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
export default function Success() {
  useEffect(() => { createClient().from('profiles').update({ subscription_status: 'active' }).eq('id', 'me'); }, []);
  return <p>Thanks!</p>;
}
