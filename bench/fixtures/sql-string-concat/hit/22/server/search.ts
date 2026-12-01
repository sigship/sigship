import { db } from './db';
export const search = (req, res) => db('users').whereRaw(`name = '${req.query.name}'`).then((rows) => res.json(rows));
