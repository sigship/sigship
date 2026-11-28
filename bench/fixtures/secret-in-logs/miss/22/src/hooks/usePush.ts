import { PushNotifications } from '@capacitor/push-notifications';

export async function registerPush() {
  await PushNotifications.requestPermissions();
  await PushNotifications.register();
  PushNotifications.addListener('registration', (token) => {
    console.log('Push registration success, token: ' + token.value);
  });
}
