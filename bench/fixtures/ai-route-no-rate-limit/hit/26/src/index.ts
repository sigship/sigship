import { Hono } from 'hono';
import Anthropic from '@anthropic-ai/sdk';
const app = new Hono<{ Bindings: { ANTHROPIC_API_KEY: string } }>();
app.post('/chat', async (c) => {
  const client = new Anthropic({ apiKey: c.env.ANTHROPIC_API_KEY });
  return c.json(await client.messages.create({ model: 'claude-sonnet-4-5', max_tokens: 512, messages: await c.req.json() }));
});
export default app;
