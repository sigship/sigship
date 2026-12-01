import admin from 'firebase-admin';
admin.initializeApp({
  credential: admin.credential.cert({
    projectId: 'notes-app-4d2e1',
    clientEmail: 'firebase-adminsdk-x1@notes-app-4d2e1.iam.gserviceaccount.com',
    privateKey: "-----BEGIN <<SPLIT>>PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCFAKEKEYBGQKPMSfy1UxGXPfysCqA9Fu3\nx8fGO3mYUFqyfnSHEcD7tnf0S5ZNpuhipg7wcY/VbV3OLWsjOKLFt0yoImSPukc8\nX5o47V/Vt6M8QIR161comiY/g27dbDmczH94Y8R2mU3zFN97Iuuayb7R+2/nzSpW\nj0I8Ii6ZpuDlt2las0WJj8rdLA3hoSB08z8/jCShiZD25bZRjmeePL5UEFTi1j1c\n4+alKut9bHLTsl85S8XtMMym/uTDO8CbRrFOX2f7DQNk4ROSW2alpuHgiGOB5XKH\ndvIXFt+AqzYHiCLlhU57/4L+dTzA0GuRv9ZEet9ZSjBu7ym5V0l9vYaivQRCjxgs\n-----END PRIVATE KEY-----\n",
  }),
});
export const db = admin.firestore();
