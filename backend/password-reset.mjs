import {emailSettings} from './notifications.mjs';

const lifetime = 10 * 60;
const invalidCode = 'That code is incorrect or has expired. Request a new code if needed.';
const nowSeconds = () => Math.floor(Date.now() / 1000);

function makeCode() {
  const number = new Uint32Array(1);
  // Discard the partial range so all six-digit codes have equal probability.
  do { crypto.getRandomValues(number); } while (number[0] >= 4294000000);
  return String(number[0] % 1000000).padStart(6, '0');
}

async function digest(secret, challenge, code) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(challenge + ':' + code));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function mailboxLimit(db, emailHash, action, limit) {
  const hour = Math.floor(nowSeconds() / 3600);
  const row = await db.prepare('INSERT INTO rate_limits (key,count,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count')
    .bind('customer-reset:' + action + ':' + hour + ':' + emailHash, (hour + 1) * 3600).first();
  return row.count <= limit;
}

async function deliverCode(env, settings, email) {
  // Pass exactly one bare mailbox to the provider, including for older accounts.
  if (/[\s,<>"();:\\\[\]]/.test(email)) return;
  const user = await env.DB.prepare('SELECT id,recovery_hash FROM customer_users WHERE email=?').bind(email).first();
  if (!user) return;
  const now = nowSeconds();
  const previous = user.recovery_hash.split(':');
  if (previous[0] === 'email' && Number(previous[1]) > now + lifetime - 60) return;

  const code = makeCode();
  const challenge = ['email', now + lifetime, crypto.randomUUID()].join(':');
  const record = challenge + ':' + await digest(env.RESEND_API_KEY, user.id + ':' + challenge, code);
  const saved = await env.DB.prepare('UPDATE customer_users SET recovery_hash=? WHERE id=? AND recovery_hash=?')
    .bind(record, user.id, user.recovery_hash).run();
  if (!saved.meta.changes) return;
  let failure = 'PROVIDER_NETWORK';
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer ' + env.RESEND_API_KEY, 'Content-Type':'application/json'},
      body:JSON.stringify({from:'Zikap <' + settings.from + '>', to:[email], subject:'Your Zikap password reset code',
        text:'Your password reset code is ' + code + '. It expires in 10 minutes. If you did not request this code, you can ignore this email.'})
    });
    if (!response.ok) {
      failure = 'PROVIDER_HTTP_' + response.status;
      throw new Error('Provider rejected the send');
    }
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') failure = 'PROVIDER_TIMEOUT';
    console.error('Customer password reset:', failure);
    await env.DB.prepare("UPDATE customer_users SET recovery_hash='' WHERE id=? AND recovery_hash=?").bind(user.id, record).run();
    return;
  }
}

export async function requestReset(env, email, {ApiError, hash, waitUntil}) {
  const settings = emailSettings(env);
  if (!settings.enabled || !settings.valid) throw new ApiError('Email recovery is temporarily unavailable. Please try again later.', 503);
  if (await mailboxLimit(env.DB, await hash(email), 'send', 5)) {
    const delivery = deliverCode(env, settings, email).catch(() => console.error('Customer password reset: CHALLENGE_STORAGE_OR_GENERATION'));
    if (waitUntil) waitUntil(delivery);
    else await delivery;
  }
}

export async function resetPassword(env, email, code, password, {ApiError, hash, passwordHash}) {
  if (!await mailboxLimit(env.DB, await hash(email), 'verify', 10)) throw new ApiError('Too many attempts. Try again in the next hour.', 429);
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !env.RESEND_API_KEY) throw new ApiError(invalidCode, 400);
  const user = await env.DB.prepare('SELECT id,recovery_hash FROM customer_users WHERE email=?').bind(email).first();
  const parts = user?.recovery_hash.split(':') || [];
  if (parts.length !== 4 || parts[0] !== 'email' || Number(parts[1]) <= nowSeconds()) throw new ApiError(invalidCode, 400);
  const challenge = parts.slice(0, 3).join(':');
  const expected = challenge + ':' + await digest(env.RESEND_API_KEY, user.id + ':' + challenge, code);
  const salt = crypto.randomUUID();
  const nextHash = await passwordHash(password, salt);
  const stillValid = 'id=? AND recovery_hash=? AND ? > unixepoch()';
  const args = [user.id, expected, Number(parts[1])];
  const [, updated] = await env.DB.batch([
    env.DB.prepare('DELETE FROM customer_sessions WHERE user_id=? AND EXISTS (SELECT 1 FROM customer_users WHERE ' + stillValid + ')').bind(user.id, ...args),
    env.DB.prepare("UPDATE customer_users SET password_hash=?,password_salt=?,recovery_hash='' WHERE " + stillValid).bind(nextHash, salt, ...args)
  ]);
  if (!updated.meta.changes) throw new ApiError(invalidCode, 400);
}
