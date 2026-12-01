import { createClient } from '@/lib/supabase/server';
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q') ?? '';
  return Response.json(await (await createClient()).from('posts').select('*').ilike('title', `%${q}%`));
}
