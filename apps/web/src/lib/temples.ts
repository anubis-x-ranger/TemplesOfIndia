import type { Style, Temple } from '@temples/schema';
import { loadTemples } from '@temples/schema/loader';

let cache: Temple[] | null = null;

/** Every temple record, validated at build time. A bad record fails the build. */
export function temples(): Temple[] {
  return (cache ??= loadTemples());
}

export const STYLE_LABELS: Record<Style, string> = {
  'nagara': 'Nagara', 'dravida': 'Dravida', 'vesara': 'Vesara', 'kalinga': 'Kalinga (Odishan)',
  'maru-gurjara': 'Maru-Gurjara', 'hoysala': 'Hoysala', 'kerala': 'Kerala', 'himalayan': 'Himalayan',
  'bengal': 'Bengal', 'kashmiri': 'Kashmiri', 'rock-cut': 'Rock-cut', 'other': 'Other',
};

export const PROTECTION_LABELS: Record<string, string> = {
  'asi-national': 'Monument of National Importance (ASI)',
  'state': 'State protected',
  'unesco-whs': 'UNESCO World Heritage Site',
  'unesco-tentative': 'UNESCO Tentative List',
};

export const LANGUAGE_NAMES: Record<string, string> = {
  hi: 'Hindi', or: 'Odia', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam', mr: 'Marathi',
  bn: 'Bengali', gu: 'Gujarati', pa: 'Punjabi', as: 'Assamese', sa: 'Sanskrit', ur: 'Urdu',
};

export function localNames(t: Temple): [string, string][] {
  return Object.entries(t.names).filter(([lang]) => lang !== 'en');
}

export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function hasPublishedModel(t: Temple): boolean {
  return (t.models ?? []).some((m) => m.status === 'published');
}

export const REPO_URL = 'https://github.com/anubis-x-ranger/TemplesOfIndia';
