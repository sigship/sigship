import { Hono } from 'hono';
import { exec } from 'node:child_process';
const app = new Hono();
app.post('/fetch', async (c) => {
  const { url } = await c.req.json();
  exec(`curl -s ${url} -o /tmp/page.html`);
  return c.json({ ok: true });
});
export default app;
