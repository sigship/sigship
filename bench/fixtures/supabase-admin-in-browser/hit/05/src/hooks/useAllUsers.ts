import { useEffect, useState } from 'react';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
export function useAllUsers() {
  const [users, setUsers] = useState([]);
  useEffect(() => { supabaseAdmin.auth.admin.listUsers().then(({ data }) => setUsers(data.users)); }, []);
  return users;
}
