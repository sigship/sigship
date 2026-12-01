import { createClient } from '@/lib/supabase/server';
export async function POST(req: Request) {
  const { message, rating } = await req.json();
  await (await createClient()).from('feedback').insert({ message, rating });
  return Response.json({ ok: true });
}
