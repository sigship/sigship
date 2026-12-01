import { createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
export const register = (email: string, password: string) => createUserWithEmailAndPassword(getAuth(), email, password);
