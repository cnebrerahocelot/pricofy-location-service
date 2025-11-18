import { Reader } from '@maxmind/geoip2-node';

jest.mock('@maxmind/geoip2-node', () => ({
  Reader: {
    open: jest.fn(),
  },
}));

const mockReaderOpen = Reader.open as jest.Mock;

describe('detect-location handler', () => {
  let handler: any;

  beforeEach(() => {
    jest.clearAllMocks();
    // Re-import handler to get fresh singleton state
    delete require.cache[require.resolve('../../src/handlers/detect-location')];
    handler = require('../../src/handlers/detect-location').handler;
  });

  const createMockEvent = (headers: any) => ({
    headers,
  });

  it('should detect location successfully', async () => {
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

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.location.city).toBe('Madrid');
  });

  it('should handle missing IP', async () => {
    // Handler uses fallback IP (8.8.8.8) when no IP is found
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
    
    const event = createMockEvent({});
    const response = await handler(event as any);
    // Handler uses fallback IP, so it will return 200 with location
    expect(response.statusCode).toBe(200);
  });

  it('should handle MaxMind errors', async () => {
    // Use jest.isolateModules to get a fresh module instance
    await jest.isolateModules(async () => {
      // Mock Reader.open to throw an error (not the city method)
      mockReaderOpen.mockRejectedValue(new Error('DB error'));
      const isolatedHandler = require('../../src/handlers/detect-location').handler;
      const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
      const response = await isolatedHandler(event as any);
      expect(response.statusCode).toBe(500);
    });
  });

  it('should handle invalid IP format', async () => {
    // Use jest.isolateModules to get a fresh module instance
    await jest.isolateModules(async () => {
      // Handler doesn't validate IP format, it just passes it to MaxMind
      // MaxMind will throw an error which gets caught
      const mockCity = jest.fn().mockImplementation(() => { 
        throw new Error('The address invalid-ip is not in the database'); 
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });
      const isolatedHandler = require('../../src/handlers/detect-location').handler;
      const event = createMockEvent({ 'x-forwarded-for': 'invalid-ip' });
      const response = await isolatedHandler(event as any);
      // Handler catches "not found" errors and returns 200 with location: null
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.location).toBeNull();
    });
  });

  it('should handle no location found', async () => {
    // Use jest.isolateModules to get a fresh module instance
    await jest.isolateModules(async () => {
      const mockCity = jest.fn().mockImplementation(() => { 
        throw new Error('The address 88.26.123.45 is not in the database'); 
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });
      const isolatedHandler = require('../../src/handlers/detect-location').handler;
      const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
      const response = await isolatedHandler(event as any);
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.location).toBeNull();
    });
  });

  it('should extract IP from x-real-ip header', async () => {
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

    const event = createMockEvent({ 'x-real-ip': '1.2.3.4' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.location.city).toBe('Barcelona');
  });

  it('should extract IP from requestContext.http.sourceIp', async () => {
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
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.location.city).toBe('Seville');
  });

  it('should extract IP from requestContext.identity.sourceIp', async () => {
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
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.location.city).toBe('Valencia');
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

    const event = createMockEvent({});
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    // Should use fallback IP (8.8.8.8) which resolves to Mountain View
    expect(body.location.city).toBe('Mountain View');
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

    const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45, 192.168.1.1, 10.0.0.1' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.location.ip).toBe('88.26.123.45'); // Should use first IP
  });

  it('should include CORS headers in response', async () => {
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

    const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
    const response = await handler(event as any);
    expect(response.headers).toBeDefined();
    expect(response.headers['Content-Type']).toBe('application/json');
    expect(response.headers['Access-Control-Allow-Origin']).toBeDefined();
  });

  it('should handle CORS origin from headers', async () => {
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

    const event = {
      headers: {
        'x-forwarded-for': '88.26.123.45',
        origin: 'https://pricofy.com'
      }
    };
    const response = await handler(event as any);
    expect(response.headers['Access-Control-Allow-Origin']).toBe('https://pricofy.com');
  });

  it('should handle LocationError with "not found" message', async () => {
    await jest.isolateModules(async () => {
      const { LocationError } = require('../../src/types/errors');
      
      // Create a LocationError with "not found" in message
      class TestLocationError extends LocationError {
        constructor() {
          super('IP address not found in database');
        }
      }
      
      // Mock the service to throw the error
      const mockCity = jest.fn().mockImplementation(() => {
        throw new TestLocationError();
      });
      mockReaderOpen.mockResolvedValue({
        city: mockCity,
      });
      
      const isolatedHandler = require('../../src/handlers/detect-location').handler;
      const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
      const response = await isolatedHandler(event as any);
      
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(false);
      expect(body.location).toBeNull();
      expect(body.error).toContain('not found');
    });
  });

  it('should include error details in dev environment', async () => {
    await jest.isolateModules(async () => {
      const originalEnv = process.env.ENVIRONMENT;
      process.env.ENVIRONMENT = 'dev';
      
      try {
        // Mock the service to throw a generic error
        const GeolocationService = require('../../src/services/geolocation-service').GeolocationService;
        jest.spyOn(GeolocationService.prototype, 'detectLocation').mockRejectedValueOnce(
          new Error('Test error message')
        );
        
        const isolatedHandler = require('../../src/handlers/detect-location').handler;
        const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
        const response = await isolatedHandler(event as any);
        
        expect(response.statusCode).toBe(500);
        const body = JSON.parse(response.body);
        expect(body.error).toBe('Internal server error');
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
        // Mock the service to throw a generic error
        const GeolocationService = require('../../src/services/geolocation-service').GeolocationService;
        jest.spyOn(GeolocationService.prototype, 'detectLocation').mockRejectedValueOnce(
          new Error('Test error message')
        );
        
        const isolatedHandler = require('../../src/handlers/detect-location').handler;
        const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
        const response = await isolatedHandler(event as any);
        
        expect(response.statusCode).toBe(500);
        const body = JSON.parse(response.body);
        expect(body.error).toBe('Internal server error');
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
        // Mock the service to throw a non-Error exception
        const GeolocationService = require('../../src/services/geolocation-service').GeolocationService;
        jest.spyOn(GeolocationService.prototype, 'detectLocation').mockRejectedValueOnce(
          'String error' // Non-Error exception
        );
        
        const isolatedHandler = require('../../src/handlers/detect-location').handler;
        const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
        const response = await isolatedHandler(event as any);
        
        expect(response.statusCode).toBe(500);
        const body = JSON.parse(response.body);
        expect(body.error).toBe('Internal server error');
        expect(body.details).toBeUndefined(); // Should be undefined for non-Error
      } finally {
        process.env.ENVIRONMENT = originalEnv;
      }
    });
  });
});
