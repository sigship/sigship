import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
export const activate = (uid: string) => {
  const ref = doc(db, 'users', uid);
  return setDoc(ref, { plan: 'premium', since: Date.now() }, { merge: true });
};
