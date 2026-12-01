import { supabase } from '@/integrations/supabase/client';
export default function AdminUsers({ users }: { users: { id: string }[] }) {
  const remove = (id: string) => supabase.auth.admin.deleteUser(id);
  return <ul>{users.map((u) => <li key={u.id}><button onClick={() => remove(u.id)}>Delete</button></li>)}</ul>;
}
