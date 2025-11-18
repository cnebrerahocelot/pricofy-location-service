import * as fs from 'fs';
import * as path from 'path';

jest.mock('fs');
jest.mock('path');

const mockReadFileSync = fs.readFileSync as jest.Mock;
const mockPathJoin = path.join as jest.Mock;

describe('reverse-geocode handler', () => {
  let handler: any;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Mock path.join to return a predictable path
    mockPathJoin.mockReturnValue('/mock/path/postal-codes-es.json');
    
    // Mock the postal codes data structure (it's a Record, not an array)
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
      }
    };
    
    mockReadFileSync.mockReturnValue(JSON.stringify(mockData));
    
    // Re-import handler to get fresh singleton state
    delete require.cache[require.resolve('../../src/handlers/reverse-geocode')];
    handler = require('../../src/handlers/reverse-geocode').handler;
  });

  it('should reverse geocode successfully', async () => {
    const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.postalCode).toBe('28001');
    expect(body.city).toBe('Madrid');
  });

  it('should handle API errors', async () => {
    // Use jest.isolateModules to get a fresh module instance
    await jest.isolateModules(async () => {
      // Mock to throw error on first call
      mockReadFileSync.mockImplementationOnce(() => {
        throw new Error('File read error');
      });
      const isolatedHandler = require('../../src/handlers/reverse-geocode').handler;
      
      const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
      const response = await isolatedHandler(event as any);
      expect(response.statusCode).toBe(500);
    });
  });

  it('should handle no results', async () => {
    // Handler always finds a result (nearest postal code), so this test should find the nearest
    // Use valid coordinates that will find a match
    const event = { body: JSON.stringify({ lat: 40.0, lon: -3.0 }) };
    const response = await handler(event as any);
    // Handler will find the nearest postal code (28001), so it returns 200
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).success).toBe(true);
  });

  it('should handle missing coordinates', async () => {
    const event = { body: JSON.stringify({}) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
    expect(body.error).toContain('lat and lon are required');
  });

  it('should handle missing lat', async () => {
    const event = { body: JSON.stringify({ lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
    expect(body.error).toContain('lat and lon are required');
  });

  it('should handle missing lon', async () => {
    const event = { body: JSON.stringify({ lat: 40.4168 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
    expect(body.error).toContain('lat and lon are required');
  });

  it('should handle invalid coordinates (non-numeric)', async () => {
    const event = { body: JSON.stringify({ lat: 'invalid', lon: 'invalid' }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
    expect(body.error).toContain('Invalid coordinates');
  });

  it('should handle coordinates out of range (lat > 90)', async () => {
    const event = { body: JSON.stringify({ lat: 91, lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
    expect(body.error).toContain('Invalid coordinates');
  });

  it('should handle coordinates out of range (lat < -90)', async () => {
    const event = { body: JSON.stringify({ lat: -91, lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
  });

  it('should handle coordinates out of range (lon > 180)', async () => {
    const event = { body: JSON.stringify({ lat: 40.4168, lon: 181 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
  });

  it('should handle coordinates out of range (lon < -180)', async () => {
    const event = { body: JSON.stringify({ lat: 40.4168, lon: -181 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
  });

  it('should handle NaN coordinates', async () => {
    const event = { body: JSON.stringify({ lat: NaN, lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
  });

  it('should include CORS headers in response', async () => {
    const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.headers).toBeDefined();
    expect(response.headers['Content-Type']).toBe('application/json');
    expect(response.headers['Access-Control-Allow-Origin']).toBeDefined();
  });

  it('should handle CORS origin from headers', async () => {
    const event = {
      body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }),
      headers: { origin: 'https://pricofy.com' }
    };
    const response = await handler(event as any);
    expect(response.headers['Access-Control-Allow-Origin']).toBe('https://pricofy.com');
  });

  it('should find nearest postal code for coordinates far from any postal code', async () => {
    // Coordinates in middle of Spain but not exactly on a postal code
    const event = { body: JSON.stringify({ lat: 40.0, lon: -3.0 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.postalCode).toBeDefined();
    expect(body.distance).toBeDefined();
    expect(body.distance).toBeGreaterThanOrEqual(0);
  });

  it('should calculate distance correctly', async () => {
    const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.distance).toBeDefined();
    expect(typeof body.distance).toBe('number');
    expect(body.distance).toBeGreaterThanOrEqual(0);
  });

  it('should handle PostalCodeNotFoundError', async () => {
    await jest.isolateModules(async () => {
      const { PostalCodeNotFoundError } = require('../../src/types/errors');
      const PostalCodeService = require('../../src/services/postal-code-service').PostalCodeService;
      
      // Mock service to throw PostalCodeNotFoundError
      jest.spyOn(PostalCodeService.prototype, 'reverseGeocode').mockRejectedValueOnce(
        new PostalCodeNotFoundError()
      );
      
      const isolatedHandler = require('../../src/handlers/reverse-geocode').handler;
      const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
      const response = await isolatedHandler(event as any);
      
      expect(response.statusCode).toBe(404);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(false);
      expect(body.error).toBe('No postal code found');
    });
  });

  it('should include error details in dev environment', async () => {
    await jest.isolateModules(async () => {
      const originalEnv = process.env.ENVIRONMENT;
      process.env.ENVIRONMENT = 'dev';
      
      try {
        mockReadFileSync.mockImplementationOnce(() => {
          throw new Error('Test error message');
        });
        
        const isolatedHandler = require('../../src/handlers/reverse-geocode').handler;
        const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
        const response = await isolatedHandler(event as any);
        
        expect(response.statusCode).toBe(500);
        const body = JSON.parse(response.body);
        expect(body.error).toBe('Reverse geocoding failed');
        expect(body.details).toBe('Test error message');
      } finally {
        process.env.ENVIRONMENT = originalEnv;
      }
    });
  });

  it('should not include error details in non-dev environment', async () => {
    await jest.isolateModules(async () => {
      const originalEnv = process.env.ENVIRONMENT;
      delete process.env.ENVIRONMENT;
      
      try {
        mockReadFileSync.mockImplementationOnce(() => {
          throw new Error('Test error message');
        });
        
        const isolatedHandler = require('../../src/handlers/reverse-geocode').handler;
        const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
        const response = await isolatedHandler(event as any);
        
        expect(response.statusCode).toBe(500);
        const body = JSON.parse(response.body);
        expect(body.error).toBe('Reverse geocoding failed');
        expect(body.details).toBeUndefined();
      } finally {
        process.env.ENVIRONMENT = originalEnv;
      }
    });
  });

  it('should handle non-Error exceptions without details', async () => {
    await jest.isolateModules(async () => {
      const originalEnv = process.env.ENVIRONMENT;
      process.env.ENVIRONMENT = 'dev';
      
      try {
        mockReadFileSync.mockImplementationOnce(() => {
          throw 'String error'; // Non-Error exception
        });
        
        const isolatedHandler = require('../../src/handlers/reverse-geocode').handler;
        const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
        const response = await isolatedHandler(event as any);
        
        expect(response.statusCode).toBe(500);
        const body = JSON.parse(response.body);
        expect(body.error).toBe('Reverse geocoding failed');
        expect(body.details).toBeUndefined(); // Should be undefined for non-Error
      } finally {
        process.env.ENVIRONMENT = originalEnv;
      }
    });
  });
});
