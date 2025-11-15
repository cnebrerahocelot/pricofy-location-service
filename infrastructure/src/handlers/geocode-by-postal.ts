/**
 * Geocode by Postal Code Handler
 * 
 * Converts Spanish postal code or municipality name to geographic coordinates.
 * Uses static database of 11K+ Spanish postal codes from GeoNames.
 * 
 * Features:
 * - Unlimited requests (no rate limit)
 * - <1ms latency (local JSON lookup)
 * - No external API dependencies
 * - Supports postal code (precise) or municipio (fallback)
 * 
 * Performance:
 * - Postal code lookup: O(1), <1ms
 * - Municipality search: O(n), ~5ms for 11K entries
 */

import type { LambdaEvent, LambdaResponse } from '../lib/types';
import { getJsonHeaders } from '../lib/cors';
import * as path from 'path';
import * as fs from 'fs';

interface PostalData {
  lat: number;
  lon: number;
  municipio: string;
  provincia: string;
}

// Load postal codes JSON (singleton for Lambda container reuse)
let codes: Record<string, PostalData> | null = null;

function getCodes(): Record<string, PostalData> {
  if (!codes) {
    const jsonPath = path.join(__dirname, '../data/postal-codes-es.json');
    const jsonContent = fs.readFileSync(jsonPath, 'utf-8');
    const parsed = JSON.parse(jsonContent) as Record<string, PostalData>;
    codes = parsed;
    console.log(`✅ [Geocode By Postal] Loaded ${Object.keys(parsed).length} postal codes`);
  }
  return codes!;
}

/**
 * Lambda handler for geocoding by postal code
 * 
 * POST /geocode-by-postal
 * Body: { postalCode: "28001" } OR { municipio: "Madrid" }
 * 
 * Response:
 * {
 *   success: true,
 *   coords: { lat: 40.4168, lon: -3.7038 },
 *   municipio: "Madrid",
 *   provincia: "Madrid",
 *   postalCode: "28001",
 *   source: "postal_code" | "municipio"
 * }
 */
export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  console.log('📍 [Geocode By Postal] Processing request');

  try {
    // Load postal codes
    const codes = getCodes();
    
    // Parse input
    const body = typeof event.body === 'string' 
      ? JSON.parse(event.body) 
      : event;
    
    const { postalCode, municipio } = body;

    console.log(`🔍 [Geocode By Postal] Lookup: CP="${postalCode || 'N/A'}", Municipio="${municipio || 'N/A'}"`);

    // Strategy 1: Try postal code first (most precise, O(1))
    if (postalCode && codes[postalCode]) {
      const data = codes[postalCode];
      
      console.log(
        `✅ [Geocode By Postal] Found by postal code: ` +
        `${data.municipio}, ${data.provincia} (${data.lat}, ${data.lon})`
      );

      return {
        statusCode: 200,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: true,
          coords: { lat: data.lat, lon: data.lon },
          municipio: data.municipio,
          provincia: data.provincia,
          postalCode,
          source: 'postal_code',
        }),
      };
    }

    // Strategy 2: Search by municipio (less precise, O(n))
    if (municipio) {
      const municipioLower = municipio.toLowerCase().trim();
      
      // Find first matching municipio
      const entry = Object.entries(codes).find(([_, data]) => 
        data.municipio.toLowerCase() === municipioLower
      );

      if (entry) {
        const [cp, data] = entry;
        
        console.log(
          `✅ [Geocode By Postal] Found by municipio: ` +
          `CP ${cp}, ${data.municipio}, ${data.provincia} (${data.lat}, ${data.lon})`
        );

        return {
          statusCode: 200,
          headers: getJsonHeaders(event.headers?.origin),
          body: JSON.stringify({
            success: true,
            coords: { lat: data.lat, lon: data.lon },
            municipio: data.municipio,
            provincia: data.provincia,
            postalCode: cp,
            source: 'municipio',
          }),
        };
      }
    }

    // Not found
    console.warn(`⚠️ [Geocode By Postal] Not found: CP="${postalCode}", Municipio="${municipio}"`);

    return {
      statusCode: 404,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        success: false,
        error: 'Postal code or municipio not found',
        hint: 'Please provide a valid Spanish postal code (e.g., "28001") or municipality name (e.g., "Madrid")',
      }),
    };

  } catch (error: any) {
    console.error('❌ [Geocode By Postal] Error:', error);

    return {
      statusCode: 500,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        success: false,
        error: 'Internal server error',
        details: process.env.ENVIRONMENT === 'dev' ? error.message : undefined,
      }),
    };
  }
}

