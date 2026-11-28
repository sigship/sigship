const serverKey = process.env.FCM_SERVER_KEY;
const apiKey = process.env.PUSH_API_KEY;

export function sendPush(deviceToken: string) {
  console.log('push: sending to device with key', apiKey, deviceToken);
  return fetch('https://push.example.com/send', { method: 'POST', headers: { authorization: `key=${serverKey}` }, body: deviceToken });
}
