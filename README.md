# Pricofy Location Service

Location detection and geocoding microservice for Pricofy.

## Features

- **IP Geolocation**: MaxMind GeoLite2-City for IP → city/country/coords detection
- **Geocoding**: Nominatim/OpenStreetMap for text → coordinates conversion
- **Privacy-compliant**: Only city + postal code (no street/number)
- **Serverless**: AWS Lambda with custom MaxMind Layer
- **Private**: Not exposed publicly, only invoked by pricofy-api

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
- MaxMind GeoLite2-City database
- City-level accuracy (~80-90%)
- Coordinate precision ±5-50km
- Cold start: ~200-500ms, Warm: <50ms

### 2. geocode

**Purpose:** Convert text location to coordinates

**Input:**
```json
{
  "location": "Madrid, 28001, España"
}
```

**Output:**
```json
{
  "success": true,
  "coords": {"lat": 40.4168, "lon": -3.7038},
  "displayName": "Madrid, Community of Madrid, Spain"
}
```

**Features:**
- Nominatim/OpenStreetMap API
- Rate limiting: 1 req/s (Nominatim requirement)
- Supports city, postal code, country
- No street/number for privacy

## Privacy Compliance

### Data Collection
- ✅ City/Municipality (required)
- ✅ Postal Code (optional, improves precision)
- ❌ Street/Number (NOT collected)

### GDPR Compliance
- Data minimization principle
- User anonymous at neighborhood level
- No personally identifiable addresses

### Accuracy vs Privacy
| Level | Data | Precision | Privacy |
|-------|------|-----------|---------|
| City only | "Madrid" | ±5 km | ⭐⭐⭐⭐⭐ |
| City + Postal | "Madrid, 28001" | ±1 km | ⭐⭐⭐⭐ |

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

### Create MaxMind Layer

```bash
# 1. Register at MaxMind and get license key
# https://www.maxmind.com/en/geolite2/signup

# 2. Download GeoLite2-City database
wget "https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-City&license_key=YOUR_KEY&suffix=tar.gz" -O GeoLite2-City.tar.gz

# 3. Extract
tar -xzf GeoLite2-City.tar.gz

# 4. Create Lambda Layer
cd layers
./create-maxmind-layer.sh ../GeoLite2-City_*/GeoLite2-City.mmdb
```

### Deploy

```bash
cd infrastructure

# Deploy Layer (first time)
npx cdk deploy PricofyLocationLayerStack-dev --profile pricofy-dev

# Deploy Service
npx cdk deploy PricofyLocationServiceStack-dev --profile pricofy-dev
```

## Infrastructure

### Stacks

1. **PricofyLocationLayerStack**: MaxMind Layer (~25MB)
2. **PricofyLocationServiceStack**: Lambda functions (detect, geocode)
3. **PricofyMaxMindUpdaterStack**: Auto-updater (EventBridge + Lambda)

### Exports

```typescript
// Layer ARN for use in other stacks
Pricofy-LocationLayerArn-dev

// Function ARNs for pricofy-api to invoke
Pricofy-DetectLocationArn-dev
Pricofy-GeocodeArn-dev
```

## Integration with pricofy-api

pricofy-api acts as secure proxy:

```typescript
// pricofy-api/src/handlers/detect-location.ts
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';

const lambda = new LambdaClient({});

export async function handler(event) {
  // Invoke private location service
  const result = await lambda.send(new InvokeCommand({
    FunctionName: process.env.LOCATION_DETECT_FUNCTION_ARN,
    InvocationType: 'RequestResponse',
    Payload: JSON.stringify(event),
  }));
  
  return JSON.parse(Buffer.from(result.Payload).toString());
}
```

## Cost

### MaxMind GeoLite2
- **Cost:** $0 (free, unlimited)
- **Update:** Weekly (manual)

### Nominatim
- **Cost:** $0 (free, with rate limit)
- **Limit:** 1 request/second

### AWS Lambda
- **Memory:** 512MB (for MaxMind DB)
- **Invocations:** ~100-500/day estimated
- **Cost:** $0 (within Free Tier: 1M requests, 400K GB-s)

## Monitoring

### CloudWatch Metrics
- Invocations
- Duration
- Errors
- Throttles

### Custom Metrics
- Detection success rate
- Geocoding cache hit rate
- Nominatim rate limit hits

## Related Projects

- **pricofy-api**: Main API Gateway (invokes this service)
- **pricofy-frontend**: Flutter frontend (consumes via pricofy-api)
- **pricofy-infra**: Infrastructure (integrates all services)

## Author

Carlos Nebrera (@cnebrera)

## License

Private - All Rights Reserved

