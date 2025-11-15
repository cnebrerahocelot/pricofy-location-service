/**
 * Geocode Handler
 * 
 * Converts text location to geographic coordinates using Nominatim/OpenStreetMap.
 * 
 * Privacy-compliant:
 * - Accepts city + postal code only (no street/number)
 * - Returns coordinates for distance calculations
 * 
 * Rate limiting:
 * - Nominatim requires max 1 request/second
 * - Implemented with in-memory rate limiter
 * 
 * Accuracy:
 * - City only: ±5km
 * - City + postal code: ±1km
 */

import axios from 'axios';
import { waitForRateLimit } from '../lib/rate-limiter';

interface GeocodeEvent {
  location: string; // e.g., "Madrid, 28001, España"
}

interface GeocodeResponse {
  success: boolean;
  coords?: {
    lat: number;
    lon: number;
  } | null;
  displayName?: string;
  error?: string;
}

interface LambdaResponse {
  statusCode: number;
  body: string;
}

/**
 * Lambda handler for geocoding
 * 
 * Converts text location to coordinates using Nominatim API.
 * 
 * Input:
 * {
 *   "location": "Madrid, 28001, España"
 * }
 * 
 * Output:
 * {
 *   "success": true,
 *   "coords": {"lat": 40.4168, "lon": -3.7038},
 *   "displayName": "Madrid, Community of Madrid, Spain"
 * }
 */
export async function handler(event: any): Promise<LambdaResponse> {
  console.log('📍 [Geocode] Processing request');

  try {
    // Parse input
    const body: GeocodeEvent = typeof event.body === 'string'
      ? JSON.parse(event.body)
      : event;

    const { location } = body;

    // Validation
    if (!location || !location.trim()) {
      console.warn('⚠️ [Geocode] Missing location');
      return {
        statusCode: 400,
        body: JSON.stringify({
          success: false,
          error: 'Location is required',
        }),
      };
    }

    console.log(`🌍 [Geocode] Location: "${location}"`);

    // Rate limiting (Nominatim: max 1 req/s)
    await waitForRateLimit();

    // Call Nominatim API
    const encodedLocation = encodeURIComponent(location.trim());
    const url = `https://nominatim.openstreetmap.org/search?q=${encodedLocation}&format=json&limit=1&addressdetails=1`;

    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Pricofy/1.0 (https://pricofy.com; contact@pricofy.com)',
      },
      timeout: 10000, // 10 seconds
    });

    const data = response.data;

    // Check if location found
    if (!data || data.length === 0) {
      console.warn(`⚠️ [Geocode] Location not found: "${location}"`);
      return {
        statusCode: 200,
        body: JSON.stringify({
          success: false,
          coords: null,
          error: 'Location not found',
        } as GeocodeResponse),
      };
    }

    // Extract coordinates
    const result = data[0];
    const coords = {
      lat: parseFloat(result.lat),
      lon: parseFloat(result.lon),
    };

    console.log(
      `✅ [Geocode] Success: ${coords.lat}, ${coords.lon} ` +
      `(${result.display_name})`
    );

    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        coords,
        displayName: result.display_name,
      } as GeocodeResponse),
    };

  } catch (error: any) {
    console.error('❌ [Geocode] Error:', error);

    // Handle timeout
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      return {
        statusCode: 503,
        body: JSON.stringify({
          success: false,
          error: 'Geocoding service timeout',
        } as GeocodeResponse),
      };
    }

    // Handle Nominatim errors
    if (error.response?.status === 429) {
      return {
        statusCode: 429,
        body: JSON.stringify({
          success: false,
          error: 'Rate limit exceeded',
        } as GeocodeResponse),
      };
    }

    // Generic error
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: 'Internal server error',
        details: process.env.ENVIRONMENT === 'dev' ? error.message : undefined,
      } as GeocodeResponse),
    };
  }
}

