/** Temporary passwords for accounts someone else creates (staff by the coordinator, invited students by a team leader). */

/** 10 random characters without look-alikes (0/O, 1/l/I), always with at least one letter and one digit. */
export function makeTempPassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const n = new Uint32Array(10);
  crypto.getRandomValues(n);
  const chars = Array.from(n, (x) => all[x % all.length]);
  chars[n[0] % 10] = letters[n[1] % letters.length];
  let d = n[2] % 10;
  if (d === n[0] % 10) d = (d + 1) % 10;
  chars[d] = digits[n[3] % digits.length];
  return chars.join('');
}

/** Same rule as the API: at least 6 characters with letters and numbers. */
export const isValidTempPassword = (p) => typeof p === 'string' && p.trim().length >= 6 && /[a-z]/i.test(p) && /\d/.test(p);
