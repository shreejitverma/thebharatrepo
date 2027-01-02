import { expect, it, vi } from 'vitest';
import * as media from '../src/lib/content/media';

it('reads the verified lock once for thousands of standalone records', async () => {
  const load = vi.spyOn(media, 'loadMedia');
  const full = media.loadMedia([]);
  const records = new Map(full.records);
  for (let i = 0; i < 4000; i++) records.set(`media.test-${i}`, {} as never);
  load.mockReturnValue({ ...full, records });
  const read = vi.spyOn(media, 'readLock').mockReturnValue({ version: 1, pictures: {} });
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    await import('./content-validate');
    expect(read).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('media.test-3999 is not in'));
  } finally {
    vi.restoreAllMocks();
  }
});
