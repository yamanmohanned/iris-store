import type { Json } from '../common/fail.js';

/** Catalog document (`catalog`): the shapes are validated/normalised by catalog-sanitizer.ts. */
export interface Catalog {
  categories: Json[];
  products: Json[];
  settings: Json;
  updatedAt?: string;
}
