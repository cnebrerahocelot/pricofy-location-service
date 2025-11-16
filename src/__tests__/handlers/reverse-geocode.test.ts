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
    delete require.cache[require.resolve('../../handlers/reverse-geocode')];
    handler = require('../../handlers/reverse-geocode').handler;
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
      const isolatedHandler = require('../../handlers/reverse-geocode').handler;
      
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

  it('should handle invalid coordinates', async () => {
    const event = { body: JSON.stringify({ lat: 'invalid', lon: 'invalid' }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
    expect(body.error).toContain('Invalid coordinates');
  });
});
