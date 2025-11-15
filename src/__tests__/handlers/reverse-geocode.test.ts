import { handler } from '../../handlers/reverse-geocode';
import axios from 'axios';
import * as fs from 'fs';

jest.mock('axios');
jest.mock('fs');

beforeAll(() => {
  (fs.readFileSync as jest.Mock).mockReturnValue(JSON.stringify([{ postal_code: '28001', lat: 40.4168, lon: -3.7038 }]));
});

describe('reverse-geocode handler', () => {
  const mockedAxios = axios as jest.Mocked<typeof axios>;

  it('should reverse geocode successfully', async () => {
    mockedAxios.get.mockResolvedValue({ data: [{ lat: '40.4168', lon: '-3.7038', address: { postcode: '28001' }, display_name: 'Madrid' }] });
    const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
  });

  it('should handle API errors', async () => {
    mockedAxios.get.mockRejectedValue(new Error('API error'));
    const event = { body: JSON.stringify({ lat: 40.4168, lon: -3.7038 }) };
    const response = await handler(event as any);
    expect(response.statusCode).toBe(500);
  });

  it('should handle no results', async () => {
    mockedAxios.get.mockResolvedValue({ data: [] });
    const response = await handler({ body: JSON.stringify({ lat: 0, lon: 0 }) } as any);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).success).toBe(false);
  });

  // Add error, validation tests
});
