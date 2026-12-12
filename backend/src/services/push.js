import fs from 'node:fs';
let messagingPromise = null;

function getMessaging() {
  const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (!path) return null;
  if (!messagingPromise) {
    // Lazy import keeps Firebase optional for local development.
    messagingPromise = import('firebase-admin').then(({ initializeApp, cert, getApps, getMessaging }) => {
      const serviceAccount = JSON.parse(fs.readFileSync(path, 'utf8'));
      const app = getApps()[0] || initializeApp({ credential: cert(serviceAccount) });
      return getMessaging(app);
    }).catch((error) => {
      console.error('Firebase initialization failed:', error.message);
      messagingPromise = null;
      return null;
    });
  }
  return messagingPromise;
}

export async function sendPush(tokens, title, body, data = {}) {
  if (!tokens.length) return { sent: 0 };
  const result = await getMessaging();
  if (!result) return { sent: 0, skipped: true, reason: 'Firebase is not configured' };
  const response = await result.sendEachForMulticast({ tokens, notification: { title, body }, data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])) });
  return { sent: response.successCount, failed: response.failureCount };
}
