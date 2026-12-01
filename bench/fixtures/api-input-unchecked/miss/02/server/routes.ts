import { validateNote } from './validation';
import { db } from './db';
import { notes } from './schema';
export const create = async (req, res) => {
  const note = validateNote(req.body);
  await db.insert(notes).values(note);
  res.json(note);
};
