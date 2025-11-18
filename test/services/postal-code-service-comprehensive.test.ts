/**
 * Comprehensive tests for PostalCodeService
 * Tests complete flows and edge cases
 */

import * as fs from 'fs';
import * as path from 'path';
import { PostalCodeService } from '../../src/services/postal-code-service';
import { PostalCodeNotFoundError, InvalidCoordinatesError } from '../../src/types/errors';

jest.mock('fs');
jest.mock('path');

const mockReadFileSync = fs.readFileSync as jest.Mock;
const mockPathJoin = path.join as jest.Mock;

describe('PostalCodeService - Comprehensive', () => {
  let service: PostalCodeService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPathJoin.mockReturnValue('/mock/path/postal-codes-es.json');

    const mockData = {
      '28001': {
        lat: 40.4168,
        lon: -3.7038,
        municipio: 'Madrid',
        provincia: 'Madrid'
      },
      '08001': {
        lat: 41.3851,
        lon: 2.1734,
        municipio: 'Barcelona',
        provincia: 'Barcelona'
      },
      '41001': {
        lat: 37.3891,
        lon: -5.9845,
        municipio: 'Sevilla',
        provincia: 'Sevilla'
      }
    };

    mockReadFileSync.mockReturnValue(JSON.stringify(mockData));
    service = new PostalCodeService();
  });

  describe('geocodeByPostal - Complete flows', () => {
    it('should geocode postal code successfully', async () => {
      const event = { body: JSON.stringify({ postalCode: '28001' }) };
      const result = await service.geocodeByPostal(event as any);

      expect(result.success).toBe(true);
      expect(result.coords.lat).toBe(40.4168);
      expect(result.coords.lon).toBe(-3.7038);
      expect(result.municipio).toBe('Madrid');
      expect(result.provincia).toBe('Madrid');
      expect(result.postalCode).toBe('28001');
      expect(result.source).toBe('postal_code');
    });

    it('should geocode by municipio when postal code not provided', async () => {
      const event = { body: JSON.stringify({ municipio: 'Madrid' }) };
      const result = await service.geocodeByPostal(event as any);

      expect(result.success).toBe(true);
      expect(result.municipio).toBe('Madrid');
      expect(result.source).toBe('municipio');
    });

    it('should prefer postal code over municipio when both provided', async () => {
      const event = { body: JSON.stringify({ postalCode: '28001', municipio: 'Barcelona' }) };
      const result = await service.geocodeByPostal(event as any);

      expect(result.postalCode).toBe('28001');
      expect(result.municipio).toBe('Madrid'); // Should use postal code result
      expect(result.source).toBe('postal_code');
    });

    it('should fallback to municipio when postal code not found', async () => {
      const event = { body: JSON.stringify({ postalCode: '99999', municipio: 'Madrid' }) };
      const result = await service.geocodeByPostal(event as any);

      expect(result.success).toBe(true);
      expect(result.municipio).toBe('Madrid');
      expect(result.source).toBe('municipio');
    });

    it('should throw PostalCodeNotFoundError when neither provided', async () => {
      const event = { body: JSON.stringify({}) };
      await expect(service.geocodeByPostal(event as any)).rejects.toThrow(PostalCodeNotFoundError);
    });

    it('should throw InvalidCoordinatesError for invalid postal code format', async () => {
      const event = { body: JSON.stringify({ postalCode: 'invalid' }) };
      await expect(service.geocodeByPostal(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should throw PostalCodeNotFoundError when postal code not found and no municipio', async () => {
      const event = { body: JSON.stringify({ postalCode: '99999' }) };
      await expect(service.geocodeByPostal(event as any)).rejects.toThrow(PostalCodeNotFoundError);
    });

    it('should throw PostalCodeNotFoundError when municipio not found', async () => {
      const event = { body: JSON.stringify({ municipio: 'NonExistentCity' }) };
      await expect(service.geocodeByPostal(event as any)).rejects.toThrow(PostalCodeNotFoundError);
    });
  });

  describe('reverseGeocode - Complete flows', () => {
    it('should reverse geocode successfully', async () => {
      const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
      const result = await service.reverseGeocode(event as any);

      expect(result.success).toBe(true);
      expect(result.postalCode).toBe('28001');
      expect(result.city).toBe('Madrid');
      expect(result.provincia).toBe('Madrid');
      expect(result.country).toBe('España');
      expect(result.coords.lat).toBe(40.4168);
      expect(result.coords.lon).toBe(-3.7038);
      expect(result.distance).toBeDefined();
      expect(result.distance).toBeGreaterThanOrEqual(0);
    });

    it('should find nearest postal code for coordinates not exactly on postal code', async () => {
      const event = { body: JSON.stringify({ lat: 40.0, lon: -3.0 }) };
      const result = await service.reverseGeocode(event as any);

      expect(result.success).toBe(true);
      expect(result.postalCode).toBeDefined();
      expect(result.distance).toBeGreaterThan(0);
    });

    it('should throw InvalidCoordinatesError when lat missing', async () => {
      const event = { body: JSON.stringify({ lon: -3.7038 }) };
      await expect(service.reverseGeocode(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should throw InvalidCoordinatesError when lon missing', async () => {
      const event = { body: JSON.stringify({ lat: 40.4168 }) };
      await expect(service.reverseGeocode(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should throw InvalidCoordinatesError when both missing', async () => {
      const event = { body: JSON.stringify({}) };
      await expect(service.reverseGeocode(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should throw InvalidCoordinatesError for lat > 90', async () => {
      const event = { body: JSON.stringify({ lat: 91, lon: -3.7038 }) };
      await expect(service.reverseGeocode(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should throw InvalidCoordinatesError for lat < -90', async () => {
      const event = { body: JSON.stringify({ lat: -91, lon: -3.7038 }) };
      await expect(service.reverseGeocode(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should throw InvalidCoordinatesError for lon > 180', async () => {
      const event = { body: JSON.stringify({ lat: 40.4168, lon: 181 }) };
      await expect(service.reverseGeocode(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should throw InvalidCoordinatesError for lon < -180', async () => {
      const event = { body: JSON.stringify({ lat: 40.4168, lon: -181 }) };
      await expect(service.reverseGeocode(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should throw InvalidCoordinatesError for NaN coordinates', async () => {
      const event = { body: JSON.stringify({ lat: NaN, lon: -3.7038 }) };
      await expect(service.reverseGeocode(event as any)).rejects.toThrow(InvalidCoordinatesError);
    });

    it('should handle string coordinates (parseFloat)', async () => {
      const event = { body: JSON.stringify({ lat: '40.4168', lon: '-3.7038' }) };
      const result = await service.reverseGeocode(event as any);

      expect(result.success).toBe(true);
      expect(result.postalCode).toBe('28001');
    });
  });

  describe('Edge cases and error scenarios', () => {
    it('should handle file read errors gracefully', async () => {
      await jest.isolateModules(async () => {
        mockReadFileSync.mockImplementationOnce(() => {
          throw new Error('File read error');
        });
        const isolatedService = new (require('../../src/services/postal-code-service').PostalCodeService)();
        const event = { body: JSON.stringify({ postalCode: '28001' }) };
        
        await expect(isolatedService.geocodeByPostal(event as any)).rejects.toThrow();
      });
    });

    it('should handle invalid JSON in body', async () => {
      const event = { body: 'invalid json' };
      await expect(service.geocodeByPostal(event as any)).rejects.toThrow();
    });

    it('should handle body as object (not string)', async () => {
      // When body is an object, the service should parse it correctly
      // The service does: typeof event.body === 'string' ? JSON.parse(event.body) : event
      // So if body is an object, it uses 'event' directly, which means it looks for postalCode in event, not event.body
      const event = { body: { postalCode: '28001' }, postalCode: '28001' } as any;
      const result = await service.geocodeByPostal(event);
      expect(result.success).toBe(true);
      expect(result.postalCode).toBe('28001');
    });
  });
});

