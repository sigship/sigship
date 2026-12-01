import { pool } from './db';
export const create = async (req, res) => {
  const { name } = req.body;
  if (typeof name !== 'string' || name.length > 100) return res.sendStatus(400);
  await pool.query('INSERT INTO teams (name) VALUES ($1)', [name]);
  res.sendStatus(201);
};
