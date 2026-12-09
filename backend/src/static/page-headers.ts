/**
 * Security headers for HTML/static responses — port of scripts/deploy/csp.mjs (the frontend's single source of
 * truth for the CSP). Inline scripts in the built index.html are allowed by SHA-256 only, so an injected script cannot run.
 * A test asserts this output is identical to csp.mjs for the real build.
 */
import { createHash } from 'node:crypto';

export function inlineScriptHashes(html: string): string[] {
  return [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(
    (m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'`,
  );
}

export function contentSecurityPolicy(html: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' ${inlineScriptHashes(html).join(' ')} 'wasm-unsafe-eval'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https://*.cdninstagram.com https://*.fbcdn.net",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

export const HSTS = 'max-age=31536000';

export const pageHeaders = (html: string): Record<string, string> => ({ ...SECURITY_HEADERS, 'Content-Security-Policy': contentSecurityPolicy(html) });

/** Customer/admin-only pages stay out of search results even if a crawler reaches them (`.htaccess` IRIS_NOINDEX). */
export const NOINDEX_PATHS = /^\/(admin|cart|checkout|account|track-order|order-success|wishlist|search|login|verify|categories)(\/|$)/i;

/** Paths that must never fall back to the single-page app (`.htaccess` rewrite exclusions). */
export const NO_SPA_FALLBACK = /^\/(api|uploads|assets|brand|images)\//;

/** Files that must never be served from the web root (`.htaccess` FilesMatch). */
export const BLOCKED_FILES = /(^|\/)\.|\.(bak|log|sql|sh|md|tmp)$/i;
