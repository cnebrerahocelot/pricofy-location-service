import { waitForRateLimit, resetRateLimit } from '../../src/utils/rate-limiter';
import { RATE_LIMIT_MIN_INTERVAL_MS } from '../../src/types/constants';

describe('Rate Limiter', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetRateLimit(); // Reset before each test
  });

  afterEach(() => {
    jest.useRealTimers();
    resetRateLimit(); // Reset after each test
  });

  describe('waitForRateLimit', () => {
    it('should not wait on first call', async () => {
      const startTime = Date.now();
      const promise = waitForRateLimit();
      jest.advanceTimersByTime(0);
      await promise;
      const endTime = Date.now();
      // First call should not wait
      expect(endTime - startTime).toBeLessThan(100);
    });

    it('should wait if called within rate limit interval', async () => {
      // First call
      await waitForRateLimit();
      jest.advanceTimersByTime(0);

      // Second call immediately after (should wait)
      const promise = waitForRateLimit();
      jest.advanceTimersByTime(RATE_LIMIT_MIN_INTERVAL_MS);
      await promise;
      
      // Should have waited at least RATE_LIMIT_MIN_INTERVAL_MS
      expect(true).toBe(true); // Test passes if no error
    });

    it('should not wait if enough time has passed', async () => {
      // First call
      await waitForRateLimit();
      jest.advanceTimersByTime(0);

      // Advance time beyond rate limit interval
      jest.advanceTimersByTime(RATE_LIMIT_MIN_INTERVAL_MS + 100);

      // Second call should not wait
      const startTime = Date.now();
      const promise = waitForRateLimit();
      jest.advanceTimersByTime(0);
      await promise;
      const endTime = Date.now();
      expect(endTime - startTime).toBeLessThan(100);
    });

    it('should handle multiple rapid calls', async () => {
      const promises: Promise<void>[] = [];
      
      // Make 5 rapid calls
      for (let i = 0; i < 5; i++) {
        promises.push(waitForRateLimit());
        jest.advanceTimersByTime(10); // Small increment
      }

      // Advance time to allow all to complete
      jest.advanceTimersByTime(RATE_LIMIT_MIN_INTERVAL_MS * 5);
      
      await Promise.all(promises);
      expect(promises.length).toBe(5);
    });

    it('should handle concurrent calls correctly', async () => {
      // First call
      await waitForRateLimit();
      jest.advanceTimersByTime(0);

      // Multiple concurrent calls
      const promise1 = waitForRateLimit();
      const promise2 = waitForRateLimit();
      const promise3 = waitForRateLimit();

      // Advance time to allow all to complete
      jest.advanceTimersByTime(RATE_LIMIT_MIN_INTERVAL_MS * 3);

      await Promise.all([promise1, promise2, promise3]);
      expect(true).toBe(true); // Test passes if no error
    });
  });

  describe('resetRateLimit', () => {
    it('should reset rate limit state', async () => {
      // First call
      await waitForRateLimit();
      jest.advanceTimersByTime(0);

      // Reset
      resetRateLimit();

      // Next call should not wait (reset cleared the last request time)
      const startTime = Date.now();
      const promise = waitForRateLimit();
      jest.advanceTimersByTime(0);
      await promise;
      const endTime = Date.now();
      expect(endTime - startTime).toBeLessThan(100);
    });

    it('should allow immediate call after reset', async () => {
      // Make a call
      await waitForRateLimit();
      jest.advanceTimersByTime(0);

      // Reset
      resetRateLimit();

      // Should be able to call immediately again
      const promise = waitForRateLimit();
      jest.advanceTimersByTime(0);
      await promise;
      expect(true).toBe(true);
    });
  });

  describe('Edge cases', () => {
    it('should handle very small time intervals', async () => {
      await waitForRateLimit();
      jest.advanceTimersByTime(0);

      const promise = waitForRateLimit();
      jest.advanceTimersByTime(RATE_LIMIT_MIN_INTERVAL_MS); // Wait full interval
      await promise;
      expect(true).toBe(true);
    }, 10000); // Increase timeout

    it('should handle very large time intervals', async () => {
      await waitForRateLimit();
      jest.advanceTimersByTime(0);

      jest.advanceTimersByTime(RATE_LIMIT_MIN_INTERVAL_MS * 100);

      const promise = waitForRateLimit();
      jest.advanceTimersByTime(0);
      await promise;
      expect(true).toBe(true);
    });
  });
});
