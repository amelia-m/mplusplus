import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// index.html carries its Content-Security-Policy as a meta tag (GitHub Pages
// cannot send headers). The policy allows the inline theme script by hash,
// so any edit to that script must update the hash, or the browser blocks
// the script and the page flashes the other theme.

const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

/** The CSP meta tag's content, or null when there is none. */
function cspContent(page: string): string | null {
  const meta = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i.exec(page);
  return meta ? meta[1] : null;
}

/** The sources a directive lists, or null when the policy lacks it. */
function directive(policy: string, name: string): string[] | null {
  for (const part of policy.split(';')) {
    const [key, ...sources] = part.trim().split(/\s+/);
    if (key === name) return sources;
  }
  return null;
}

/** The text of every inline script (one with no src), byte for byte. */
function inlineScripts(page: string): string[] {
  return [...page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
}

const sha256 = (text: string): string => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

describe('index.html Content-Security-Policy', () => {
  it('allows exactly the inline scripts the page has, by hash', () => {
    const policy = cspContent(html);
    expect(policy).not.toBeNull();
    const scriptSrc = directive(policy!, 'script-src');
    expect(scriptSrc).not.toBeNull();
    const scripts = inlineScripts(html);
    expect(scripts.length).toBeGreaterThan(0);
    const allowed = scriptSrc!.filter((s) => s.startsWith("'sha256-"));
    expect(allowed.sort()).toEqual(scripts.map(sha256).sort());
  });
});
