import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const getExperienceDescription = (experience: string | undefined, groupSize: number): string => {
  if (experience === 'Chaos Karts') {
    return '1 Karting Session Per Person';
  }
  if (experience === 'Pac-Man Live') {
    return '1 Pac-Man Live session per person';
  }
  return `${experience || 'Activity'} Session`;
};

export function getOrdinalSuffix(i: number): string {
  const j = i % 10,
        k = i % 100;
  if (j == 1 && k != 11) {
    return i + "st";
  }
  if (j == 2 && k != 12) {
    return i + "nd";
  }
  if (j == 3 && k != 13) {
    return i + "rd";
  }
  return i + "th";
}

export function escapeHtml(str: string | undefined | null): string {
  if (!str) return '';
  return str.toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Safely converts any value to a renderable string for JSX.
 * Prevents React error #300 ("Objects are not valid as a React child")
 * by catching objects, Date instances, arrays, etc. that would crash
 * if passed directly as React children.
 */
export function safeText(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? fallback : value.toISOString();
  }
  if (typeof value === 'object') {
    try { return JSON.stringify(value); } catch { return fallback; }
  }
  return String(value);
}

export function formatAge(age: number | string | undefined): string {
  if (!age) return '';
  const parsed = parseInt(age.toString(), 10);
  if (isNaN(parsed)) return age.toString();
  return getOrdinalSuffix(parsed);
}