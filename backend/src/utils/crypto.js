import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export const randomOtp = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
export const hashSecret = (value) => bcrypt.hash(value, 12);
export const compareSecret = (value, hash) => bcrypt.compare(value, hash);
export const safeEqual = (a, b) => {
  const left = Buffer.from(String(a)); const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};
