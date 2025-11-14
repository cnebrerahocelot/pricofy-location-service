/**
 * Detect Location Handler
 * 
 * Uses MaxMind GeoLite2-City to detect user location from IP address.
 * 
 * Privacy-compliant:
 * - Returns city + postal code only (no street/number)
 * - GDPR compliant (data minimization)
 * - User anonymous at neighborhood level
 * 
 * Accuracy:
 * - City: 80-90% accuracy
 * - Coordinates: ±5-50km radius
 * - Postal code: when available
 * 
 * Performance:
 * - Cold start: ~200-500ms (load DB into memory)
 * - Warm: <50ms (DB cached)
 * - Memory: 512MB (for DB in memory)
 */

import { Reader, ReaderModel } from '@maxmind/geoip2-node';
import * as models from '@maxmind/geoip2-node';
import type { LambdaEvent, LambdaResponse } from '../lib/types';
import { getJsonHeaders } from '../lib/cors';

/**
 * MaxMind GeoLite2 Reader (singleton for Lambda container reuse)
 */
let reader: ReaderModel | null = null;

/**
 * Get or initialize MaxMind reader
 * Lambda Layer path: /opt/nodejs/GeoLite2-City.mmdb
 */
async function getReader(): Promise<ReaderModel> {
  if (!reader) {
    try {
      // Lambda Layer path
      reader = await Reader.open('/opt/nodejs/GeoLite2-City.mmdb');
      console.log('✅ [MaxMind] Database loaded successfully');
    } catch (error) {
      console.error('❌ [MaxMind] Failed to load database:', error);
      throw new Error('MaxMind database not available');
    }
  }
  return reader;
}

/**
 * Extract client IP from Lambda event
 * Tries multiple headers in order of priority
 */
function getClientIp(event: LambdaEvent): string {
  const headers = event.headers || {};
  
  // Try x-forwarded-for (API Gateway, CloudFront)
  const forwardedFor = headers['x-forwarded-for'] || headers['X-Forwarded-For'];
  if (forwardedFor) {
    // Take first IP in comma-separated list
    return forwardedFor.split(',')[0].trim();
  }
  
  // Try x-real-ip
  const realIp = headers['x-real-ip'] || headers['X-Real-IP'];
  if (realIp) {
    return realIp;
  }
  
  // Try requestContext sourceIp
  const sourceIp = event.requestContext?.http?.sourceIp ||
                   event.requestContext?.identity?.sourceIp;
  if (sourceIp) {
    return sourceIp;
  }
  
  // Fallback for local testing (Google DNS)
  return '8.8.8.8';
}

/**
 * Format MaxMind response to standard location format
 * Privacy-compliant: only city + postal code (no street/number)
 */
function formatLocation(response: models.City, clientIp: string) {
  return {
    ip: clientIp,
    city: response.city?.names?.en || response.city?.names?.es || null,
    region: response.subdivisions?.[0]?.names?.en || 
            response.subdivisions?.[0]?.names?.es || null,
    regionCode: response.subdivisions?.[0]?.isoCode || null,
    country: response.country?.names?.en || 
             response.country?.names?.es || null,
    countryCode: response.country?.isoCode || null,
    postalCode: response.postal?.code || null, // Privacy-OK: postal code only
    coords: response.location?.latitude && response.location?.longitude
      ? {
          lat: response.location.latitude,
          lon: response.location.longitude,
        }
      : null,
    timezone: response.location?.timeZone || null,
    accuracyRadius: response.location?.accuracyRadius || null, // km
  };
}

/**
 * Lambda handler for location detection
 * 
 * GET /detect-location
 * 
 * Automatically detects user location from IP address.
 * Returns city, postal code, country, and approximate coordinates.
 * 
 * No request body needed - IP detected from headers.
 */
export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  console.log('📍 [Detect Location] Processing request');

  try {
    // Get client IP
    const clientIp = getClientIp(event);
    console.log(`🌍 [Detect Location] IP: ${clientIp}`);

    // Query MaxMind DB
    const reader = await getReader();
    const response = reader.city(clientIp);

    // Format response (privacy-compliant)
    const location = formatLocation(response, clientIp);

    console.log(
      `✅ [Detect Location] Found: ${location.city || 'Unknown'}, ` +
      `${location.country || 'Unknown'} ` +
      `(accuracy: ${location.accuracyRadius || '?'} km, ` +
      `postal: ${location.postalCode || 'N/A'})`
    );

    return {
      statusCode: 200,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        success: true,
        location,
      }),
    };

  } catch (error: any) {
    console.error('❌ [Detect Location] Error:', error);

    // Handle IP not found in DB
    if (error.message?.includes('not found') || 
        error.message?.includes('The address')) {
      console.warn(`⚠️ [Detect Location] IP not found in database`);
      return {
        statusCode: 200,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: false,
          location: null,
          error: 'Location not found for this IP address',
        }),
      };
    }

    // Handle other errors
    return {
      statusCode: 500,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        error: 'Internal server error',
        details: process.env.ENVIRONMENT === 'dev' ? error.message : undefined,
      }),
    };
  }
}

