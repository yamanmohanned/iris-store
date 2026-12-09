import { Inject, Injectable } from '@nestjs/common';
import type { StaffRecord } from '../auth/auth.types.js';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';

/** Staff accounts live in the `users` document: `{users: StaffRecord[]}` (same as PHP). */
@Injectable()
export class UsersRepository {
  constructor(@Inject(DOCUMENT_STORE) private readonly store: DocumentStore) {}

  async list(): Promise<StaffRecord[]> {
    const data = await this.store.read<{ users?: StaffRecord[] }>('users');
    return Array.isArray(data?.users) ? data.users : [];
  }

  /** Call inside `store.transaction`. */
  async save(users: StaffRecord[]): Promise<void> {
    await this.store.write('users', { users });
  }
}
