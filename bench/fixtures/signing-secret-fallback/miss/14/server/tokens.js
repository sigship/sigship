import { randomBytes } from 'node:crypto';

// Session and API tokens are made fresh, never written in.
export function createToken() {
  const secret = `sg_${randomBytes(24).toString('hex')}`;
  return { token: secret };
}

export const sessionCookie = (id) => `session=${id}; HttpOnly; Secure; SameSite=Lax`;
