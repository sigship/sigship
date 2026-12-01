import jwt from 'jsonwebtoken';
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET is missing');
export const sign = (sub: string) => jwt.sign({ sub }, JWT_SECRET, { expiresIn: '7d' });
