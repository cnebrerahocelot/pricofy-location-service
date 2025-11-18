# pricofy-location-service - Location Detection & Geocoding Service

**Repository:** https://github.com/cnebrera/pricofy-location-service  
**Purpose:** IP geolocation and Spanish postal code geocoding microservice  
**Tech Stack:** TypeScript, Node.js 20.x, MaxMind GeoLite2, Static Postal DB, AWS Lambda  
**Deployment:** Multiple Lambda functions via CDK  
**Version:** 2.0.0  

**Global Context:** See [pricofy-docs/CLAUDE.md](https://github.com/cnebrera/pricofy-docs/blob/main/CLAUDE.md)

**Quick Links:**
- [README](./README.md) - Overview and quick start
- [Architecture](./docs/ARCHITECTURE.md) - Hexagonal architecture and design decisions
- [Development Guide](./docs/DEVELOPMENT.md) - Setup, testing, troubleshooting
- [API Contracts](./docs/CONTRACTS.md) - Request/response schemas
- [MaxMind Setup](./docs/MAXMIND_SETUP.md) - MaxMind GeoLite2 configuration
- [Postal Codes](./docs/POSTAL_CODES.md) - Spanish postal codes database

---

## What This Does

Provides location detection and geocoding services for Pricofy:
- **IP Geolocation:** Detect user location from IP address (MaxMind GeoLite2)
- **Static Geocoding:** Convert Spanish postal codes/municipalities to coordinates (11,150 entries)
- **Reverse Geocoding:** Find nearest postal code from GPS coordinates (Haversine distance)
- **Zero External APIs:** No Nominatim, no rate limits, no dependencies
- **Privacy-Compliant:** Only city + postal code (no street-level data)

**Invoked by:** pricofy-api via IAM role (no public endpoints)  
**Security:** Private Lambda functions with IAM authentication only  
**Performance:** <1ms geocoding (postal code), <50ms IP detection (warm), ~10-20ms reverse geocoding

---

## Key Features

### 1. Hexagonal Architecture (Ports & Adapters)

Clean separation of concerns across three layers:

```
┌─────────────────────────────────────────────────────────────────┐
│                       Entry Points (Handlers)                    │
│  detect-location, geocode-by-postal, reverse-geocode            │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                   Application Layer (Services)                   │
│  GeolocationService - Orchestrates IP detection                 │
│  PostalCodeService - Orchestrates geocoding operations          │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│              Infrastructure Layer (Providers)                    │
│  MaxMindProvider - GeoLite2-City database (/opt/nodejs/)        │
│  PostalCodeProvider - Static Spanish postal codes (src/data/)   │
│                                                                  │
│  Shared Services:                                               │
│  - Logger (structured CloudWatch logs)                          │
│  - Custom Error Classes (LocationError hierarchy)               │
│  - CORS helpers (cross-origin resource sharing)                 │
│  - Rate Limiter (for future external API integrations)          │
└─────────────────────────────────────────────────────────────────┘
```

**Benefits:**
- Core business logic isolated from infrastructure
- Easy to test with mock providers
- Swap data sources (e.g., different IP DB) without touching handlers
- Add new location services without modifying existing code

### 2. Three Lambda Functions

| Function | Purpose | Data Source | Latency | Memory |
|----------|---------|-------------|---------|--------|
| **detect-location** | IP → City/Coords | MaxMind GeoLite2 | <50ms (warm) | 512MB |
| **geocode-by-postal** | Postal Code → Coords | Static Spanish DB | <1ms | 512MB |
| **reverse-geocode** | Coords → Postal Code | Static Spanish DB | ~10-20ms | 512MB |

**All functions are PRIVATE** (no public URLs, no API Gateway).  
Only invokable by **pricofy-api** via IAM role.

### 3. MaxMind GeoLite2 Integration

**Lambda Layer:** GeoLite2-City database (~70MB) packaged as a Lambda Layer

```
/opt/nodejs/
├── GeoLite2-City.mmdb        (~70MB database)
└── node_modules/
    └── @maxmind/geoip2-node/ (library)
```

**Automatic Updates:** Weekly via EventBridge scheduled Lambda

```
EventBridge Rule (weekly) → Lambda update-maxmind-db
    ↓ Download from MaxMind API (license key from SSM)
    ↓ Create new Layer version
    ↓ Update detect-location function
    ↓ CloudWatch logs
```

**Layer Details:**
- Name: `pricofy-maxmind-geolite2-{env}`
- Size: ~25MB compressed
- Update frequency: Weekly (Wednesdays 3am UTC)
- Attached to: `detect-location` Lambda function

### 4. Static Spanish Postal Codes Database

**Source:** GeoNames (11,150 unique Spanish postal codes)

**Structure:**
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

**Performance:**
- Postal code lookup: O(1) - <1ms
- Municipality search: O(n) - ~5ms
- Reverse geocoding: O(n) - ~10-20ms (Haversine distance calculation)

**Benefits:**
- ✅ Unlimited requests (no rate limits)
- ✅ Zero external API dependencies
- ✅ Sub-millisecond latency
- ✅ No cost per request
- ✅ Offline operation

### 5. Structured Logging & Observability

**Logger Utility:** Structured JSON logs for CloudWatch Insights

```typescript
Logger.info('GeolocationService', 'Location detected successfully', {
  ip: '88.26.123.45',
  city: 'Madrid',
  country: 'Spain',
  accuracyRadius: 10
});
```

**Log Levels:**
- DEBUG - Detailed debugging information
- INFO - Important state changes
- WARN - Recoverable issues
- ERROR - Failures with full stack traces

**CloudWatch Insights Queries:**
```sql
-- Find all errors in last hour
fields @timestamp, component, message, error
| filter level = "ERROR"
| sort @timestamp desc

-- Track detection success rate
fields @timestamp, component
| filter component = "GeolocationService" and message like /successful/
| stats count() as successes by bin(5m)
```

### 6. Custom Error Hierarchy

**Type-safe error handling:**

```typescript
LocationError (abstract base)
├── ProviderUnavailableError      // MaxMind/PostalCode DB unavailable
├── InvalidCoordinatesError       // Invalid lat/lon values
├── PostalCodeNotFoundError       // Postal code not in database
├── ValidationError               // Request validation failures
├── RateLimitExceededError        // Rate limit exceeded (future)
└── ThirdPartyAPIError            // External API errors (future)
```

**Benefits:**
- Better error categorization
- Easier debugging with timestamps
- Consistent error responses
- Type-safe error handling

---

## Security Model

### Private Lambda Functions

```
Frontend (Flutter)
    ↓ [HTTPS + X-Api-Key]
API Gateway (pricofy-api)
    ↓ [Lambda Invoke + IAM Role]
pricofy-location-service (PRIVATE)
    ├─ detect-location (MaxMind)
    ├─ geocode-by-postal (Static DB)
    └─ reverse-geocode (Static DB)
```

**Why this architecture:**
- ✅ Location service not exposed publicly (security)
- ✅ API Key only in API Gateway (centralized)
- ✅ Rate limiting in API Gateway (centralized)
- ✅ pricofy-api controls ACL and authorization

### IAM Permissions

**Location Service Functions:**
- No public endpoints (no API Gateway, no Function URLs)
- Only invokable via `lambda:InvokeFunction` permission
- pricofy-api has invoke permission on all three functions

**MaxMind Updater Function:**
- `ssm:GetParameter` - Read MaxMind license key from SSM Parameter Store
- `lambda:PublishLayerVersion` - Create/update Lambda Layer
- `lambda:UpdateFunctionConfiguration` - Update detect-location function
- `lambda:ListLayerVersions` - Check existing Layer versions

### Secrets Management

**MaxMind License Key:** Stored in SSM Parameter Store (encrypted)

```bash
# Development environment
/pricofy/dev/maxmind-license-key    # SecureString

# Production environment
/pricofy/prod/maxmind-license-key   # SecureString
```

**Benefits:**
- ✅ Free (SSM Parameter Store is free)
- ✅ Encrypted with KMS
- ✅ No secrets in code or environment variables
- ✅ Easy rotation

---

## Handlers (Lambda Functions)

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
  "body": "{\"success\":true,\"location\":{\"ip\":\"88.26.123.45\",\"city\":\"Madrid\",\"region\":\"Community of Madrid\",\"regionCode\":\"MD\",\"country\":\"Spain\",\"countryCode\":\"ES\",\"postalCode\":\"28001\",\"coords\":{\"lat\":40.4168,\"lon\":-3.7038},\"timezone\":\"Europe/Madrid\",\"accuracyRadius\":10}}"
}
```

**Features:**
- Uses MaxMind GeoLite2-City database (Lambda Layer)
- City-level accuracy (~80-90%)
- Coordinate precision ±5-50km (varies by location)
- Returns postal code when available (~60% of queries)
- Cold start: ~200-500ms (load 70MB DB into memory)
- Warm: <50ms
- Memory: 512MB (DB in memory)

**Privacy:**
- Only returns city + postal code (no street/number)
- GDPR compliant (data minimization)
- User anonymous at neighborhood level

**IP Detection Priority:**
1. `x-forwarded-for` header (API Gateway, CloudFront)
2. `x-real-ip` header
3. `requestContext.http.sourceIp` (Lambda event)
4. Fallback: `8.8.8.8` (for testing)

### 2. geocode-by-postal

**Purpose:** Convert Spanish postal code or municipality to coordinates

**Invocation:** Lambda invoke (no HTTP endpoint)

**Input (by postal code):**
```json
{
  "body": "{\"postalCode\":\"28001\"}"
}
```

**Input (by municipality):**
```json
{
  "body": "{\"municipio\":\"Madrid\"}"
}
```

**Output:**
```json
{
  "statusCode": 200,
  "body": "{\"success\":true,\"coords\":{\"lat\":40.4168,\"lon\":-3.7038},\"municipio\":\"Madrid\",\"provincia\":\"Madrid\",\"postalCode\":\"28001\",\"source\":\"postal_code\"}"
}
```

**Features:**
- Static database of 11,150 Spanish postal codes
- Unlimited requests (no rate limit)
- <1ms latency for postal code lookup (O(1))
- ~5ms latency for municipality search (O(n))
- No external API dependencies
- Memory: 512MB

**Accuracy:**
- Postal code: Centroid of postal code area (±500m typical)
- Municipality: Centroid of municipality (±2-5km)

**Source Field:**
- `postal_code` - Looked up by postal code (more precise)
- `municipio` - Looked up by municipality name (less precise)

### 3. reverse-geocode

**Purpose:** Find nearest Spanish postal code from GPS coordinates

**Invocation:** Lambda invoke (no HTTP endpoint)

**Input:**
```json
{
  "body": "{\"lat\":40.4168,\"lon\":-3.7038}"
}
```

**Output:**
```json
{
  "statusCode": 200,
  "body": "{\"success\":true,\"city\":\"Madrid\",\"postalCode\":\"28001\",\"provincia\":\"Madrid\",\"country\":\"España\",\"coords\":{\"lat\":40.4168,\"lon\":-3.7038},\"distance\":0.142}"
}
```

**Features:**
- Haversine distance calculation to find nearest postal code
- Searches all 11,150 postal codes (brute force)
- ~10-20ms latency (52,000 distance calculations)
- Returns distance to nearest postal code centroid (km)
- Memory: 512MB

**Accuracy:**
- Distance field indicates precision (smaller = more accurate)
- Typical: ±500m to 2km (depends on postal code density)
- Rural areas: ±5-10km (larger postal code areas)

### 4. update-maxmind-db (Infrastructure)

**Purpose:** Automatically download and update MaxMind GeoLite2 database

**Trigger:** EventBridge scheduled rule (weekly, Wednesdays 3am UTC)

**Process:**
1. Retrieve MaxMind license key from SSM Parameter Store
2. Download latest `GeoLite2-City.mmdb` from MaxMind API
3. Package database with `@maxmind/geoip2-node` library into Lambda Layer
4. Publish new Layer version to AWS Lambda
5. Update `detect-location` function to use new Layer version
6. Log results to CloudWatch

**Manual Trigger:**
```bash
# Development environment
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  response.json

# Or use Makefile
make trigger-update-dev
```

**First-Time Setup:**
```bash
# Store MaxMind license key in SSM (one-time)
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString \
  --region eu-west-1
```

**Idempotency:**
- Creates Layer if it doesn't exist (first deployment)
- Publishes new version if Layer exists (updates)
- Safe to run multiple times

---

## Infrastructure (CDK)

### Two CDK Stacks

#### 1. MaxMindUpdaterStack

**Purpose:** Automated MaxMind database updates

**Resources:**
- Lambda function: `pricofy-maxmind-updater-{env}`
- EventBridge rule: Weekly schedule (Wednesdays 3am UTC)
- IAM role: SSM read, Lambda Layer publish, Function update

**Deployment Order:** Deploy this stack FIRST

**Dependencies:**
- SSM Parameter: `/pricofy/{env}/maxmind-license-key` (must be created manually)

#### 2. LocationServiceStack

**Purpose:** Location service Lambda functions

**Resources:**
- Lambda function: `pricofy-location-detect-{env}`
- Lambda function: `pricofy-geocode-by-postal-{env}`
- Lambda function: `pricofy-reverse-geocode-{env}`
- MaxMind Lambda Layer (created by updater stack)

**Deployment Order:** Deploy this stack AFTER MaxMindUpdaterStack

**Dependencies:**
- MaxMind Layer must exist (created by updater Lambda on first invocation)

**Exports (CloudFormation):**
- `Pricofy-DetectLocationArn-{env}` - ARN of detect-location function
- `Pricofy-DetectLocationName-{env}` - Name of detect-location function
- `Pricofy-GeocodeByPostalArn-{env}` - ARN of geocode-by-postal function
- `Pricofy-GeocodeByPostalName-{env}` - Name of geocode-by-postal function
- `Pricofy-ReverseGeocodeArn-{env}` - ARN of reverse-geocode function
- `Pricofy-ReverseGeocodeName-{env}` - Name of reverse-geocode function

---

## Deployment

### Via Makefile (Recommended)

**Full deployment (clean + test + deploy):**
```bash
make deploy ENV=dev
```

**Quick deployment (skip tests):**
```bash
make deploy-quick ENV=dev
```

**What it does:**
1. `make clean` - Remove build artifacts
2. `make install` - Install dependencies
3. `make build` - Compile TypeScript + copy data files
4. `make test` - Run tests (if using `make deploy`)
5. Deploy MaxMind Updater Stack via CDK
6. Configure MaxMind license key in SSM (if not already set)
7. Trigger initial MaxMind DB download (first-time only)
8. Deploy Location Service Stack via CDK

**Available Makefile targets:**
```bash
make help              # Show all available commands
make install           # Install dependencies
make build             # Compile TypeScript + copy resources
make test              # Run tests
make lint              # Run linter
make clean             # Clean build artifacts
make verify ENV=dev    # Verify deployment prerequisites
make deploy ENV=dev    # Safe deployment (clean + test + deploy)
make deploy-quick ENV=dev  # Quick deploy (skip tests)
make trigger-update-dev    # Manually trigger MaxMind update (dev)
make trigger-update-prod   # Manually trigger MaxMind update (prod)
make destroy-dev       # Destroy dev environment
make destroy-prod      # Destroy prod environment
```

### Via GitHub Actions (Auto-deploy)

**On push to develop branch:**
- Automatic deployment to DEV environment

**Manual dispatch:**
- Deploy to DEV or PROD via GitHub UI

**Workflow:** `.github/workflows/deploy.yml`

**Features:**
- Pre-deployment verification (AWS CLI, SSM parameters, CDK bootstrap)
- OIDC authentication (no long-lived credentials)
- Comprehensive logging
- Deployment status notifications

**Required GitHub Secrets:**
- `AWS_ACCOUNT_ID_DEV` - AWS account ID for dev environment
- `AWS_ACCOUNT_ID_PROD` - AWS account ID for prod environment
- `AWS_ROLE_ARN_DEV` - IAM role ARN for dev deployment
- `AWS_ROLE_ARN_PROD` - IAM role ARN for prod deployment
- `MAXMIND_LICENSE_KEY` - MaxMind GeoLite2 license key (shared across environments)

### First-Time Setup

**Prerequisites:**
1. MaxMind GeoLite2 account (free): https://www.maxmind.com/en/geolite2/signup
2. AWS CLI configured with valid credentials
3. CDK bootstrapped in target account/region
4. GitHub OIDC provider configured (for GitHub Actions)

**Setup Steps:**

```bash
# 1. Install dependencies
make install

# 2. Store MaxMind license key in SSM
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString \
  --region eu-west-1

# 3. Verify deployment prerequisites
make verify ENV=dev

# 4. Deploy
make deploy ENV=dev
```

---

## Testing

### Unit Tests

**Run tests:**
```bash
npm test
```

**Test Coverage:**
- Handlers: 60.43% (update-maxmind-db is infrastructure, difficult to test)
- Providers: 72-89%
- Services: 83.33%
- Utils: 78.57%
- Overall: 70.09%

**Test Structure:**
```
test/
├── handlers/
│   ├── detect-location.test.ts
│   ├── geocode-by-postal.test.ts
│   ├── reverse-geocode.test.ts
│   └── update-maxmind-db.test.ts
└── utils/
    ├── cors.test.ts
    └── rate-limiter.test.ts
```

### Manual Testing (Lambda Invoke)

```bash
# Test detect-location
aws lambda invoke \
  --function-name pricofy-location-detect-dev \
  --payload '{"headers":{"x-forwarded-for":"8.8.8.8"}}' \
  response.json

cat response.json

# Test geocode-by-postal (postal code)
aws lambda invoke \
  --function-name pricofy-geocode-by-postal-dev \
  --payload '{"body":"{\"postalCode\":\"28001\"}"}' \
  response.json

cat response.json

# Test geocode-by-postal (municipality)
aws lambda invoke \
  --function-name pricofy-geocode-by-postal-dev \
  --payload '{"body":"{\"municipio\":\"Madrid\"}"}' \
  response.json

cat response.json

# Test reverse-geocode
aws lambda invoke \
  --function-name pricofy-reverse-geocode-dev \
  --payload '{"body":"{\"lat\":40.4168,\"lon\":-3.7038}"}' \
  response.json

cat response.json
```

### E2E Testing (via pricofy-api)

```bash
# Get API Key
export API_KEY=$(aws ssm get-parameter \
  --name /pricofy/dev/api-key-web \
  --with-decryption \
  --query 'Parameter.Value' \
  --output text)

# Test detect-location via API Gateway
curl https://api.pricofy.com/detect-location \
  -H "X-Api-Key: $API_KEY"

# Test geocode-by-postal via API Gateway
curl -X POST https://api.pricofy.com/geocode-by-postal \
  -H "X-Api-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"postalCode": "28001"}'

# Test reverse-geocode via API Gateway
curl -X POST https://api.pricofy.com/reverse-geocode \
  -H "X-Api-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"lat": 40.4168, "lon": -3.7038}'
```

---

## Integration with pricofy-api

pricofy-api has **proxy handlers** that invoke these functions:

```typescript
// pricofy-api/src/handlers/detect-location.ts (proxy)
export async function handler(event: APIGatewayProxyEvent) {
  // Invoke pricofy-location-service detect-location
  const result = await lambda.invoke({
    FunctionName: process.env.LOCATION_DETECT_FUNCTION_NAME,
    InvocationType: 'RequestResponse',
    Payload: JSON.stringify(event),
  }).promise();
  
  return JSON.parse(result.Payload as string);
}
```

**IAM Permissions:**
- pricofy-api Lambda execution role has `lambda:InvokeFunction` on all three function ARNs
- Configured in pricofy-infra CDK

---

## Monitoring

### CloudWatch Metrics

**Key Metrics:**
- Invocations (total requests)
- Duration (execution time: p50, p95, p99)
- Errors (failed invocations)
- Throttles (rate limiting)
- Concurrent Executions

**Dashboards:**
```bash
# View metrics in AWS Console
https://console.aws.amazon.com/cloudwatch/home?region=eu-west-1#dashboards:
```

### CloudWatch Logs

**Structured JSON logs for all functions:**

```bash
# detect-location logs
aws logs tail /aws/lambda/pricofy-location-detect-dev --follow

# geocode-by-postal logs
aws logs tail /aws/lambda/pricofy-geocode-by-postal-dev --follow

# reverse-geocode logs
aws logs tail /aws/lambda/pricofy-reverse-geocode-dev --follow

# MaxMind updater logs
aws logs tail /aws/lambda/pricofy-maxmind-updater-dev --follow
```

**CloudWatch Insights Queries:**

```sql
-- Find all errors in last hour
fields @timestamp, component, message, error
| filter level = "ERROR"
| sort @timestamp desc
| limit 100

-- Track detection success rate
fields @timestamp, component
| filter component = "GeolocationService" and message like /successful/
| stats count() as successes by bin(5m)

-- Average detection latency
fields @timestamp, @duration
| filter @message like /Location detected successfully/
| stats avg(@duration) as avg_ms by bin(1h)

-- Most common cities detected
fields component, metadata.city
| filter component = "GeolocationService" and metadata.city != null
| stats count() as requests by metadata.city
| sort requests desc
| limit 20
```

### Alarms (Recommended)

```bash
# High error rate (>5% of requests)
aws cloudwatch put-metric-alarm \
  --alarm-name location-service-high-error-rate \
  --metric-name Errors \
  --namespace AWS/Lambda \
  --statistic Sum \
  --period 300 \
  --threshold 5 \
  --comparison-operator GreaterThanThreshold

# High latency (p95 > 1000ms)
aws cloudwatch put-metric-alarm \
  --alarm-name location-service-high-latency \
  --metric-name Duration \
  --namespace AWS/Lambda \
  --statistic p95 \
  --period 300 \
  --threshold 1000 \
  --comparison-operator GreaterThanThreshold
```

---

## Cost Analysis

### Monthly Costs (Dev Environment, ~500 requests/day)

| Resource | Usage | Cost |
|----------|-------|------|
| **Lambda Invocations** | 15K/month | $0 (free tier: 1M) |
| **Lambda Duration** | 100K GB-seconds | $0 (free tier: 400K) |
| **MaxMind Lambda Layer** | 70MB storage | ~$0.01 |
| **CloudWatch Logs** | 1 GB | $0.50 |
| **SSM Parameter Store** | 1 parameter | $0 (free) |
| **EventBridge Rules** | 4 invocations/month | $0 (free tier) |
| **Total** | | **~$0.51/month** |

**Production:** Similar costs (within free tier for moderate traffic)

**Cost Optimization:**
- MaxMind GeoLite2: Free (unlimited)
- Static Postal DB: Zero cost per request
- No external API calls: Zero usage-based costs
- Lambda free tier: 1M requests/month

**Comparison to Nominatim (if we had kept it):**
- Nominatim: Free but rate-limited (1 req/s)
- Would require caching or DynamoDB ($5-10/month)
- External dependency risk (SLA, uptime)

---

## Common Issues

### 1. "MaxMind database not available"

**Cause:** Layer not deployed or path incorrect

**Fix:**
```bash
# Check if Layer exists
aws lambda list-layer-versions --layer-name pricofy-maxmind-geolite2-dev

# Trigger initial MaxMind DB download (creates Layer)
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  response.json

# Wait 30 seconds, then redeploy service stack
make deploy-quick ENV=dev
```

### 2. "MaxMind license key not configured in SSM"

**Cause:** SSM parameter missing or incorrect

**Fix:**
```bash
# Create/update SSM parameter
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString \
  --overwrite
```

### 3. "Postal code not found"

**Cause:** Postal code not in database (only Spanish postal codes supported)

**Solution:**
- Verify postal code is valid Spanish format (5 digits, 01000-52999)
- Check `src/data/postal-codes-es.json` for coverage
- For non-Spanish postal codes, use different geocoding service

### 4. Cold start too slow (>500ms)

**Current:** ~200-500ms (loading 70MB DB into memory)

**Optimizations:**
1. Increase memory to 1024MB (faster cold start, +$0.01/month)
2. Provisioned concurrency (overkill for low traffic, +$10/month)
3. Keep Lambda warm with EventBridge (ping every 5 minutes)

### 5. EventBridge not triggering MaxMind updater

**Check schedule:**
```bash
aws events describe-rule --name PricofyMaxMindUpdaterRule-dev
```

**Manual trigger:**
```bash
make trigger-update-dev
```

---

## Maintenance

### Update MaxMind Database

**Automatic:** Weekly via EventBridge (Wednesdays 3am UTC)

**Manual:**
```bash
# Development
make trigger-update-dev

# Production
make trigger-update-prod
```

**Verify update:**
```bash
# Check Layer versions
aws lambda list-layer-versions --layer-name pricofy-maxmind-geolite2-dev

# Check CloudWatch logs
aws logs tail /aws/lambda/pricofy-maxmind-updater-dev --follow
```

### Update Postal Codes Database

**Frequency:** As needed (GeoNames updates quarterly)

**Process:**
```bash
# 1. Download latest GeoNames data
cd scripts
curl -O http://download.geonames.org/export/zip/ES.zip
unzip ES.zip

# 2. Regenerate postal codes JSON
node convert-postal-codes.js

# 3. Commit updated file
git add src/data/postal-codes-es.json
git commit -m "chore: update Spanish postal codes database"

# 4. Deploy
make deploy ENV=dev
```

### Code Updates

**Via GitHub Actions (recommended):**
- Push to `develop` branch → Auto-deploy to DEV
- Manual dispatch → Deploy to PROD

**Via Makefile (manual):**
```bash
make deploy ENV=dev
```

---

## Code Quality & Refactoring (November 2024)

### Architecture Improvements

**1. Hexagonal Architecture** - Clean separation of handlers, services, and providers
**2. Logger Utility** - Structured JSON logging for CloudWatch Insights
**3. Custom Error Hierarchy** - 6 error types for better categorization
**4. Constants Module** - Centralized configuration values
**5. Provider Interfaces** - Dependency inversion for testability

### Code Quality Metrics

**SonarCloud:**
- Issues: 0 (clean)
- Code Duplication: <1%
- Cognitive Complexity: <10 avg
- Security Hotspots: 0

**Test Coverage:**
- Overall: 70.09%
- Handlers: 60.43% (update-maxmind-db is infrastructure)
- Providers: 72-89%
- Services: 83.33%
- Utils: 78.57%

### Documentation Suite

**Complete documentation (3,392 lines):**
- `README.md` - Overview, features, API docs (494 lines)
- `CLAUDE.md` - This file (679 lines)
- `CHANGELOG.md` - Version history (36 lines)
- `.cursorrules` - Code quality rules (511 lines)
- `Makefile` - Deployment automation (185 lines)
- `docs/ARCHITECTURE.md` - Architecture guide (403 lines)
- `docs/CONTRACTS.md` - API contracts (218 lines)
- `docs/DEVELOPMENT.md` - Development guide (400 lines)
- `docs/MAXMIND_SETUP.md` - MaxMind setup (241 lines)
- `docs/POSTAL_CODES.md` - Postal DB docs (225 lines)
- `infrastructure/README.md` - Infrastructure guide (615 lines)

---

## Related Projects

- **pricofy-api** - Main API Gateway (invokes this service via Lambda)
- **pricofy-frontend** - Flutter frontend (consumes via pricofy-api)
- **pricofy-infra** - Shared infrastructure (IAM roles, OIDC, CDK bootstrap)

---

**Last Updated:** November 18, 2025  
**Version:** 2.0.0  
**Status:** ✅ Production-ready

**Key Changes from v1.0:**
- ❌ Removed Nominatim (external API dependency)
- ✅ Added static Spanish postal codes database (11,150 entries)
- ✅ Added reverse geocoding with Haversine distance
- ✅ Implemented hexagonal architecture
- ✅ Added structured logging and custom errors
- ✅ Automated MaxMind updates via EventBridge
- ✅ Comprehensive documentation and testing
