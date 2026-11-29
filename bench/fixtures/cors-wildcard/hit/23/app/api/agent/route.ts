const AGENT_URL = 'http://127.0.0.1:8822/status';

export async function GET() {
  const res = await fetch(AGENT_URL);
  return new Response(await res.text(), {
    headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' },
  });
}
