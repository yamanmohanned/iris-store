/**
 * Persistence port. The default adapter (FileDocumentStore) keeps the PHP application's
 * on-disk format so an existing `api/data` directory can be adopted unchanged.
 * Another adapter (e.g. SQL) only has to implement this interface.
 */
export const DOCUMENT_STORE = Symbol('DOCUMENT_STORE');

export interface DocumentStore {
  /** The stored value, or `undefined` when the document does not exist / is unreadable. */
  read<T = any>(name: string): Promise<T | undefined>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Atomically replaces the document. */
  write(name: string, value: unknown): Promise<void>;
  remove(name: string): Promise<void>;
  exists(name: string): Promise<boolean>;
  /** Dated copy of a document under `backups/`, keeping the newest `keep` copies. */
  backup(name: string, keep?: number): Promise<void>;
  /**
   * Runs `fn` while holding the one global lock. Every read-modify-write sequence must use this.
   * NOT re-entrant: never call `transaction` from inside `fn`.
   */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  /** Writable data directory? (health check) */
  writable(): Promise<boolean>;
}
