import { handler } from '../../handlers/detect-location';
const geoip2 = require('@maxmind/geoip2-node');
jest.mock('@maxmind/geoip2-node');
import { Reader } from '@maxmind/geoip2-node';

beforeEach(() => {
  jest.clearAllMocks();
});

describe('detect-location handler', () => {
  beforeEach(() => {
    Reader.mockClear();
    Reader.prototype.city = jest.fn();
  });

  const createMockEvent = (headers: any) => ({
    headers,
  });

  it('should detect location successfully', async () => {
    (Reader.open as jest.Mock).mockResolvedValue({
      city: jest.fn().mockReturnValue({
        city: { names: { en: 'Madrid' } },
        subdivisions: [{ names: { en: 'Madrid' }, isoCode: 'MD' }],
        country: { names: { en: 'Spain' }, isoCode: 'ES' },
        postal: { code: '28001' },
        location: { latitude: 40.4168, longitude: -3.7038, accuracyRadius: 10, timeZone: 'Europe/Madrid' },
      }),
    });

    const event = { headers: { 'x-forwarded-for': '88.26.123.45' } };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.location.city).toBe('Madrid');
  });

  it('should handle missing IP', async () => {
    const event = createMockEvent({});
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
  });

  it('should handle MaxMind errors', async () => {
    (Reader.open as jest.Mock).mockResolvedValue({
      city: jest.fn().mockImplementation(() => { throw new Error('DB error'); }),
    });
    const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(500);
  });

  it('should handle invalid IP format', async () => {
    const event = createMockEvent({ 'x-forwarded-for': 'invalid-ip' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
  });

  it('should handle no location found', async () => {
    jest.spyOn(Reader.prototype, 'city').mockReturnValue({});
    const event = createMockEvent({ 'x-forwarded-for': '88.26.123.45' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.location).toBeNull();
  });
});
