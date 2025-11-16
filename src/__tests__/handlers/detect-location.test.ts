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
    delete require.cache[require.resolve('../../handlers/detect-location')];
    handler = require('../../handlers/detect-location').handler;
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
      const isolatedHandler = require('../../handlers/detect-location').handler;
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
      const isolatedHandler = require('../../handlers/detect-location').handler;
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
      const isolatedHandler = require('../../handlers/detect-location').handler;
      const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
      const response = await isolatedHandler(event as any);
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.location).toBeNull();
    });
  });
});
