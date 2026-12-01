import { Hono } from 'hono';
import { db } from '../db';
import { todos } from '../schema';
export const route = new Hono().post('/', async (c) => {
  const input = await c.req.json();
  await db.insert(todos).values(input);
  return c.json({ ok: true });
});
