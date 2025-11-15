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

## First-Time Setup

### 1. Get Free MaxMind License Key

MaxMind GeoLite2 is **completely free** but requires a license key for download.

**Register (2 minutes):**
1. Go to: https://www.maxmind.com/en/geolite2/signup
2. Fill form:
   - Name, Email
   - Industry: "Internet Services"
   - Use Case: "Geolocation"
3. Confirm email
4. Login → My License Keys → "Generate New License Key"
5. Copy the key (shown only once!)

**Note:** You can use the same license key for dev and prod environments.

### 2. Configure License Key in AWS

**For Dev Environment:**

```bash
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString
```

**For Prod Environment:**

```bash
aws ssm put-parameter \
  --name /pricofy/prod/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString
```

### 3. Deploy via GitHub Actions

The deployment is **fully automated**. Just push to `develop`:

```bash
git push origin develop
```

**What happens automatically:**
1. ✅ Deploys all 3 CDK stacks (Layer, Service, Updater)
2. ✅ Checks if MaxMind Layer exists
3. ✅ If **first time**: Downloads GeoLite2-City DB (~70MB) and creates Layer
4. ✅ If **already setup**: Skips download (fast deployment)
5. ✅ Schedules weekly updates via EventBridge (every Wednesday 3am UTC)

**First deployment** (~3 minutes):
- Downloads MaxMind DB
- Creates Lambda Layer
- Deploys all functions

**Subsequent deployments** (~30 seconds):
- Skips MaxMind download (Layer exists)
- Only deploys code changes

### 4. Automatic Weekly Updates

Once deployed, MaxMind DB updates **automatically every week**:

- **Trigger:** EventBridge rule (Wednesdays 3am UTC)
- **Action:** Lambda downloads latest DB, publishes new Layer version
- **Zero downtime:** Functions update to new Layer seamlessly

**Manual update** (if needed):

```bash
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  response.json
```

## Deployment

### Via GitHub Actions (Recommended)

Push to `develop` branch triggers automatic deployment:

```bash
git push origin develop
```

The workflow handles everything:
- Node.js 20 setup
- AWS credentials (OIDC)
- CDK deployment (all stacks)
- MaxMind setup (first time only)

### Manual Deployment (Local)

```bash
cd infrastructure

# Deploy all stacks
npx cdk deploy --all \
  --require-approval never \
  --context environment=dev

# If first-time setup, trigger MaxMind download
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  response.json
```

## Required Secrets (AWS Secrets Manager)

/pricofy/dev/maxmind-license-key - MaxMind GeoLite2 license key
/pricofy/prod/maxmind-license-key - MaxMind GeoLite2 license key

Get from: https://www.maxmind.com/en/accounts/current/license-key

## Infrastructure

### Stacks

1. **PricofyLocationLayerStack**: MaxMind Layer (~25MB)
   - Created empty initially
   - Populated by updater Lambda on first run
   - Updated weekly via EventBridge

2. **PricofyLocationServiceStack**: Lambda functions (4 functions)
   - `detect-location`: IP geolocation via MaxMind
   - `geocode-by-postal`: Spanish postal code → coordinates
   - `reverse-geocode`: GPS coordinates → nearest postal code
   - `geocode`: DEPRECATED Nominatim-based

3. **PricofyMaxMindUpdaterStack**: Auto-updater (EventBridge + Lambda)
   - **Lambda**: Downloads MaxMind DB, publishes Layer, updates functions
   - **EventBridge**: Triggers Lambda every Wednesday 3am UTC
   - **IAM**: Permissions for Lambda management + SSM parameter access
   - **Idempotent**: Safe to run multiple times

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

## Troubleshooting

### MaxMind Layer not found

**Error:**
```
Function not found: arn:aws:lambda:...:layer:pricofy-maxmind-geolite2-dev:1
```

**Solution:**
```bash
# 1. Verify license key is configured
aws ssm get-parameter --name /pricofy/dev/maxmind-license-key --with-decryption

# 2. If missing, configure it
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_LICENSE_KEY" \
  --type SecureString

# 3. Invoke updater Lambda to create Layer
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  response.json

# 4. Verify Layer was created
aws lambda list-layer-versions --layer-name pricofy-maxmind-geolite2-dev
```

### License key not configured

**Error:**
```json
{
  "success": false,
  "error": "MaxMind license key not configured in SSM"
}
```

**Solution:** Follow step 1-2 in "First-Time Setup" section above.

### Download failed (rate limiting)

**Error:**
```
Error downloading MaxMind DB: Rate limit exceeded
```

**Cause:** MaxMind limits downloads (too many attempts in short time).

**Solution:** Wait 15-30 minutes, then retry:
```bash
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  response.json
```

### EventBridge not triggering

**Check schedule:**
```bash
aws events list-rules --name-prefix PricofyMaxMindUpdater

# Check if rule is enabled
aws events describe-rule --name PricofyMaxMindUpdaterRule-dev
```

**Manually trigger:**
```bash
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  response.json
```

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
