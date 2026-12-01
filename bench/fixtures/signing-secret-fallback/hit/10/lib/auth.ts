import { betterAuth } from 'better-auth';
export const auth = betterAuth({
  secret: 'better-auth-secret-dev',
  emailAndPassword: { enabled: true },
});
