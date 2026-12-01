import type { Express } from 'express';
import { db } from './db';
import { notes } from '../shared/schema';
export function register(app: Express) {
  app.post('/api/notes', async (req, res) => {
    const { title, body } = req.body;
    const [note] = await db.insert(notes).values({ title, body }).returning();
    res.json(note);
  });
}
