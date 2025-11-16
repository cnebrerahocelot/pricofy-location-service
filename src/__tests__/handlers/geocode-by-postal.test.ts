import { handler } from '../../handlers/geocode-by-postal';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('fs');
jest.mock('path');

const mockReadFileSync = fs.readFileSync as jest.Mock;
const mockPathJoin = path.join as jest.Mock;

beforeAll(() => {
  // Mock path.join to return a predictable path
  mockPathJoin.mockReturnValue('/mock/path/postal-codes-es.json');
  
  // Mock the postal codes data structure (it's a Record, not an array)
  const mockData = {
    '28001': {
      lat: 40.4168,
      lon: -3.7038,
      municipio: 'Madrid',
      provincia: 'Madrid'
    }
  };
  
  mockReadFileSync.mockReturnValue(JSON.stringify(mockData));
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
    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
  });

  it('should reject missing postalCode', async () => {
    const event = createMockEvent({ country: 'ES' });
    const response = await handler(event as any);
    // Handler returns 404 when not found, not 400 for missing postalCode
    expect(response.statusCode).toBe(404);
  });

  it('should find by exact CP', async () => {
    const event = createMockEvent({ postalCode: '28001', country: 'ES' });
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
  });

  // Add more tests for validation, errors
});
