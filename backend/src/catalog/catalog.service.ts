import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../auth/auth.types.js';
import type { Json } from '../common/fail.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';
import { cleanCatalog, mergeForPermissions, type Defaults } from './catalog-sanitizer.js';
import type { Catalog } from './catalog.types.js';

@Injectable()
export class CatalogService {
  private seed: Catalog | null | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DOCUMENT_STORE) private readonly store: DocumentStore,
  ) {}

  get defaults(): Defaults {
    return { shippingFee: this.config.shippingFee, freeShippingThreshold: this.config.freeShippingThreshold };
  }

  private async loadSeed(): Promise<Catalog | null> {
    if (this.seed === undefined) {
      try {
        const value = JSON.parse(await fs.readFile(path.join(this.config.assetsDir, 'seed.json'), 'utf8'));
        this.seed = value && typeof value === 'object' ? (value as Catalog) : null;
      } catch {
        this.seed = null;
      }
    }
    return this.seed ? structuredClone(this.seed) : null;
  }

  /** The owner's catalog, or the bundled starter catalog until the owner saves one (PHP `iris_catalog`). */
  async current(): Promise<Catalog | null> {
    const stored = await this.store.read<Catalog>('catalog');
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) return stored;
    return this.loadSeed();
  }

  async source(): Promise<'owner' | 'seed'> {
    return (await this.store.exists('catalog')) ? 'owner' : 'seed';
  }

  /** Writes the catalog; callers hold the store lock (orders, status changes). */
  async writeLocked(catalog: Catalog): Promise<void> {
    await this.store.write('catalog', catalog);
  }

  /** Adds (`sign` = 1) or removes (-1) each line's quantity from product stock, never below zero. Caller holds the lock. */
  async adjustStock(lines: Json[], sign: 1 | -1): Promise<void> {
    const catalog = await this.current();
    if (!catalog) return;
    for (const p of catalog.products) {
      for (const l of lines) {
        if (l.productId === p.id) p.stock = Math.max(0, (Number.parseInt(p.stock, 10) || 0) + sign * (Number(l.qty) || 0));
      }
    }
    await this.writeLocked(catalog);
  }

  async save(actor: Actor, incoming: Json): Promise<Catalog> {
    return this.store.transaction(async () => {
      const merged = mergeForPermissions(incoming, await this.current(), actor.permissions);
      const catalog = cleanCatalog(merged, this.defaults);
      await this.store.backup('catalog');
      catalog.updatedAt = new Date().toISOString();
      await this.writeLocked(catalog);
      return catalog;
    });
  }
}
