import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import confetti from 'canvas-confetti';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function triggerHaptic(ms = 12) {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported
  }
}

export function fireCelebration(intensity: 'small' | 'big' = 'small') {
  try {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    if (intensity === 'big') {
      confetti({
        particleCount: 90,
        spread: 75,
        origin: { y: 0.62 },
        colors: ['#22D3EE', '#6366F1', '#34D399', '#FBBF24'],
      });
      setTimeout(() => {
        confetti({
          particleCount: 50,
          angle: 60,
          spread: 55,
          origin: { x: 0.1, y: 0.7 },
          colors: ['#22D3EE', '#34D399'],
        });
        confetti({
          particleCount: 50,
          angle: 120,
          spread: 55,
          origin: { x: 0.9, y: 0.7 },
          colors: ['#6366F1', '#FBBF24'],
        });
      }, 180);
    } else {
      confetti({
        particleCount: 38,
        spread: 52,
        startVelocity: 24,
        origin: { y: 0.72 },
        colors: ['#22D3EE', '#34D399', '#6366F1'],
      });
    }
  } catch {
    // ignore
  }
}

export function formatRelativeTime(isoString: string): string {
  const then = new Date(isoString).getTime();
  const diffSec = Math.round((Date.now() - then) / 1000);
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(isoString).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDateLong(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function detectPlatform() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isChrome = /Chrome|CriOS/i.test(ua) && !/Edg|OPR|SamsungBrowser/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS|SamsungBrowser/i.test(ua);
  const isEdge = /Edg/i.test(ua);
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  const supportsPush =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const iosRequiresInstallForPush = isIOS && !isStandalone;

  let deviceLabel = 'Desktop Browser';
  if (isIOS) deviceLabel = isSafari ? 'iPhone / iPad Safari' : 'iOS Device';
  else if (isSamsung) deviceLabel = 'Samsung Internet';
  else if (isAndroid) deviceLabel = 'Android Chrome';
  else if (isEdge) deviceLabel = 'Microsoft Edge';
  else if (isChrome) deviceLabel = 'Google Chrome';

  return {
    isIOS,
    isAndroid,
    isSamsung,
    isChrome,
    isSafari,
    isEdge,
    isStandalone,
    supportsPush,
    iosRequiresInstallForPush,
    deviceLabel,
  };
}

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const CATEGORY_COLORS: Record<string, string> = {
  health: '#22D3EE',
  fitness: '#34D399',
  learning: '#6366F1',
  worship: '#A78BFA',
  finance: '#F59E0B',
  discipline: '#38BDF8',
  personal: '#FB7185',
  work: '#818CF8',
  general: '#94A3B8',
};

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getTimezonesList(): string[] {
  const browserTz = getBrowserTimezone();
  const base = [
    browserTz,
    'Africa/Mogadishu',
    'Africa/Nairobi',
    'Africa/Cairo',
    'Africa/Johannesburg',
    'Europe/London',
    'Europe/Paris',
    'Europe/Berlin',
    'Europe/Istanbul',
    'Europe/Stockholm',
    'Asia/Dubai',
    'Asia/Riyadh',
    'Asia/Karachi',
    'Asia/Kolkata',
    'Asia/Kuala_Lumpur',
    'Asia/Tokyo',
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'America/Toronto',
    'Australia/Sydney',
    'UTC',
  ];
  return Array.from(new Set(base));
}
