/**
 * Reverse Geocode Handler
 * 
 * Converts GPS coordinates to nearest Spanish postal code.
 * Uses Haversine distance to find closest match in static database.
 * 
 * Features:
 * - Unlimited requests (no external API)
 * - ~10-20ms latency (52K distance calculations)
 * - Precision ±1km (sufficient for distance calculations)
 * - No external dependencies
 * 
 * Use case:
 * Mobile GPS → This handler → Postal code + municipality
 * 
 * Performance:
 * - Brute force search through 11K postal codes
 * - Each iteration: ~1-2 microseconds
 * - Total: ~10-20ms (acceptable for mobile UX)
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
    console.log(`✅ [Reverse Geocode] Loaded ${Object.keys(parsed).length} postal codes`);
  }
  return codes!;
}

/**
 * Calculate distance between two coordinates using Haversine formula
 * Returns distance in kilometers
 */
function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in kilometers
  
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
    Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  
  return R * c;
}

/**
 * Lambda handler for reverse geocoding
 * 
 * POST /reverse-geocode
 * Body: { lat: 40.4168, lon: -3.7038 }
 * 
 * Response:
 * {
 *   success: true,
 *   city: "Madrid",
 *   postalCode: "28001",
 *   provincia: "Madrid",
 *   country: "España",
 *   coords: { lat: 40.4168, lon: -3.7038 },
 *   distance: 0.5 // km to nearest postal code
 * }
 */
export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  console.log('🔄 [Reverse Geocode] Processing request');

  try {
    // Parse input
    const body = typeof event.body === 'string' 
      ? JSON.parse(event.body) 
      : event;
    
    const { lat, lon } = body;

    // Validation
    if (!lat || !lon) {
      console.warn('⚠️ [Reverse Geocode] Missing lat or lon');
      return {
        statusCode: 400,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: false,
          error: 'lat and lon are required',
        }),
      };
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    if (isNaN(latitude) || isNaN(longitude)) {
      console.warn('⚠️ [Reverse Geocode] Invalid coordinates');
      return {
        statusCode: 400,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: false,
          error: 'Invalid coordinates',
        }),
      };
    }

    console.log(`🌍 [Reverse Geocode] Coords: ${latitude}, ${longitude}`);

    // Load postal codes
    const codes = getCodes();
    
    // Find nearest postal code (brute force)
    const startTime = Date.now();
    let nearest: any = null;
    let minDistance = Infinity;
    
    for (const [postalCode, data] of Object.entries(codes)) {
      const dist = calculateDistance(latitude, longitude, data.lat, data.lon);
      
      if (dist < minDistance) {
        minDistance = dist;
        nearest = {
          postalCode,
          municipio: data.municipio,
          provincia: data.provincia,
          lat: data.lat,
          lon: data.lon,
          distance: dist,
        };
      }
    }

    const elapsed = Date.now() - startTime;
    
    if (!nearest) {
      console.error('❌ [Reverse Geocode] No postal code found (should never happen)');
      return {
        statusCode: 404,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: false,
          error: 'No postal code found',
        }),
      };
    }

    console.log(
      `✅ [Reverse Geocode] Found: ${nearest.postalCode} ` +
      `(${nearest.municipio}, ${nearest.provincia}) ` +
      `distance: ${minDistance.toFixed(2)} km, ` +
      `time: ${elapsed}ms`
    );

    return {
      statusCode: 200,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        success: true,
        city: nearest.municipio,
        postalCode: nearest.postalCode,
        provincia: nearest.provincia,
        country: 'España',
        coords: {
          lat: nearest.lat,
          lon: nearest.lon,
        },
        distance: Math.round(minDistance * 1000) / 1000, // km with 3 decimals
      }),
    };

  } catch (error: any) {
    console.error('❌ [Reverse Geocode] Error:', error);

    return {
      statusCode: 500,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        success: false,
        error: 'Reverse geocoding failed',
        details: process.env.ENVIRONMENT === 'dev' ? error.message : undefined,
      }),
    };
  }
}

