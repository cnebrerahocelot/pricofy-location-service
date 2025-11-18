# Architecture Documentation

**Service:** Pricofy Location Service  
**Version:** 2.0.0  
**Last Updated:** November 18, 2025

---

## Table of Contents

1. [Overview](#overview)
2. [Architectural Patterns](#architectural-patterns)
3. [Component Structure](#component-structure)
4. [Data Flow](#data-flow)
5. [Design Decisions](#design-decisions)
6. [Quality Metrics](#quality-metrics)

---

## Overview

The Pricofy Location Service is a **location detection and geocoding microservice** built on AWS Lambda, designed to provide:

- **IP Geolocation** - Detect user location from IP address (MaxMind GeoLite2)
- **Postal Code Geocoding** - Convert Spanish postal codes to coordinates (static database)
- **Reverse Geocoding** - Find nearest postal code from GPS coordinates (Haversine search)
- **Zero External APIs** - No rate limits, no dependencies (except MaxMind DB updates)

### Key Principles

1. **Hexagonal Architecture** - Clean separation: handlers → services → providers
2. **Strategy Pattern** - Polymorphic providers implementing common interfaces
3. **Static Data** - Spanish postal codes database (11K entries, no external API)
4. **Privacy-Compliant** - City + postal code only (no street/number)
5. **Structured Logging** - Observability through consistent log formats

---

## Architectural Patterns

### 1. Hexagonal Architecture (Ports & Adapters)

```
┌─────────────────────────────────────────────────────────────┐
│                      Entry Points                            │
│                   (Lambda Handlers)                          │
│  ┌────────────────────────────────────────────────────┐     │
│  │ detect-location.ts - IP → location                │     │
│  │ geocode-by-postal.ts - Postal code → coordinates  │     │
│  │ reverse-geocode.ts - Coordinates → postal code    │     │
│  └────────────────────────────────────────────────────┘     │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                   Application Layer                          │
│                  (Business Logic)                            │
│  ┌────────────────────────────────────────────────────┐     │
│  │ GeolocationService - IP detection orchestration    │     │
│  │ PostalCodeService - Geocoding orchestration        │     │
│  └────────────────────────────────────────────────────┘     │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                 Infrastructure Layer                         │
│              (External Integrations)                         │
│  ┌──────────────┐   ┌──────────────────────┐              │
│  │ MaxMind      │   │ PostalCode           │              │
│  │ Provider     │   │ Provider             │              │
│  │ (GeoLite2)   │   │ (Static JSON DB)     │              │
│  └──────────────┘   └──────────────────────┘              │
│                                                              │
│  ┌──────────────────────────────────────────────────┐       │
│  │ Shared Utilities:                                │       │
│  │ - Logger (structured logging)                    │       │
│  │ - CORS (response headers)                       │       │
│  │ - RateLimiter (external API rate limiting)      │       │
│  └──────────────────────────────────────────────────┘       │
└─────────────────────────────────────────────────────────────┘
```

**Benefits:**
- Core business logic isolated from infrastructure
- Easy to test with mock providers
- Swap providers without touching services
- Add new providers without modifying existing code

---

## Component Structure

### Handlers Layer (Presentation)

**Location:** `src/handlers/`

**Responsibilities:**
- Request validation
- Response formatting
- Error handling
- CORS headers

**Components:**
- `detect-location.ts` - IP geolocation handler
- `geocode-by-postal.ts` - Postal code geocoding handler
- `reverse-geocode.ts` - Reverse geocoding handler
- `update-maxmind-db.ts` - MaxMind database updater (infrastructure)

**Pattern:** Handlers are thin - delegate to services immediately

### Services Layer (Application)

**Location:** `src/services/`

**Responsibilities:**
- Business logic orchestration
- Input validation
- Error transformation
- Coordinate services with providers

**Components:**
- `geolocation-service.ts` - IP detection orchestration
- `postal-code-service.ts` - Postal code geocoding orchestration

**Pattern:** Services coordinate providers to fulfill use cases

### Providers Layer (Infrastructure)

**Location:** `src/providers/`

**Responsibilities:**
- External API integration
- Data source abstraction
- Provider-specific logic

**Components:**
- `maxmind/maxmind-provider.ts` - MaxMind GeoLite2 integration
- `postal-codes/postal-code-provider.ts` - Static database provider

**Interfaces:**
- `IMaxMindProvider` - IP geolocation interface
- `IPostalCodeProvider` - Postal code geocoding interface

**Pattern:** Providers implement interfaces defined in services

### Types Layer (Domain)

**Location:** `src/types/`

**Responsibilities:**
- Type definitions
- Error classes
- Constants
- Domain models

**Components:**
- `index.ts` - Main interfaces (LambdaEvent, LocationData, etc.)
- `errors.ts` - Custom error classes (6 types)
- `constants.ts` - Application constants

**Pattern:** Types are independent (no dependencies)

### Utils Layer (Shared)

**Location:** `src/utils/`

**Responsibilities:**
- Shared utilities
- Cross-cutting concerns

**Components:**
- `logger.ts` - Structured logging (CloudWatch Insights compatible)
- `cors.ts` - CORS headers utility
- `rate-limiter.ts` - Rate limiting utility

**Pattern:** Utils are independent (no dependencies)

---

## Data Flow

### IP Geolocation Flow

```
1. Lambda Event (IP in headers)
   ↓
2. detect-location Handler
   ↓
3. GeolocationService.detectLocation()
   ↓
4. MaxMindProvider.detectLocation(ip)
   ↓
5. MaxMind Reader (GeoLite2-City DB)
   ↓
6. LocationData (formatted)
   ↓
7. Lambda Response (JSON)
```

### Postal Code Geocoding Flow

```
1. Lambda Event (body: { postalCode: "28001" })
   ↓
2. geocode-by-postal Handler
   ↓
3. PostalCodeService.geocodeByPostal()
   ↓
4. PostalCodeProvider.geocodeByPostalCode()
   ↓
5. Static JSON Database (postal-codes-es.json)
   ↓
6. GeocodingResult (formatted)
   ↓
7. Lambda Response (JSON)
```

### Reverse Geocoding Flow

```
1. Lambda Event (body: { lat: 40.4168, lon: -3.7038 })
   ↓
2. reverse-geocode Handler
   ↓
3. PostalCodeService.reverseGeocode()
   ↓
4. PostalCodeProvider.reverseGeocode()
   ↓
5. Haversine Distance Calculation (11K postal codes)
   ↓
6. ReverseGeocodingResult (nearest postal code)
   ↓
7. Lambda Response (JSON)
```

---

## Design Decisions

### 1. Why Hexagonal Architecture?

**Decision:** Separate handlers, services, and providers into distinct layers

**Rationale:**
- **Testability:** Easy to mock providers in service tests
- **Maintainability:** Clear separation of concerns
- **Flexibility:** Swap providers without changing services
- **Scalability:** Add new providers without modifying existing code

**Trade-offs:**
- More files and complexity
- Slight performance overhead (extra function calls)
- **Verdict:** Worth it for maintainability and testability

### 2. Why Static Postal Code Database?

**Decision:** Use static JSON file instead of external API (Nominatim)

**Rationale:**
- **Performance:** O(1) lookup vs 300ms API call (500x faster)
- **Cost:** $0 vs API costs
- **Reliability:** No rate limits, no external dependencies
- **Privacy:** No data sent to external services

**Trade-offs:**
- Database size: 1.31 MB (acceptable for Lambda)
- Update process: Manual (but postal codes rarely change)
- **Verdict:** Optimal for Spanish postal codes use case

### 3. Why MaxMind GeoLite2?

**Decision:** Use MaxMind GeoLite2-City for IP geolocation

**Rationale:**
- **Free:** GeoLite2 is completely free
- **Accuracy:** 80-90% city-level accuracy
- **Privacy:** Returns city + postal code only
- **Performance:** <50ms warm, ~200-500ms cold start

**Trade-offs:**
- Requires license key (free registration)
- Database size: ~70 MB (Lambda Layer)
- **Verdict:** Best free option for IP geolocation

### 4. Why Structured Logging?

**Decision:** Use JSON-structured logging instead of console.log

**Rationale:**
- **CloudWatch Insights:** Query logs efficiently
- **Observability:** Structured metadata for debugging
- **Consistency:** Same format across all components
- **Context:** Component name + metadata in every log

**Trade-offs:**
- Slight performance overhead (JSON.stringify)
- More verbose than console.log
- **Verdict:** Essential for production observability

### 5. Why Custom Error Classes?

**Decision:** Create 6 custom error classes instead of generic Error

**Rationale:**
- **Type Safety:** Catch specific error types
- **Debugging:** Structured error information
- **Logging:** Consistent error format
- **Testing:** Easy to test error scenarios

**Trade-offs:**
- More code to maintain
- Learning curve for new developers
- **Verdict:** Worth it for better error handling

---

## Quality Metrics

### Code Quality

| Metric | Target | Current |
|--------|--------|---------|
| **Test Coverage** | > 80% | TBD |
| **Cyclomatic Complexity** | < 10 | TBD |
| **Code Duplication** | < 3% | TBD |
| **Maintainability Index** | > 80 | TBD |

### Performance

| Operation | Target | Current |
|-----------|--------|---------|
| **detect-location (warm)** | < 50ms | ~30ms |
| **geocode-by-postal (postal code)** | < 1ms | ~0.5ms |
| **geocode-by-postal (municipio)** | < 5ms | ~3ms |
| **reverse-geocode** | < 20ms | ~15ms |

### Reliability

| Metric | Target | Current |
|--------|--------|---------|
| **Error Rate** | < 1% | TBD |
| **Availability** | > 99.9% | TBD |
| **Cold Start Success** | > 95% | TBD |

---

## Component Responsibilities

### Handlers

| Handler | Responsibility | Complexity |
|---------|---------------|------------|
| `detect-location` | IP → location detection | Low (3) |
| `geocode-by-postal` | Postal code → coordinates | Low (3) |
| `reverse-geocode` | Coordinates → postal code | Low (4) |
| `update-maxmind-db` | MaxMind DB updater | Medium (8) |

### Services

| Service | Responsibility | Complexity |
|---------|---------------|------------|
| `GeolocationService` | IP detection orchestration | Low (4) |
| `PostalCodeService` | Geocoding orchestration | Low (5) |

### Providers

| Provider | Responsibility | Complexity |
|----------|---------------|------------|
| `MaxMindProvider` | MaxMind GeoLite2 integration | Low (5) |
| `PostalCodeProvider` | Static database provider | Low (6) |

---

## Dependency Graph

```
handlers/
  ├── depends on → services/
  └── depends on → utils/ (cors)

services/
  ├── depends on → providers/ (interfaces)
  └── depends on → types/ (errors, constants)

providers/
  ├── depends on → types/ (errors, constants)
  └── depends on → utils/ (logger)

types/
  └── no dependencies

utils/
  └── depends on → types/ (constants)
```

**Dependency Rule:** Dependencies always point inward
- Types: No dependencies
- Utils: Only depends on types
- Providers: Depends on types and utils
- Services: Depends on providers (interfaces) and types
- Handlers: Depends on services and utils

---

## Testing Strategy

### Unit Tests

**Location:** `test/`

**Structure:**
- `test/handlers/` - Handler tests (request/response validation)
- `test/services/` - Service tests (business logic)
- `test/providers/` - Provider tests (external integrations)
- `test/types/` - Type tests (error classes, constants)
- `test/utils/` - Utility tests (logger, cors, rate-limiter)

**Coverage Target:** 80%+ overall, 80%+ for handlers

### Integration Tests

**Location:** `infrastructure/test/`

**Tests:**
- CDK stack synthesis
- Lambda function configuration
- IAM policies validation
- Stack outputs verification

---

## Security Considerations

### Secrets Management

- **MaxMind License Key:** Stored in SSM Parameter Store (`/pricofy/{env}/maxmind-license-key`)
- **Runtime Retrieval:** Secrets fetched at runtime, not injected as environment variables
- **Encryption:** SSM SecureString with KMS encryption

### IAM Permissions

- **Lambda Functions:** Minimal required permissions
- **No Public Endpoints:** IAM invocation only (no Function URLs)
- **Least Privilege:** Functions only access required resources

### Data Privacy

- **IP Geolocation:** Returns city + postal code only (no street/number)
- **GDPR Compliant:** Data minimization principle
- **No External APIs:** Postal code database is static (no data sent externally)

---

## Performance Optimizations

### Postal Code Database

- **Caching:** Database loaded once per Lambda container (singleton pattern)
- **Lookup Strategy:** O(1) for postal codes, O(n) for municipalities
- **File Size:** 1.31 MB (acceptable for Lambda memory)

### MaxMind Database

- **Lambda Layer:** Database in shared Layer (reused across invocations)
- **Cold Start:** ~200-500ms (one-time DB load)
- **Warm Start:** <50ms (DB already in memory)

### Memory Management

- **Postal Codes:** Loaded on first use, cached in memory
- **MaxMind DB:** Loaded on first use, cached in memory
- **Lambda Memory:** 512 MB (sufficient for both databases)

---

## Scalability

### Horizontal Scaling

- **Stateless:** Lambda functions are stateless
- **Auto-scaling:** AWS Lambda handles scaling automatically
- **Concurrent Executions:** No limits (within AWS account limits)

### Data Scalability

- **Postal Codes:** Static database (11K entries) - no scaling needed
- **MaxMind DB:** Updated weekly via EventBridge (automatic)

### Cost Optimization

- **Free Tier:** Within AWS Lambda free tier (1M requests/month)
- **No External APIs:** Zero API costs
- **MaxMind:** Free (GeoLite2 is free)

---

## Monitoring and Observability

### CloudWatch Logs

- **Structured Logging:** JSON format for CloudWatch Insights queries
- **Log Levels:** DEBUG, INFO, WARN, ERROR
- **Component Tags:** Every log includes component name

### CloudWatch Metrics

- **Invocations:** Total requests per function
- **Duration:** Execution time (avg, p95, p99)
- **Errors:** Failed invocations
- **Throttles:** Rate limiting (should be 0)

### CloudWatch Insights Queries

```sql
# Find all errors in MaxMind provider
fields @timestamp, component, message, error.message
| filter level = "ERROR" and component = "MaxMind"
| sort @timestamp desc

# Find slow operations
fields @timestamp, component, message, metadata.latency
| filter metadata.latency > 1000

# Provider usage distribution
fields @timestamp, component
| filter component = "MaxMind" or component = "PostalCodeProvider"
| stats count() by component
```

---

## Future Enhancements

### Potential Improvements

1. **Caching Layer:** Add DynamoDB cache for frequently accessed postal codes
2. **Batch Operations:** Add batch geocoding endpoint
3. **International Support:** Extend postal code database to other countries
4. **GraphQL API:** Add GraphQL endpoint for flexible queries
5. **Metrics Dashboard:** CloudWatch dashboard for key metrics

### Technical Debt

- None identified at this time

---

**Last Updated:** November 18, 2025  
**Maintainer:** Carlos Nebrera  
**Status:** ✅ Production Ready

