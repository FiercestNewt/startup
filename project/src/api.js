// Shared helpers for talking to the service and formatting numbers.

export async function requestApi(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.msg || 'The request could not be completed');
  }
  return data;
}

// The group (lobby or game) this browser is currently part of.
const ACTIVE_GROUP_KEY = 'activeGroupCode';
export const activeGroup = {
  get: () => window.localStorage.getItem(ACTIVE_GROUP_KEY),
  set: (code) => window.localStorage.setItem(ACTIVE_GROUP_KEY, code),
  clear: () => window.localStorage.removeItem(ACTIVE_GROUP_KEY),
};

export function displayName(email = '') {
  return String(email).split('@')[0];
}

const moneyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatMoney(value) {
  return moneyFormat.format(value ?? 0);
}

// "+$12.30" or "−$4.00"
export function formatSigned(value) {
  const sign = value < 0 ? '−' : '+';
  return `${sign}${moneyFormat.format(Math.abs(value ?? 0))}`;
}

export function toneOf(value) {
  if (value > 0) return 'up';
  if (value < 0) return 'down';
  return 'flat';
}
