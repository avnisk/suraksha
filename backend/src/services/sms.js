import { config } from '../config.js';

export async function sendSms(to, body) {
  const provider = process.env.SMS_PROVIDER || 'console';
  if (provider === 'console') {
    if (config.env === 'production') throw new Error('Console SMS provider is disabled in production');
    console.info(`[SMS development] to=${to} message=${body}`);
    return { providerId: `dev-${Date.now()}` };
  }
  if (provider === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN, from = process.env.TWILIO_FROM_NUMBER;
    if (!sid || !token || !from) throw new Error('Twilio credentials are incomplete');
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const form = new URLSearchParams({ To: to, From: from, Body: body });
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'SMS provider rejected the request');
    return { providerId: data.sid };
  }
  throw new Error(`Unsupported SMS_PROVIDER: ${provider}`);
}
