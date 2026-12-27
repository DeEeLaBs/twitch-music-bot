export const MAX_WEBSITE_URL_LENGTH = 500;
export const WEBSITE_VIEWPORT_MIN = 100;
export const WEBSITE_VIEWPORT_MAX = 3840;
export const DEFAULT_WEBSITE_VIEWPORT = { width: 1920, height: 1080 };
export type WebsiteViewport = { width: number; height: number };

export function normalizeWebsiteOpacity(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : 100;
}

export function normalizeWebsiteViewport(value: unknown): WebsiteViewport | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { width, height } = value as Partial<WebsiteViewport>;
  if (typeof width !== 'number' || typeof height !== 'number' || !Number.isFinite(width) || !Number.isFinite(height)) return undefined;
  const dimension = (px: number) => Math.min(WEBSITE_VIEWPORT_MAX, Math.max(WEBSITE_VIEWPORT_MIN, Math.round(px)));
  return { width: dimension(width), height: dimension(height) };
}

export function normalizeWebsiteUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const value = input.trim();
  if (value.length > MAX_WEBSITE_URL_LENGTH || !/^https:\/\//i.test(value) || /[\s\\\x00-\x1f\x7f]/.test(value)) return '';
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/\.$/, '');
    // A public DNS name is required. URL canonicalizes alternative IP spellings first.
    const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/;
    if (url.protocol !== 'https:' || url.username || url.password || !dnsName.test(host) ||
        /(?:^|\.)(?:localhost|localdomain|local|internal|lan|home|corp|intranet|onion|test|invalid|example)$/.test(host) ||
        /(?:^|\.)home\.arpa$/.test(host)) return '';
    return url.href.length <= MAX_WEBSITE_URL_LENGTH ? url.href : '';
  } catch {
    return '';
  }
}
