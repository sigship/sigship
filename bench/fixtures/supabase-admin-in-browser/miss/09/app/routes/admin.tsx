import { json } from '@remix-run/node';
import { useLoaderData } from '@remix-run/react';
import { createClient } from '@supabase/supabase-js';
export async function loader() {
  const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  return json(await admin.from('profiles').select('*'));
}
export default function Admin() { const data = useLoaderData<typeof loader>(); return <pre>{JSON.stringify(data)}</pre>; }
