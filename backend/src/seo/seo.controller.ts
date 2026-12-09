import { Controller, Get, Logger, Req, Res } from '@nestjs/common';
import { Access } from '../common/access.js';
import { isHttps, type Req as R, type Res as W } from '../common/http.js';
import { WebAssets } from '../static/web-assets.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { encodePath, requestPath, SeoService } from './seo.service.js';

const NO_CACHE = 'no-cache';

/**
 * Pages whose title/description/share card the server writes (home, products, collections, static pages) plus
 * sitemap.xml and robots.txt. Everything else is the plain single-page app (handled by the exception filter).
 */
@Controller()
export class SeoController {
  private readonly log = new Logger('Seo');

  constructor(
    private readonly seo: SeoService,
    private readonly web: WebAssets,
    private readonly catalog: CatalogService,
  ) {}

  @Get('robots.txt')
  @Access('public')
  robots(@Res() res: W) {
    res.setHeader('Cache-Control', NO_CACHE);
    res.type('text/plain; charset=utf-8').send(this.seo.robots());
  }

  @Get('sitemap.xml')
  @Access('public')
  async sitemap(@Req() req: R, @Res() res: W) {
    const { xml, configured } = await this.seo.sitemap(req.headers.host, isHttps(req));
    res.setHeader('Cache-Control', NO_CACHE);
    if (!configured) res.setHeader('X-Robots-Tag', 'noindex');
    res.type('application/xml; charset=utf-8').send(xml);
  }

  @Get(['', 'products/:slug', 'collections/:slug', 'about', 'faq', 'contact', 'policies/:name'])
  @Access('public')
  async page(@Req() req: R, @Res() res: W) {
    res.setHeader('Cache-Control', NO_CACHE);
    const index = await this.web.index();
    if (!index) {
      res.status(404).type('text/plain; charset=utf-8').send('index.html not found');
      return;
    }
    // `/policies/<letters>` only; anything else is just the app shell
    if (/^\/policies\//.test(req.path) && !/^\/policies\/[A-Za-z-]+\/?$/.test(req.path)) {
      res.type('html').send(index.html);
      return;
    }
    try {
      const reqPath = requestPath(req.path);
      const site = this.seo.siteUrl();
      // Only the canonical domain: www or a temporary address redirects instead of duplicating the content
      if (site !== '' && req.headers.host) {
        const want = new URL(site).hostname.toLowerCase();
        const have = req.headers.host.replace(/:\d+$/, '').toLowerCase();
        if (want !== '' && have !== want) {
          res.redirect(301, site + encodePath(reqPath));
          return;
        }
      }
      const { origin, configured } = this.seo.origin(req.headers.host, isHttps(req));
      const meta = await this.seo.meta(reqPath, await this.catalog.current(), origin);
      if (!configured) {
        // domain not set: every page is noindex, and data-seo-lock stops the app from lifting it on navigation
        meta.noindex = true;
        meta.lock = true;
      }
      const html = await this.seo.render(index.html, meta, origin);
      if (meta.noindex) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.status(meta.status).type('html').send(html);
    } catch (e) {
      this.log.error(e instanceof Error ? e.message : String(e));
      res.type('html').send(index.html);
    }
  }
}
