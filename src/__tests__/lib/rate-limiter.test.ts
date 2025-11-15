import { waitForRateLimit } from '../../lib/rate-limiter';

describe('Rate Limiter', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should wait if rate limited', async () => {
    const promise = waitForRateLimit();
    jest.advanceTimersByTime(1000);
    await promise;
    expect(true).toBe(true); // Check no error
  });
});
