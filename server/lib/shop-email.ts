export function normalizeShopEmail(email: string) {
  return email.trim().toLowerCase();
}

export function isValidShopEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
