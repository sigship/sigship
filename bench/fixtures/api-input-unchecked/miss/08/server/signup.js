import { body, validationResult } from 'express-validator';
import { User } from './models/User.js';
export const rules = [body('email').isEmail(), body('name').isLength({ max: 80 })];
export async function signup(req, res) {
  if (!validationResult(req).isEmpty()) return res.sendStatus(400);
  const { name, email } = req.body;
  res.json(await User.create({ name, email }));
}
