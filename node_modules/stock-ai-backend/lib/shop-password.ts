import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

const SALT_BYTES = 16;
const HASH_BYTES = 64;

export function hashShopPassword(password: string) {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const hash = scryptSync(password, salt, HASH_BYTES).toString('hex');
  return { password_salt: salt, password_hash: hash };
}

export function verifyShopPassword(password: string, salt: string | null, hash: string | null) {
  if (!salt || !hash || !/^[a-f0-9]{32}$/i.test(salt) || !/^[a-f0-9]{128}$/i.test(hash)) {
    return false;
  }
  const actual = scryptSync(password, salt, HASH_BYTES);
  const expected = Buffer.from(hash, 'hex');
  return timingSafeEqual(actual, expected);
}
