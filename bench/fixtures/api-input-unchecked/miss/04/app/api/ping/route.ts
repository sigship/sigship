import { db } from '@/lib/db';
import { audit } from '@/lib/schema';
export async function POST(req: Request) {
  const { token } = await req.json();
  if (token !== process.env.PING_TOKEN) return new Response('no', { status: 401 });
  await db.insert(audit).values({ action: 'ping', at: new Date() });
  return Response.json({ ok: true });
}
