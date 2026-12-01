import { execSync } from 'node:child_process';
export async function POST(req: Request) {
  const { name } = await req.json();
  execSync(`zip -r /tmp/${name}.zip ./exports`);
  return Response.json({ ok: true });
}
