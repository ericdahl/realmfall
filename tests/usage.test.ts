import { afterEach, expect, it, vi } from 'vitest';
import { reportHero } from '../src/ui/usage';

afterEach(() => vi.unstubAllGlobals());

it('tells the usage pings the version, class and level, and nothing a player typed', () => {
  const set = vi.fn();
  vi.stubGlobal('window', { beat: { set } });
  const hero = { cls: 'warden' as const, level: 12, name: 'Secret' };
  reportHero(hero);
  expect(set).toHaveBeenCalledOnce();
  expect(set.mock.calls[0][0]).toEqual({ v: expect.any(String), class: 'warden', level: 12 });
});

it('does nothing when the script never loaded', () => {
  vi.stubGlobal('window', {});
  expect(() => reportHero({ cls: 'warden', level: 1 })).not.toThrow();
});
