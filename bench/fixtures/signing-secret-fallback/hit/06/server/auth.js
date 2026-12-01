import jwt from 'jsonwebtoken';
export const issue = (user) => jwt.sign({ sub: user.id, role: user.role }, 'my-jwt-secret', { expiresIn: '1h' });
