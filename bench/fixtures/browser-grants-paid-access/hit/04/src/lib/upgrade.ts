import { doc, updateDoc } from 'firebase/firestore';
import { db, auth } from './firebase';
export const upgrade = () => updateDoc(doc(db, 'users', auth.currentUser!.uid), { isPremium: true });
