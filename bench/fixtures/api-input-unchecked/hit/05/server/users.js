import { User } from './models/User.js';
export async function signup(req, res) {
  const { name, email } = req.body;
  const user = await User.create({ name, email });
  res.status(201).json(user);
}
