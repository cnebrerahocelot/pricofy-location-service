import { handler } from '../../handlers/geocode-by-postal';
import * as fs from 'fs';
jest.mock('fs');
beforeAll(() => {
  (fs.readFileSync as jest.Mock).mockReturnValue(JSON.stringify([{ cp: '28001', municipio: 'Madrid', lat: 40.4168, lon: -3.7038 }]));
});

describe('geocode-by-postal handler', () => {
  const createMockEvent = (body: any) => ({ body: JSON.stringify(body) });

  it('should geocode postal code successfully', async () => {
    const event = createMockEvent({ postalCode: '28001', country: 'ES', municipio: 'Madrid' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200); // Adjust if not found
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.coords).toBeDefined();
  });

  it('should handle invalid postal code', async () => {
    const event = createMockEvent({ postalCode: 'invalid', country: 'ES' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
  });

  it('should reject missing postalCode', async () => {
    const event = createMockEvent({ country: 'ES' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
  });

  it('should find by exact CP', async () => {
    const event = createMockEvent({ postalCode: '28001', country: 'ES' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
  });

  // Add more tests for validation, errors
});
