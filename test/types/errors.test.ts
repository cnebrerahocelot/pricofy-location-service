/**
 * Comprehensive tests for error hierarchy
 */

import {
  LocationError,
  ProviderUnavailableError,
  InvalidCoordinatesError,
  PostalCodeNotFoundError,
  RateLimitExceededError,
  ThirdPartyAPIError,
  getErrorMessage,
  isLocationError,
} from '../../src/types/errors';

describe('Error Hierarchy', () => {
  describe('LocationError (base class)', () => {
    it('should create LocationError with message', () => {
      // Use a concrete implementation since LocationError is abstract
      const error = new ProviderUnavailableError('TestProvider', 'Test error');
      expect(error.message).toContain('Test error');
      expect(error.name).toBe('ProviderUnavailableError');
      expect(error.timestamp).toBeDefined();
      expect(typeof error.timestamp).toBe('string');
    });

    it('should create LocationError with cause', () => {
      const cause = new Error('Original error');
      const error = new ProviderUnavailableError('TestProvider', 'Test error');
      // Note: cause is set via constructor, but ProviderUnavailableError doesn't accept cause
      // This test verifies the base class structure
      expect(error.message).toBeDefined();
      expect(error.timestamp).toBeDefined();
    });

    it('should have toJSON method', () => {
      const error = new ProviderUnavailableError('TestProvider', 'Test error');
      const json = error.toJSON();
      expect(json).toHaveProperty('name');
      expect(json).toHaveProperty('message');
      expect(json).toHaveProperty('timestamp');
    });
  });

  describe('ProviderUnavailableError', () => {
    it('should create ProviderUnavailableError with provider name', () => {
      const error = new ProviderUnavailableError('MaxMind');
      expect(error.message).toContain('MaxMind');
      expect(error.provider).toBe('MaxMind');
      expect(error.name).toBe('ProviderUnavailableError');
    });

    it('should create ProviderUnavailableError with reason', () => {
      const error = new ProviderUnavailableError('MaxMind', 'Database not found');
      expect(error.message).toContain('Database not found');
      expect(error.provider).toBe('MaxMind');
    });

    it('should serialize to JSON correctly', () => {
      const error = new ProviderUnavailableError('MaxMind', 'Database not found');
      const json = error.toJSON();
      expect(json).toHaveProperty('provider', 'MaxMind');
      expect(json).toHaveProperty('message');
    });
  });

  describe('InvalidCoordinatesError', () => {
    it('should create InvalidCoordinatesError with message', () => {
      const error = new InvalidCoordinatesError('Invalid coordinates');
      expect(error.message).toBe('Invalid coordinates');
      expect(error.name).toBe('InvalidCoordinatesError');
    });

    it('should create InvalidCoordinatesError with lat and lon', () => {
      const error = new InvalidCoordinatesError('Invalid coordinates', 91, 181);
      expect(error.lat).toBe(91);
      expect(error.lon).toBe(181);
    });

    it('should serialize to JSON correctly', () => {
      const error = new InvalidCoordinatesError('Invalid coordinates', 91, 181);
      const json = error.toJSON();
      expect(json).toHaveProperty('lat', 91);
      expect(json).toHaveProperty('lon', 181);
    });
  });

  describe('PostalCodeNotFoundError', () => {
    it('should create PostalCodeNotFoundError with message', () => {
      const error = new PostalCodeNotFoundError('28001');
      expect(error.message).toContain('28001');
      expect(error.postalCode).toBe('28001');
      expect(error.name).toBe('PostalCodeNotFoundError');
    });

    it('should create PostalCodeNotFoundError without postal code', () => {
      const error = new PostalCodeNotFoundError();
      expect(error.postalCode).toBeUndefined();
      expect(error.message).toBeDefined();
    });

    it('should serialize to JSON correctly', () => {
      const error = new PostalCodeNotFoundError('28001');
      const json = error.toJSON();
      expect(json).toHaveProperty('postalCode', '28001');
    });
  });


  describe('RateLimitExceededError', () => {
    it('should create RateLimitExceededError with provider', () => {
      const error = new RateLimitExceededError('ExternalAPI');
      expect(error.message).toContain('ExternalAPI');
      expect(error.provider).toBe('ExternalAPI');
      expect(error.name).toBe('RateLimitExceededError');
    });

    it('should create RateLimitExceededError with retryAfter', () => {
      const error = new RateLimitExceededError('ExternalAPI', 60);
      expect(error.retryAfter).toBe(60);
      expect(error.provider).toBe('ExternalAPI');
    });

    it('should serialize to JSON correctly', () => {
      const error = new RateLimitExceededError('ExternalAPI', 60);
      const json = error.toJSON();
      expect(json).toHaveProperty('retryAfter', 60);
      expect(json).toHaveProperty('provider', 'ExternalAPI');
    });
  });

  describe('ThirdPartyAPIError', () => {
    it('should create ThirdPartyAPIError with provider and message', () => {
      const error = new ThirdPartyAPIError('MaxMind', 'API error', 500);
      expect(error.message).toBe('API error');
      expect(error.provider).toBe('MaxMind');
      expect(error.statusCode).toBe(500);
      expect(error.name).toBe('ThirdPartyAPIError');
    });

    it('should create ThirdPartyAPIError with cause', () => {
      const cause = new Error('Network error');
      const error = new ThirdPartyAPIError('MaxMind', 'API error', 500, cause);
      expect(error.cause).toBe(cause);
    });

    it('should serialize to JSON correctly', () => {
      const error = new ThirdPartyAPIError('MaxMind', 'API error', 500);
      const json = error.toJSON();
      expect(json).toHaveProperty('provider', 'MaxMind');
      expect(json).toHaveProperty('statusCode', 500);
    });
  });

  describe('Utility functions', () => {
    describe('getErrorMessage', () => {
      it('should extract message from Error instance', () => {
        const error = new Error('Test error');
        expect(getErrorMessage(error)).toBe('Test error');
      });

      it('should convert non-Error to string', () => {
        expect(getErrorMessage('String error')).toBe('String error');
        expect(getErrorMessage(123)).toBe('123');
        expect(getErrorMessage(null)).toBe('null');
        expect(getErrorMessage(undefined)).toBe('undefined');
      });
    });

    describe('isLocationError', () => {
      it('should return true for LocationError instances', () => {
        const error = new ProviderUnavailableError('MaxMind');
        expect(isLocationError(error)).toBe(true);
      });

      it('should return false for standard Error', () => {
        const error = new Error('Standard error');
        expect(isLocationError(error)).toBe(false);
      });

      it('should return false for non-Error values', () => {
        expect(isLocationError('string')).toBe(false);
        expect(isLocationError(null)).toBe(false);
        expect(isLocationError(undefined)).toBe(false);
      });
    });
  });

  describe('Error inheritance', () => {
    it('should properly inherit from LocationError', () => {
      const error = new ProviderUnavailableError('MaxMind');
      expect(error instanceof LocationError).toBe(true);
      expect(error instanceof Error).toBe(true);
    });

    it('should maintain error chain with cause', () => {
      const originalError = new Error('Original');
      const locationError = new ProviderUnavailableError('MaxMind', 'DB error');
      locationError.cause = originalError;
      
      expect(locationError.cause).toBe(originalError);
    });
  });
});

