/**
 * Comprehensive tests for GeolocationService
 * Tests complete flows and edge cases
 */

import { Reader } from '@maxmind/geoip2-node';
import { GeolocationService } from '../../src/services/geolocation-service';
import { ProviderUnavailableError } from '../../src/types/errors';

jest.mock('@maxmind/geoip2-node', () => ({
  Reader: {
    open: jest.fn(),
  },
}));

const mockReaderOpen = Reader.open as jest.Mock;

describe('GeolocationService - Comprehensive', () => {
  let service: GeolocationService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new GeolocationService();
  });

  describe('detectLocation - Complete flows', () => {
    it('should detect location from x-forwarded-for header', async () => {
      const mockCity = jest.fn().mockReturnValue({
        city: { names: { en: 'Madrid' } },
        subdivisions: [{ names: { en: 'Madrid' }, isoCode: 'MD' }],
        country: { names: { en: 'Spain' }, isoCode: 'ES' },
        postal: { code: '28001' },
        location: { latitude: 40.4168, longitude: -3.7038, accuracyRadius: 10, timeZone: 'Europe/Madrid' },
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });

      const event = { headers: { 'x-forwarded-for': '88.26.123.45' } };
      const result = await service.detectLocation(event as any);

      expect(result.ip).toBe('88.26.123.45');
      expect(result.city).toBe('Madrid');
      expect(result.country).toBe('Spain');
      expect(result.postalCode).toBe('28001');
      expect(result.coords).toBeDefined();
      expect(result.coords!.lat).toBe(40.4168);
      expect(result.coords!.lon).toBe(-3.7038);
    });

    it('should detect location from x-real-ip header', async () => {
      const mockCity = jest.fn().mockReturnValue({
        city: { names: { en: 'Barcelona' } },
        subdivisions: [{ names: { en: 'Catalonia' }, isoCode: 'CT' }],
        country: { names: { en: 'Spain' }, isoCode: 'ES' },
        postal: { code: '08001' },
        location: { latitude: 41.3851, longitude: 2.1734, accuracyRadius: 5, timeZone: 'Europe/Madrid' },
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });

      const event = { headers: { 'x-real-ip': '1.2.3.4' } };
      const result = await service.detectLocation(event as any);

      expect(result.ip).toBe('1.2.3.4');
      expect(result.city).toBe('Barcelona');
    });

    it('should detect location from requestContext.http.sourceIp', async () => {
      const mockCity = jest.fn().mockReturnValue({
        city: { names: { en: 'Seville' } },
        subdivisions: [{ names: { en: 'Andalusia' }, isoCode: 'AN' }],
        country: { names: { en: 'Spain' }, isoCode: 'ES' },
        postal: { code: '41001' },
        location: { latitude: 37.3891, longitude: -5.9845, accuracyRadius: 10, timeZone: 'Europe/Madrid' },
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });

      const event = {
        requestContext: {
          http: {
            sourceIp: '5.6.7.8'
          }
        }
      };
      const result = await service.detectLocation(event as any);

      expect(result.ip).toBe('5.6.7.8');
      expect(result.city).toBe('Seville');
    });

    it('should detect location from requestContext.identity.sourceIp', async () => {
      const mockCity = jest.fn().mockReturnValue({
        city: { names: { en: 'Valencia' } },
        subdivisions: [{ names: { en: 'Valencia' }, isoCode: 'VC' }],
        country: { names: { en: 'Spain' }, isoCode: 'ES' },
        postal: { code: '46001' },
        location: { latitude: 39.4699, longitude: -0.3763, accuracyRadius: 8, timeZone: 'Europe/Madrid' },
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });

      const event = {
        requestContext: {
          identity: {
            sourceIp: '9.10.11.12'
          }
        }
      };
      const result = await service.detectLocation(event as any);

      expect(result.ip).toBe('9.10.11.12');
      expect(result.city).toBe('Valencia');
    });

    it('should use fallback IP when no IP found in headers', async () => {
      const mockCity = jest.fn().mockReturnValue({
        city: { names: { en: 'Mountain View' } },
        subdivisions: [{ names: { en: 'California' }, isoCode: 'CA' }],
        country: { names: { en: 'United States' }, isoCode: 'US' },
        postal: { code: '94043' },
        location: { latitude: 37.386, longitude: -122.0838, accuracyRadius: 1000, timeZone: 'America/Los_Angeles' },
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });

      const event = {};
      const result = await service.detectLocation(event as any);

      expect(result.ip).toBe('8.8.8.8'); // Fallback IP
      expect(result.city).toBe('Mountain View');
    });

    it('should handle x-forwarded-for with multiple IPs (take first)', async () => {
      const mockCity = jest.fn().mockReturnValue({
        city: { names: { en: 'Madrid' } },
        subdivisions: [{ names: { en: 'Madrid' }, isoCode: 'MD' }],
        country: { names: { en: 'Spain' }, isoCode: 'ES' },
        postal: { code: '28001' },
        location: { latitude: 40.4168, longitude: -3.7038, accuracyRadius: 10, timeZone: 'Europe/Madrid' },
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });

      const event = { headers: { 'x-forwarded-for': '88.26.123.45, 192.168.1.1, 10.0.0.1' } };
      const result = await service.detectLocation(event as any);

      expect(result.ip).toBe('88.26.123.45'); // Should use first IP
    });
  });

  describe('Error handling', () => {
    it('should handle MaxMind database errors', async () => {
      await jest.isolateModules(async () => {
        mockReaderOpen.mockRejectedValue(new Error('DB error'));
        const isolatedService = new (require('../../src/services/geolocation-service').GeolocationService)();
        const event = { headers: { 'x-forwarded-for': '88.26.123.45' } };

        await expect(isolatedService.detectLocation(event as any)).rejects.toThrow();
      });
    });

    it('should handle IP not found in database', async () => {
      await jest.isolateModules(async () => {
        const mockCity = jest.fn().mockImplementation(() => {
          throw new Error('The address 88.26.123.45 is not in the database');
        });
        mockReaderOpen.mockResolvedValue({
          city: mockCity,
        });
        const isolatedService = new (require('../../src/services/geolocation-service').GeolocationService)();
        const event = { headers: { 'x-forwarded-for': '88.26.123.45' } };

        await expect(isolatedService.detectLocation(event as any)).rejects.toThrow();
      });
    });

    it('should handle invalid IP format', async () => {
      await jest.isolateModules(async () => {
        const mockCity = jest.fn().mockImplementation(() => {
          throw new Error('The address invalid-ip is not in the database');
        });
        mockReaderOpen.mockResolvedValue({
          city: mockCity,
        });
        const isolatedService = new (require('../../src/services/geolocation-service').GeolocationService)();
        const event = { headers: { 'x-forwarded-for': 'invalid-ip' } };

        await expect(isolatedService.detectLocation(event as any)).rejects.toThrow();
      });
    });
  });

  describe('Location data completeness', () => {
    it('should handle missing optional fields', async () => {
      const mockCity = jest.fn().mockReturnValue({
        city: { names: { en: 'Madrid' } },
        subdivisions: null,
        country: { names: { en: 'Spain' }, isoCode: 'ES' },
        postal: null,
        location: { latitude: 40.4168, longitude: -3.7038, accuracyRadius: null, timeZone: null },
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });

      const event = { headers: { 'x-forwarded-for': '88.26.123.45' } };
      const result = await service.detectLocation(event as any);

      expect(result.city).toBe('Madrid');
      expect(result.region).toBeNull();
      expect(result.regionCode).toBeNull();
      expect(result.postalCode).toBeNull();
      expect(result.accuracyRadius).toBeNull();
      expect(result.timezone).toBeNull();
    });

    it('should handle all fields present', async () => {
      const mockCity = jest.fn().mockReturnValue({
        city: { names: { en: 'Madrid' } },
        subdivisions: [{ names: { en: 'Madrid' }, isoCode: 'MD' }],
        country: { names: { en: 'Spain' }, isoCode: 'ES' },
        postal: { code: '28001' },
        location: { latitude: 40.4168, longitude: -3.7038, accuracyRadius: 10, timeZone: 'Europe/Madrid' },
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });

      const event = { headers: { 'x-forwarded-for': '88.26.123.45' } };
      const result = await service.detectLocation(event as any);

      expect(result.city).toBe('Madrid');
      expect(result.region).toBe('Madrid');
      expect(result.regionCode).toBe('MD');
      expect(result.country).toBe('Spain');
      expect(result.countryCode).toBe('ES');
      expect(result.postalCode).toBe('28001');
      expect(result.coords).toBeDefined();
      expect(result.accuracyRadius).toBe(10);
      expect(result.timezone).toBe('Europe/Madrid');
    });
  });
});

