import { getJsonHeaders } from '../../src/utils/cors';

describe('CORS helper', () => {
  it('should add CORS headers to response', () => {
    const response = { statusCode: 200, body: '{}' };
    const headers = getJsonHeaders();
    expect(headers).toMatchObject({
      'Access-Control-Allow-Origin': 'http://localhost:3000',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Api-Key',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
  });

  it('should handle OPTIONS request', () => {
    const headers = getJsonHeaders('http://localhost:3000');
    expect(headers['Access-Control-Allow-Methods']).toContain('OPTIONS');
  });

  it('should return CORS headers for allowed origin', () => {
    const headers = getJsonHeaders('http://localhost:3000');
    expect(headers).toMatchObject({
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': 'http://localhost:3000',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Api-Key',
      'Access-Control-Allow-Credentials': 'true',
    });
  });

  it('should fallback to first allowed origin', () => {
    const headers = getJsonHeaders('unknown');
    expect(headers['Access-Control-Allow-Origin']).toBe('http://localhost:3000');
  });
});
