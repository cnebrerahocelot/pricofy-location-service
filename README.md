# Pricofy Location Service

Location detection and geocoding microservice for Pricofy.

## Features

- **IP Geolocation**: MaxMind GeoLite2-City for IP → city/country/postal code detection
- **Static Geocoding**: Spanish postal codes database (11,150 entries) for unlimited geocoding
- **Reverse Geocoding**: Haversine search to find nearest postal code from GPS coordinates
- **Privacy-compliant**: Only city + postal code (no street/number)
- **Serverless**: AWS Lambda with static database
- **Private**: Not exposed publicly, only invoked by pricofy-api
- **Zero external APIs**: No Nominatim, no rate limits, no dependencies

## Architecture

```
pricofy-api (public) → Lambda Invoke → pricofy-location-service (private)
                ↑                              ↑
          [API Key]                    [IAM Role only]
```

## Handlers

### 1. detect-location

**Purpose:** Detect user location from IP address

**Input:** Automatic (IP from Lambda event headers)

**Output:**
```json
{
  "success": true,
  "location": {
    "city": "Madrid",
    "country": "Spain",
    "postalCode": "28001",
    "coords": {"lat": 40.4168, "lon": -3.7038},
    "accuracyRadius": 10
  }
}
```

**Features:**
- MaxMind GeoLite2-City database (Lambda Layer)
- City-level accuracy (~80-90%)
- Coordinate precision ±5-50km
- Cold start: ~200-500ms, Warm: <50ms

### 2. geocode-by-postal (NEW)

**Purpose:** Convert Spanish postal code or municipality to coordinates

**Input:**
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

**Output:**
```json
{
  "success": true,
  "coords": {"lat": 40.4168, "lon": -3.7038},
  "municipio": "Madrid",
  "provincia": "Madrid",
  "postalCode": "28001",
  "source": "postal_code"
}
```

**Features:**
- Static database of 11,150 Spanish postal codes
- Unlimited requests (no rate limit)
- <1ms latency (O(1) lookup for postal code)
- ~5ms latency (O(n) search for municipality)
- No external API dependencies

### 3. reverse-geocode (NEW)

**Purpose:** Convert GPS coordinates to nearest Spanish postal code

**Input:**
```json
{
  "lat": 40.4168,
  "lon": -3.7038
}
```

**Output:**
```json
{
  "success": true,
  "city": "Madrid",
  "postalCode": "28001",
  "provincia": "Madrid",
  "country": "España",
  "coords": {"lat": 40.4168, "lon": -3.7038},
  "distance": 0.5
}
```

**Features:**
- Haversine distance search through 11K postal codes
- ~10-20ms latency (acceptable for mobile UX)
- Precision ±1km (sufficient for distance calculations)
- No external API dependencies

### 4. geocode (DEPRECATED)

**Nominatim-based geocoding - Use `geocode-by-postal` instead**

Rate limited (1 req/s), slower (300ms), external dependency.

## Development

### Setup

```bash
# Install dependencies
npm install

# Build
npm run build

# Test
npm test

# Lint
npm run lint
```

### Generate Spanish Postal Codes Database (One-time)

**Required for geocode-by-postal and reverse-geocode handlers**

```bash
cd scripts

# 1. Download GeoNames Spanish postal codes
curl -O http://download.geonames.org/export/zip/ES.zip
unzip ES.zip

# 2. Convert to JSON (generates postal-codes-es.json)
node convert-postal-codes.js

# Output: ../data/postal-codes-es.json (1.31 MB, 11,150 entries)
```

**This step is already done** - `data/postal-codes-es.json` is committed to git.

### Create MaxMind Layer

**NOT REQUIRED for initial setup** - The `update-maxmind-db` Lambda creates it automatically.

**Option A: Smart Lambda (Recommended)**

```bash
# 1. Store MaxMind license key in SSM
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_LICENSE_KEY" \
  --type SecureString \
  --profile pricofy-dev

# 2. Deploy Updater Stack
cd infrastructure
npx cdk deploy PricofyMaxMindUpdaterStack-dev --profile pricofy-dev

# 3. Invoke Lambda (auto-creates Layer + downloads DB)
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  --profile pricofy-dev \
  response.json

# 4. Deploy Service Stack (Layer already exists)
npx cdk deploy PricofyLocationServiceStack-dev --profile pricofy-dev
```

**Option B: Manual Bash Script (Fallback)**

Only if Lambda fails or for local testing.

```bash
# 1. Download DB from MaxMind
wget "https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-City&license_key=YOUR_KEY&suffix=tar.gz"

# 2. Extract
tar -xzf GeoLite2-City.tar.gz

# 3. Run script
cd layers
./create-maxmind-layer.sh ../GeoLite2-City_*/GeoLite2-City.mmdb

# 4. Deploy Layer Stack
cd ../infrastructure
npx cdk deploy PricofyLocationLayerStack-dev --profile pricofy-dev
```

### Deploy

```bash
cd infrastructure

# Option A: Smart Lambda (creates Layer automatically)
npx cdk deploy PricofyMaxMindUpdaterStack-dev --profile pricofy-dev
aws lambda invoke --function-name pricofy-maxmind-updater-dev response.json
npx cdk deploy PricofyLocationServiceStack-dev --profile pricofy-dev

# Option B: Manual Layer creation
npx cdk deploy PricofyLocationLayerStack-dev --profile pricofy-dev
npx cdk deploy PricofyLocationServiceStack-dev --profile pricofy-dev
```

## Infrastructure

### Stacks

1. **PricofyLocationLayerStack**: MaxMind Layer (~25MB) - OPTIONAL if using smart Lambda
2. **PricofyLocationServiceStack**: Lambda functions (4 functions)
3. **PricofyMaxMindUpdaterStack**: Auto-updater (EventBridge + Lambda)

### Exports

```typescript
// Function ARNs for pricofy-api to import
Pricofy-DetectLocationArn-dev
Pricofy-DetectLocationName-dev
Pricofy-GeocodeByPostalArn-dev
Pricofy-GeocodeByPostalName-dev
Pricofy-ReverseGeocodeArn-dev
Pricofy-ReverseGeocodeName-dev
```

## Integration with pricofy-api

pricofy-api acts as secure proxy:

```typescript
// pricofy-api/src/handlers/geocode-by-postal.ts
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';

const lambda = new LambdaClient({});

export async function handler(event) {
  const result = await lambda.send(new InvokeCommand({
    FunctionName: process.env.GEOCODE_BY_POSTAL_FUNCTION_NAME,
    InvocationType: 'RequestResponse',
    Payload: JSON.stringify(event.body),
  }));
  
  return JSON.parse(Buffer.from(result.Payload).toString());
}
```

## Data Files

### postal-codes-es.json

**Location:** `src/data/postal-codes-es.json`

**Source:** GeoNames (http://download.geonames.org/export/zip/ES.zip)

**Size:** 1.31 MB (11,150 unique postal codes)

**Format:**
```json
{
  "28001": {
    "lat": 40.4168,
    "lon": -3.7038,
    "municipio": "Madrid",
    "provincia": "Madrid"
  }
}
```

**Regenerate (if needed):**
```bash
cd scripts
curl -O http://download.geonames.org/export/zip/ES.zip
unzip ES.zip
node convert-postal-codes.js
```

## Cost

### MaxMind GeoLite2
- **Cost:** $0 (free, unlimited)
- **Update:** Weekly (auto via Lambda)

### Spanish Postal Codes Database
- **Cost:** $0 (static file, no external API)
- **Update:** Never (postal codes don't change)

### AWS Lambda
- **Memory:** 512MB (detect, geocode-by-postal, reverse-geocode)
- **Invocations:** ~1,100/day estimated
- **Cost:** $0 (within Free Tier: 1M requests, 400K GB-s)

**Total:** $0/month

## Monitoring

### CloudWatch Metrics
- Invocations (all handlers)
- Duration (verify <20ms for geocode-by-postal)
- Errors
- Throttles

### Performance Targets
- detect-location: <300ms cold, <50ms warm
- geocode-by-postal: <1ms (postal code), <5ms (municipio)
- reverse-geocode: <20ms (Haversine search)

## Performance Comparison

| Operation | Nominatim (old) | Static DB (new) | Improvement |
|-----------|----------------|-----------------|-------------|
| Forward geocoding | 300-500ms | <1ms | 500x faster |
| Reverse geocoding | 300-500ms | 10-20ms | 30x faster |
| Rate limit | 1 req/s | Unlimited | ∞ |
| External APIs | Yes | No | Zero dependencies |

## Related Projects

- **pricofy-api**: Main API Gateway (invokes this service)
- **pricofy-frontend**: Flutter frontend (consumes via pricofy-api)
- **pricofy-infra**: Infrastructure (integrates all services)

## Author

Carlos Nebrera (@cnebrera)

## License

Private - All Rights Reserved

---

**Version:** 2.0.0 (Static postal codes database)  
**Last Updated:** November 14, 2025  
**Status:** ✅ Code complete, pending deployment
