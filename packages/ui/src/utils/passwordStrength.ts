export const EMAIL_SUGGESTION_DOMAINS = [
  'gmail.com',
  'outlook.com',
  'icloud.com',
  'proton.me',
  'ukr.net'
] as const;

export function buildEmailSuggestions(rawInput: string): string[] {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return [];
  }

  const atIdx = trimmed.indexOf('@');
  if (atIdx === -1) {
    return EMAIL_SUGGESTION_DOMAINS.map((domain) => `${trimmed}@${domain}`);
  }

  const localPart = trimmed.slice(0, atIdx);
  const domainPrefix = trimmed.slice(atIdx + 1).toLowerCase();
  if (!localPart) {
    return [];
  }

  return EMAIL_SUGGESTION_DOMAINS.filter(
    (domain) => domain.startsWith(domainPrefix) && domain !== domainPrefix
  ).map((domain) => `${localPart}@${domain}`);
}

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*()-_=+';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

function randomIndex(max: number): number {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return (buf[0] ?? 0) % max;
  }
  return Math.floor(Math.random() * max);
}

export function generateStrongPassword(length = 20): string {
  const targetLen = Math.max(12, Math.min(64, Math.floor(length)));
  const chars: string[] = [
    UPPER[randomIndex(UPPER.length)] ?? 'A',
    UPPER[randomIndex(UPPER.length)] ?? 'B',
    LOWER[randomIndex(LOWER.length)] ?? 'a',
    LOWER[randomIndex(LOWER.length)] ?? 'b',
    DIGITS[randomIndex(DIGITS.length)] ?? '7',
    DIGITS[randomIndex(DIGITS.length)] ?? '9',
    SYMBOLS[randomIndex(SYMBOLS.length)] ?? '!',
    SYMBOLS[randomIndex(SYMBOLS.length)] ?? '@'
  ];

  while (chars.length < targetLen) {
    chars.push(ALL_CHARS[randomIndex(ALL_CHARS.length)] ?? 'x');
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    const tmp = chars[i] ?? '';
    chars[i] = chars[j] ?? '';
    chars[j] = tmp;
  }

  return chars.join('');
}

export type PasswordStrengthLabel = 'weak' | 'fair' | 'good' | 'strong';

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: PasswordStrengthLabel;
  meetsRequirements: boolean;
  autoApproved: boolean;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasDigit: boolean;
    hasSymbol: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  const classCount =
    (hasUpper ? 1 : 0) + (hasLower ? 1 : 0) + (hasDigit ? 1 : 0) + (hasSymbol ? 1 : 0);

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (password.length >= 8) {
    score = 1;
    if (classCount >= 2) score = 2;
    if (password.length >= 10 && classCount >= 3) score = 3;
    if (password.length >= 12 && classCount === 4) score = 4;
  }

  const label: PasswordStrengthLabel =
    score <= 1 ? 'weak' : score === 2 ? 'fair' : score === 3 ? 'good' : 'strong';

  const meetsRequirements =
    minLength && (classCount >= 3 || (password.length >= 12 && classCount >= 2));
  const autoApproved = password.length >= 12 && classCount === 4;

  return {
    score,
    label,
    meetsRequirements,
    autoApproved,
    checks: {
      minLength,
      hasUpper,
      hasLower,
      hasDigit,
      hasSymbol
    }
  };
}

export function isStrongPasswordAutoApproved(password: string): boolean {
  return evaluatePasswordStrength(password).autoApproved;
}
