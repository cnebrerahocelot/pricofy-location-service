# pricofy-location-service - Location Detection & Geocoding

**Repository:** https://github.com/cnebrera/pricofy-location-service  
**Purpose:** IP geolocation and geocoding microservice  
**Tech Stack:** TypeScript, Node.js 20.x, MaxMind GeoLite2, Nominatim  
**Deployment:** CDK in `infrastructure/` directory

**Global Context:** See [pricofy-docs/CLAUDE.md](https://github.com/cnebrera/pricofy-docs/blob/main/CLAUDE.md) for overall architecture.

---

## What This Repository Does

Implements **2 Lambda functions** for location services:

1. **detect-location** - Detect user location from IP (MaxMind GeoLite2)
2. **geocode** - Convert text location to coordinates (Nominatim)

Both functions are **PRIVATE** (no public URLs, no API Gateway).  
Only invokable by **pricofy-api** via IAM role.

---

## Architecture

### Security Model

```
Frontend (Flutter)
    ↓ [HTTPS + X-Api-Key]
API Gateway (pricofy-api proxies)
    ↓ [Lambda Invoke + IAM Role]
pricofy-location-service (PRIVATE)
    ├─ detect-location (MaxMind)
    └─ geocode (Nominatim)
```

**Why this architecture:**
- ✅ Location service not exposed publicly (security)
- ✅ API Key only in API Gateway (centralized)
- ✅ Rate limiting in API Gateway (centralized)
- ✅ pricofy-api controls ACL

### MaxMind Layer

The GeoLite2-City database (~70MB) is packaged as a **Lambda Layer**:

```
Lambda Layer: /opt/nodejs/
├── GeoLite2-City.mmdb        (~70MB)
└── node_modules/
    └── @maxmind/geoip2-node/
```

**Location in AWS:**
- Layer name: `pricofy-maxmind-geolite2-dev` / `pricofy-maxmind-geolite2-prod`
- Size: ~25MB compressed
- Attached to: detect-location Lambda function
- Update frequency: Monthly (via GitHub Actions)

---

## Handlers

### 1. detect-location

**Purpose:** Detect user location from IP address

**Invocation:** Lambda invoke (no HTTP endpoint)

**Input:**
```json
{
  "headers": {
    "x-forwarded-for": "88.26.123.45"
  }
}
```

**Output:**
```json
{
  "statusCode": 200,
  "body": "{\"success\":true,\"location\":{\"city\":\"Madrid\",\"country\":\"Spain\",\"postalCode\":\"28001\",\"coords\":{\"lat\":40.4168,\"lon\":-3.7038},\"accuracyRadius\":10}}"
}
```

**Features:**
- Uses MaxMind GeoLite2-City database (Lambda Layer)
- City-level accuracy (~80-90%)
- Coordinate precision ±5-50km
- Returns postal code when available
- Cold start: ~200-500ms (load DB), Warm: <50ms
- Memory: 512MB (DB in memory)

**Privacy:**
- Only returns city + postal code (no street/number)
- GDPR compliant (data minimization)
- User anonymous at neighborhood level

### 2. geocode

**Purpose:** Convert text location to geographic coordinates

**Invocation:** Lambda invoke (no HTTP endpoint)

**Input:**
```json
{
  "location": "Madrid, 28001, España"
}
```

**Output:**
```json
{
  "statusCode": 200,
  "body": "{\"success\":true,\"coords\":{\"lat\":40.4168,\"lon\":-3.7038},\"displayName\":\"Madrid, Community of Madrid, Spain\"}"
}
```

**Features:**
- Uses Nominatim/OpenStreetMap API
- Rate limiting: 1 request/second (Nominatim requirement)
- Supports: city, postal code, country
- Timeout: 10 seconds
- Memory: 256MB

**Accuracy:**
- City only: ±5km
- City + postal code: ±1km

---

## Infrastructure

### CDK Stacks

#### MaxMindLayerStack

Creates Lambda Layer with GeoLite2-City database.

**Resources:**
- Lambda Layer (~25MB)
- Export: `Pricofy-MaxMindLayerArn-{env}`

**Update:** Manual or via GitHub Actions (monthly)

#### LocationServiceStack

Creates Lambda functions for location detection and geocoding.

**Resources:**
- Lambda detect-location (512MB, Node.js 20.x)
- Lambda geocode (256MB, Node.js 20.x)

**Exports:**
- `Pricofy-DetectLocationArn-{env}`
- `Pricofy-DetectLocationName-{env}`
- `Pricofy-GeocodeArn-{env}`
- `Pricofy-GeocodeName-{env}`

**Dependencies:**
- Imports MaxMindLayerArn from LayerStack

---

## Deployment

### First-Time Setup

```bash
# 1. Register at MaxMind and get license key
# https://www.maxmind.com/en/geolite2/signup

# 2. Download GeoLite2-City database
export MAXMIND_KEY="YOUR_LICENSE_KEY"

wget "https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-City&license_key=$MAXMIND_KEY&suffix=tar.gz" \
  -O GeoLite2-City.tar.gz

tar -xzf GeoLite2-City.tar.gz

# 3. Create Lambda Layer
cd layers
./create-maxmind-layer.sh ../GeoLite2-City_*/GeoLite2-City.mmdb

# Output: maxmind-layer.zip (~25MB)

# 4. Deploy Layer
cd ../infrastructure
npx cdk deploy PricofyLocationLayerStack-dev --profile pricofy-dev

# 5. Deploy Service
npx cdk deploy PricofyLocationServiceStack-dev --profile pricofy-dev
```

### GitHub Actions (Auto-deploy)

**On push to main:**
- Builds TypeScript
- Deploys Service Stack to DEV
- If successful, deploys to PROD

**Note:** Layer must exist before first GitHub Actions deploy.

**Workflow:** `.github/workflows/deploy.yml`

### Update MaxMind DB (Monthly)

**Automatic (AWS-native):**

EventBridge scheduled Lambda runs monthly (1st at 3am UTC):

```
EventBridge Rule → Lambda update-maxmind-db
    ↓ Download from MaxMind API
    ↓ Create new Layer version
    ↓ Update function configuration
    ↓ CloudWatch logs
```

**Requires:**
- SSM Parameter: `/pricofy/{env}/maxmind-license-key`

**Setup (first time):**

```bash
# Store license key in SSM
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString \
  --profile pricofy-dev
```

**Manual trigger (if needed):**

```bash
# Invoke updater Lambda
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  --profile pricofy-dev \
  response.json

cat response.json
# Output: {success: true, layerVersion: 2, ...}

# Or use npm script
cd infrastructure
npm run trigger-update:dev
```

---

## Environment Variables

Set by CDK during deployment:

- `ENVIRONMENT` - dev/prod

No other environment variables needed (DB is in Layer).

---

## Integration with pricofy-api

pricofy-api has **proxy handlers** that invoke these functions:

```typescript
// pricofy-api/src/handlers/detect-location.ts (proxy)
export async function handler(event) {
  // Invoke pricofy-location-service detect-location
  const result = await lambda.invoke({
    FunctionName: process.env.LOCATION_DETECT_FUNCTION_NAME,
    InvocationType: 'RequestResponse',
    Payload: JSON.stringify(event),
  });
  
  return parseResponse(result);
}
```

**IAM Permissions:**
- pricofy-api has `lambda:InvokeFunction` on these ARNs
- Configured in pricofy-infra CDK

---

## Testing

### Unit Tests

```bash
npm test
```

### Manual Testing (Lambda Invoke)

```bash
# Test detect-location
aws lambda invoke \
  --function-name pricofy-location-detect-dev \
  --profile pricofy-dev \
  --payload '{"headers":{"x-forwarded-for":"8.8.8.8"}}' \
  response.json

cat response.json

# Test geocode
aws lambda invoke \
  --function-name pricofy-location-geocode-dev \
  --profile pricofy-dev \
  --payload '{"location":"Madrid, España"}' \
  response.json

cat response.json
```

### E2E Testing (via pricofy-api)

```bash
# Get API Key
export API_KEY=$(aws ssm get-parameter \
  --name /pricofy/dev/api-key-web \
  --with-decryption \
  --profile pricofy-dev \
  --query 'Parameter.Value' \
  --output text)

# Test via API Gateway
curl https://rxvgm8mtxl.execute-api.eu-west-1.amazonaws.com/prod/detect-location \
  -H "X-Api-Key: $API_KEY"

curl -X POST https://rxvgm8mtxl.execute-api.eu-west-1.amazonaws.com/prod/geocode \
  -H "X-Api-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"location": "Barcelona, España"}'
```

---

## Monitoring

### CloudWatch Metrics

**detect-location:**
- Invocations
- Duration (p50, p95, p99)
- Errors
- Throttles

**geocode:**
- Invocations
- Duration
- Errors
- Rate limit hits (custom)

### CloudWatch Logs

```bash
# detect-location logs
aws logs tail /aws/lambda/pricofy-location-detect-dev --follow --profile pricofy-dev

# geocode logs
aws logs tail /aws/lambda/pricofy-location-geocode-dev --follow --profile pricofy-dev
```

### Custom Metrics (Future)

- Detection success rate
- Geocoding cache hit rate
- Average coordinates accuracy
- Nominatim timeout rate

---

## Cost

### MaxMind GeoLite2
- **Cost:** $0 (free, unlimited)
- **Update:** Weekly (deploy monthly)

### Nominatim
- **Cost:** $0 (free, 1 req/s limit)

### AWS Lambda
- **Invocations:** ~100-500/day = ~15K/month
- **Memory:** 512MB (detect) + 256MB (geocode)
- **Duration:** ~200ms average
- **Cost:** $0 (within Free Tier: 1M requests, 400K GB-s)

### Lambda Layer
- **Storage:** 25MB
- **Cost:** $0.03125 per GB-month = ~$0.0008/month

**Total:** $0-0.10/month

---

## Common Issues

### "MaxMind database not available"

**Cause:** Layer not deployed or path incorrect

**Fix:**
```bash
# Verify Layer exists
aws lambda list-layers --profile pricofy-dev | grep maxmind

# Redeploy Layer
cd infrastructure
npx cdk deploy PricofyLocationLayerStack-dev --profile pricofy-dev
```

### "Rate limit exceeded" (Nominatim)

**Cause:** Too many requests to Nominatim

**Solution:** Rate limiter already implemented (1 req/s per Lambda container)

**If persists:**
- Multiple containers hitting Nominatim simultaneously
- Consider DynamoDB-based rate limiter (shared across containers)
- Or add DynamoDB cache for geocoding results

### Cold start too slow

**Current:** ~200-500ms (loading 70MB DB)

**Optimizations:**
1. Increase memory to 1024MB (faster cold start)
2. Provisioned concurrency (overkill, adds cost)
3. Keep Lambda warm with EventBridge (5 min ping)

---

## Maintenance

### Update MaxMind DB

**Frequency:** Monthly (MaxMind updates weekly, but monthly is sufficient)

**Automatic:**
- GitHub Actions workflow runs 1st of each month
- Requires: `MAXMIND_LICENSE_KEY` GitHub secret
- Process: Download → Create Layer → Deploy

**Manual:**
```bash
# Download latest DB
wget "https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-City&license_key=$KEY&suffix=tar.gz"

# Create Layer
cd layers
./create-maxmind-layer.sh /path/to/new/GeoLite2-City.mmdb

# Deploy
cd ../infrastructure
npx cdk deploy PricofyLocationLayerStack-{env}
npx cdk deploy PricofyLocationServiceStack-{env}
```

---

## GitHub Setup

### Secrets Required

```
MAXMIND_LICENSE_KEY - License key from MaxMind
```

### GitHub Actions Workflows

1. **deploy.yml** - Auto-deploy on push to main
2. **update-maxmind-db.yml** - Monthly DB update

---

## Related Projects

- **pricofy-api**: Main API (invokes this service via proxy)
- **pricofy-frontend**: Flutter frontend (consumes via pricofy-api)
- **pricofy-infra**: Infrastructure (integrates all services)

---

**Last Updated:** November 14, 2025  
**Version:** 1.0.0  
**Status:** ✅ Production-ready (pending deployment)

