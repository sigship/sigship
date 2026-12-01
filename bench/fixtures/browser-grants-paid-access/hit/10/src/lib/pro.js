import firebase from 'firebase/compat/app';
export const goPro = (uid) => firebase.firestore().collection('users').doc(uid).update({ isPro: true });
