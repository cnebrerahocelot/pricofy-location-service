import * as cors from '../../lib/cors'; // Import all
import { getJsonHeaders } from '../../lib/cors';

describe('CORS helper', () => {
  it('should add CORS headers to response', () => {
    const response = { statusCode: 200, body: '{}' };
    const updated = cors.addCorsHeaders(response);
    expect(updated.headers).toEqual({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type,X-Api-Key',
      'Access-Control-Allow-Methods': 'OPTIONS,POST,GET',
    });
  });

  it('should handle OPTIONS request', () => {
    const response = cors.addCorsHeaders({ statusCode: 200, body: '' }, true);
    expect(response.statusCode).toBe(204);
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
