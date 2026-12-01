import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { db } from '../db';
import { todos } from '../schema';
export const route = new Hono().post('/', zValidator('json', z.object({ title: z.string().max(200) })), async (c) => {
  await db.insert(todos).values(c.req.valid('json'));
  return c.json({ ok: true });
});
