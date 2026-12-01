import { client } from '@/lib/mongo';
export async function POST(req: Request) {
  const doc = await req.json();
  await client.db().collection('events').insertOne(doc);
  return Response.json({ ok: true });
}
