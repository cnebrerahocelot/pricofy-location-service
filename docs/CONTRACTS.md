# API Contracts

**Service:** Pricofy Location Service  
**Version:** 2.0.0  
**Last Updated:** November 18, 2025

---

## Table of Contents

1. [Request/Response Formats](#requestresponse-formats)
2. [Error Responses](#error-responses)
3. [Data Types](#data-types)

---

## Request/Response Formats

### 1. Detect Location

**Endpoint:** `POST /detect-location` (via Lambda Invoke)

**Description:** Detects user location from IP address using MaxMind GeoLite2-City.

**Request:**
- No body required - IP extracted from Lambda event headers
- Headers: `x-forwarded-for`, `x-real-ip`, or `requestContext.sourceIp`

**Response (Success):**
```json
{
  "success": true,
  "location": {
    "ip": "192.168.1.1",
    "city": "Madrid",
    "region": "Community of Madrid",
    "regionCode": "MD",
    "country": "Spain",
    "countryCode": "ES",
    "postalCode": "28001",
    "coords": {
      "lat": 40.4168,
      "lon": -3.7038
    },
    "timezone": "Europe/Madrid",
    "accuracyRadius": 10
  }
}
```

**Response (Not Found):**
```json
{
  "success": false,
  "location": null,
  "error": "Location not found for this IP address"
}
```

**Response (Error):**
```json
{
  "error": "Internal server error",
  "details": "MaxMind database not available" // Only in dev environment
}
```

---

### 2. Geocode by Postal Code

**Endpoint:** `POST /geocode-by-postal` (via Lambda Invoke)

**Description:** Converts Spanish postal code or municipality name to geographic coordinates.

**Request:**
```json
{
  "postalCode": "28001"
}
```
OR
```json
{
  "municipio": "Madrid"
}
```

**Response (Success):**
```json
{
  "success": true,
  "coords": {
    "lat": 40.4168,
    "lon": -3.7038
  },
  "municipio": "Madrid",
  "provincia": "Madrid",
  "postalCode": "28001",
  "source": "postal_code" // or "municipio"
}
```

**Response (Not Found):**
```json
{
  "success": false,
  "error": "Postal code or municipio not found",
  "hint": "Please provide a valid Spanish postal code (e.g., \"28001\") or municipality name (e.g., \"Madrid\")"
}
```

**Response (Invalid Input):**
```json
{
  "success": false,
  "error": "Invalid postal code format: 123. Expected 5 digits."
}
```

---

### 3. Reverse Geocode

**Endpoint:** `POST /reverse-geocode` (via Lambda Invoke)

**Description:** Finds nearest Spanish postal code from GPS coordinates using Haversine distance.

**Request:**
```json
{
  "lat": 40.4168,
  "lon": -3.7038
}
```

**Response (Success):**
```json
{
  "success": true,
  "city": "Madrid",
  "postalCode": "28001",
  "provincia": "Madrid",
  "country": "España",
  "coords": {
    "lat": 40.4168,
    "lon": -3.7038
  },
  "distance": 0.5 // km to nearest postal code
}
```

**Response (Invalid Coordinates):**
```json
{
  "success": false,
  "error": "lat and lon are required"
}
```
OR
```json
{
  "success": false,
  "error": "Invalid coordinates"
}
```

---

## Error Responses

### Error Response Format

All error responses follow this structure:

```json
{
  "success": false,
  "error": "Error message",
  "details": "Additional details (only in dev environment)"
}
```

### HTTP Status Codes

| Status Code | Meaning | Example |
|-------------|---------|---------|
| 200 | Success (with success: true/false) | Location found or not found |
| 400 | Bad Request | Invalid coordinates, missing required fields |
| 404 | Not Found | Postal code not found |
| 500 | Internal Server Error | Provider unavailable, database error |

### Error Types

| Error Type | Status Code | Description |
|------------|-------------|-------------|
| `ProviderUnavailableError` | 500 | MaxMind database not available |
| `InvalidCoordinatesError` | 400 | Invalid lat/lon values |
| `PostalCodeNotFoundError` | 404 | Postal code or municipio not found |
| `LocationError` | 500 | Generic location service error |

---

## Data Types

### LocationData

```typescript
interface LocationData {
  ip: string;
  city: string | null;
  region: string | null;
  regionCode: string | null;
  country: string | null;
  countryCode: string | null;
  postalCode: string | null;
  coords: {
    lat: number;
    lon: number;
  } | null;
  timezone: string | null;
  accuracyRadius: number | null; // km
}
```

### GeocodingResult

```typescript
interface GeocodingResult {
  success: boolean;
  coords: {
    lat: number;
    lon: number;
  };
  municipio: string;
  provincia: string;
  postalCode: string;
  source: 'postal_code' | 'municipio';
}
```

### ReverseGeocodingResult

```typescript
interface ReverseGeocodingResult {
  success: boolean;
  city: string;
  postalCode: string;
  provincia: string;
  country: string;
  coords: {
    lat: number;
    lon: number;
  };
  distance: number; // km
}
```

### LambdaEvent

```typescript
interface LambdaEvent {
  body?: string | any;
  headers?: Record<string, string>;
  requestContext?: {
    http?: {
      sourceIp?: string;
    };
    identity?: {
      sourceIp?: string;
    };
  };
}
```

### LambdaResponse

```typescript
interface LambdaResponse {
  statusCode: number;
  headers?: Record<string, string>;
  body: string; // JSON stringified
}
```

---

## Validation Rules

### Postal Code

- **Format:** 5 digits (e.g., "28001", "08001")
- **Regex:** `/^\d{5}$/`
- **Required:** Either `postalCode` or `municipio` must be provided

### Coordinates

- **Latitude Range:** -90 to 90
- **Longitude Range:** -180 to 180
- **Required:** Both `lat` and `lon` must be provided
- **Type:** Number (not string)

### Municipality

- **Format:** String (case-insensitive)
- **Required:** Either `postalCode` or `municipio` must be provided

---

## Examples

### Example 1: Detect Location from IP

**Request:**
```bash
# Lambda invoke (no body needed)
aws lambda invoke \
  --function-name pricofy-location-detect-dev \
  --payload '{"headers": {"x-forwarded-for": "192.168.1.1"}}' \
  response.json
```

**Response:**
```json
{
  "statusCode": 200,
  "headers": {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*"
  },
  "body": "{\"success\":true,\"location\":{\"ip\":\"192.168.1.1\",\"city\":\"Madrid\",...}}"
}
```

### Example 2: Geocode Postal Code

**Request:**
```json
{
  "postalCode": "28001"
}
```

**Response:**
```json
{
  "success": true,
  "coords": {
    "lat": 40.4168,
    "lon": -3.7038
  },
  "municipio": "Madrid",
  "provincia": "Madrid",
  "postalCode": "28001",
  "source": "postal_code"
}
```

### Example 3: Reverse Geocode

**Request:**
```json
{
  "lat": 40.4168,
  "lon": -3.7038
}
```

**Response:**
```json
{
  "success": true,
  "city": "Madrid",
  "postalCode": "28001",
  "provincia": "Madrid",
  "country": "España",
  "coords": {
    "lat": 40.4168,
    "lon": -3.7038
  },
  "distance": 0.5
}
```

---

**Last Updated:** November 18, 2025  
**Maintainer:** Carlos Nebrera

