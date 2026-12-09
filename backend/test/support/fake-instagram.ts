/**
 * Fake Instagram Graph API + CDN for tests and the local dev server (never used in production).
 * Same fixture and CDN host convention as the repo's server/dev-instagram-fake.ts, so the existing
 * browser flow `scripts/qa/flow-admin-features.mjs` runs unchanged against the NestJS backend.
 */
import fs from 'node:fs';
import path from 'node:path';

export const FAKE_CDN = 'https://scontent.cdninstagram.com/fake/';

export function fakeInstagram(repoRoot: string) {
  const fixture = () =>
    JSON.parse(fs.readFileSync(path.join(repoRoot, 'scripts', 'qa', 'fixtures', 'instagram.json'), 'utf8')) as {
      me: Record<string, unknown>;
      media: Array<Record<string, unknown> & { id: string }>;
    };
  const reply = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });

  const fakeFetch = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.href.startsWith(FAKE_CDN)) {
      const file = path.join(repoRoot, 'public', 'images', 'instagram', path.basename(url.pathname));
      return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response('not found', { status: 404 });
    }
    if (url.hostname !== 'graph.instagram.com') return new Response('blocked in fake mode', { status: 404 });
    if (url.searchParams.get('access_token') === 'expired') return reply({ error: { code: 190, message: 'expired' } });
    if (url.pathname === '/refresh_access_token') return reply({ access_token: url.searchParams.get('access_token'), expires_in: 5184000 });
    const id = url.pathname.split('/').pop();
    const { me, media } = fixture();
    if (id === 'me') return reply(me);
    if (id === 'media') return reply({ data: media, paging: {} });
    const post = media.find((m) => m.id === id);
    return post ? reply(post) : reply({ error: { code: 100, message: 'not found' } });
  }) as typeof fetch;

  /** The browser previews fixture media from local files instead of the fake CDN host. */
  return { fetch: fakeFetch, rewritePreviews: (body: string) => body.split(FAKE_CDN).join('/images/instagram/') };
}
