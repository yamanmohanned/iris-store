import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/store/ChatWidget';
import { UiProvider } from '@/state/ui';
import { wrapper } from './fixtures';

afterEach(() => vi.useRealTimers());
const Catalog = wrapper();

// The server (UTC) renders at a different wall-clock time than the visitor's browser: markup that depends on the clock
// makes React discard the server HTML on every page load.
describe('server rendering does not depend on the clock', () => {
  it('chat widget renders the same markup at any time of day', () => {
    const renderAt = (iso: string) => {
      vi.useFakeTimers({ now: new Date(iso) });
      return renderToString(
        <Catalog>
          <UiProvider>
            <ChatWidget />
          </UiProvider>
        </Catalog>,
      );
    };
    expect(renderAt('2026-01-01T03:07:00Z')).toBe(renderAt('2026-01-01T15:42:00Z'));
  });
});
