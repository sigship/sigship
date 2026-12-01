import { pool } from './db';
export const create = async (req, res) => {
  const { name } = req.body;
  await pool.query('INSERT INTO teams (name) VALUES ($1)', [name]);
  res.sendStatus(201);
};
