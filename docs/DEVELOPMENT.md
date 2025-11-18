# Development Guide

**Service:** Pricofy Location Service  
**Version:** 2.0.0  
**Last Updated:** November 18, 2025

---

## Table of Contents

1. [Local Setup](#local-setup)
2. [Development Workflow](#development-workflow)
3. [Testing](#testing)
4. [Code Style Guidelines](#code-style-guidelines)
5. [Troubleshooting](#troubleshooting)

---

## Local Setup

### Prerequisites

- **Node.js:** 20.x or higher
- **npm:** 9.x or higher
- **AWS CLI:** Configured with credentials (for deployment)
- **TypeScript:** 5.3.3 or higher

### Initial Setup

```bash
# Clone repository
git clone <repository-url>
cd pricofy-location-service

# Install dependencies
make install

# Build TypeScript
make build

# Run tests
make test
```

### Environment Variables

**Local Development:**
- `LOG_LEVEL=DEBUG` - Enable debug logs (optional)
- `ENVIRONMENT=dev` - Environment identifier (optional)

**No API keys needed** - Service uses static database and MaxMind (Layer in Lambda)

---

## Development Workflow

### 1. Make Changes

Edit TypeScript files in `src/`:
- `src/handlers/` - Lambda handlers
- `src/services/` - Business logic
- `src/providers/` - External integrations
- `src/types/` - Type definitions
- `src/utils/` - Shared utilities

### 2. Build

```bash
make build
```

**What it does:**
- Compiles TypeScript (`tsc`)
- Copies postal codes database to `dist/data/`
- Copies package.json to `dist/`
- Installs production dependencies in `dist/node_modules/`

### 3. Test

```bash
make test
```

**What it does:**
- Runs application tests (Jest)
- Runs infrastructure tests (CDK)
- Generates coverage report (`coverage/lcov.info`)

### 4. Lint

```bash
npm run lint
```

**What it checks:**
- TypeScript strict mode compliance
- ESLint rules
- Code style consistency

### 5. Deploy (if needed)

```bash
# Safe deployment (includes tests)
make deploy ENV=dev

# Quick deployment (skips tests)
make deploy-quick ENV=dev
```

---

## Testing

### Running Tests

```bash
# Run all tests
npm test

# Run with coverage
npm test -- --coverage

# Run specific test file
npm test -- test/handlers/detect-location.test.ts

# Watch mode
npm test -- --watch
```

### Test Structure

```
test/
├── handlers/        # Handler tests (request/response validation)
├── services/        # Service tests (business logic)
├── providers/       # Provider tests (external integrations)
├── types/           # Type tests (error classes, constants)
└── utils/           # Utility tests (logger, cors, rate-limiter)
```

### Writing Tests

**Example Handler Test:**
```typescript
import { handler } from '../../src/handlers/detect-location';
import { MaxMindProvider } from '../../src/providers/maxmind/maxmind-provider';

jest.mock('../../src/providers/maxmind/maxmind-provider');

describe('detect-location handler', () => {
  it('should detect location successfully', async () => {
    const mockEvent = {
      headers: { 'x-forwarded-for': '192.168.1.1' },
    };

    const response = await handler(mockEvent as any);

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      success: true,
      location: expect.objectContaining({
        ip: '192.168.1.1',
        city: expect.any(String),
      }),
    });
  });
});
```

### Coverage Requirements

- **Global:** 80%+ (branches, functions, lines, statements)
- **Handlers:** 80%+ (branches, functions, lines, statements)

**Check coverage:**
```bash
npm test -- --coverage
open coverage/lcov-report/index.html
```

---

## Code Style Guidelines

### TypeScript

- **Strict Mode:** Enabled (no `any` without explicit reason)
- **Interfaces:** Prefer interfaces over types for public APIs
- **Type Guards:** Use type guards for runtime type checking
- **Imports:** Use absolute imports when possible (`@/` alias)

### Naming Conventions

- **Functions/Variables:** camelCase (`detectLocation`, `postalCode`)
- **Classes:** PascalCase (`MaxMindProvider`, `GeolocationService`)
- **Constants:** UPPER_SNAKE_CASE (`MAXMIND_DB_PATH`, `POSTAL_CODE_REGEX`)
- **Interfaces:** PascalCase with `I` prefix (`IMaxMindProvider`)

### Documentation

- **JSDoc:** All public functions and classes
- **Comments:** Explain "why", not "what"
- **English:** All code, comments, and documentation in English

### Error Handling

- **Custom Errors:** Always use custom error classes from `src/types/errors.ts`
- **Error Propagation:** Don't swallow errors - propagate with context
- **Logging:** Always log errors with `Logger.error()`

### Logging

- **Structured Logging:** Always use `Logger` utility (never `console.log`)
- **Log Levels:**
  - `Logger.debug()` - Detailed debugging (only when LOG_LEVEL=DEBUG)
  - `Logger.info()` - Important state changes
  - `Logger.warn()` - Recoverable issues
  - `Logger.error()` - Failures and exceptions
- **Metadata:** Include contextual information in logs

---

## Troubleshooting

### 1. Build Fails

**Error:** `TypeScript compilation errors`

**Solution:**
```bash
# Check TypeScript errors
npx tsc --noEmit

# Fix errors and rebuild
make build
```

### 2. Tests Fail

**Error:** `Test failures`

**Solution:**
```bash
# Run tests with verbose output
npm test -- --verbose

# Run specific failing test
npm test -- test/handlers/detect-location.test.ts

# Check coverage to identify untested code
npm test -- --coverage
```

### 3. MaxMind Database Not Found

**Error:** `MaxMind database not available at /opt/nodejs/GeoLite2-City.mmdb`

**Solution:**
- This error only occurs in Lambda (not locally)
- Verify MaxMind Layer is deployed:
  ```bash
  aws lambda list-layer-versions --layer-name pricofy-maxmind-geolite2-dev
  ```
- If missing, trigger updater Lambda:
  ```bash
  aws lambda invoke --function-name pricofy-maxmind-updater-dev response.json
  ```

### 4. Postal Code Database Not Found

**Error:** `Cannot find module '../data/postal-codes-es.json'`

**Solution:**
- Verify database file exists: `src/data/postal-codes-es.json`
- Rebuild to copy database to dist:
  ```bash
  make build
  ```
- Check that Makefile copies database during build

### 5. Import Errors

**Error:** `Cannot find module '../utils/logger'`

**Solution:**
- Check import paths (use relative paths from current file)
- Verify file structure matches imports
- Rebuild TypeScript:
  ```bash
  make build
  ```

### 6. Coverage Below Threshold

**Error:** `Coverage threshold not met`

**Solution:**
- Identify uncovered code:
  ```bash
  npm test -- --coverage
  open coverage/lcov-report/index.html
  ```
- Add tests for uncovered code
- Focus on handlers and services (critical paths)

### 7. Linter Errors

**Error:** `ESLint errors`

**Solution:**
```bash
# Check linter errors
npm run lint

# Auto-fix (if possible)
npm run lint -- --fix

# Fix manually and re-check
npm run lint
```

---

## Adding New Features

### Adding a New Handler

1. **Create handler file:** `src/handlers/new-handler.ts`
2. **Create service:** `src/services/new-service.ts` (if needed)
3. **Create provider:** `src/providers/new-provider/new-provider.ts` (if needed)
4. **Add tests:** `test/handlers/new-handler.test.ts`
5. **Update CDK stack:** Add Lambda function in `infrastructure/lib/location-service-stack.ts`
6. **Update documentation:** Add to README.md and CONTRACTS.md

### Adding a New Provider

1. **Create provider interface:** Define in service layer
2. **Create provider implementation:** `src/providers/new-provider/new-provider.ts`
3. **Add tests:** `test/providers/new-provider.test.ts`
4. **Update service:** Use new provider in service layer

### Adding a New Error Type

1. **Add error class:** `src/types/errors.ts`
2. **Add tests:** `test/types/errors.test.ts`
3. **Update documentation:** Add to ARCHITECTURE.md

---

## Performance Debugging

### Enable Debug Logs

```bash
export LOG_LEVEL=DEBUG
npm test
```

### Profile Lambda Execution

```bash
# Invoke Lambda and check CloudWatch logs
aws lambda invoke \
  --function-name pricofy-location-detect-dev \
  --payload '{"headers": {"x-forwarded-for": "192.168.1.1"}}' \
  response.json

# View logs
aws logs tail /aws/lambda/pricofy-location-detect-dev --follow
```

### Check Coverage

```bash
# Generate coverage report
npm test -- --coverage

# View HTML report
open coverage/lcov-report/index.html
```

---

## Code Review Checklist

Before submitting code:

- [ ] All tests pass (`make test`)
- [ ] Coverage meets threshold (80%+)
- [ ] Linter passes (`npm run lint`)
- [ ] No `console.log` (use `Logger` instead)
- [ ] Custom errors used (not generic `Error`)
- [ ] JSDoc comments added
- [ ] Constants used (no magic numbers/strings)
- [ ] TypeScript strict mode compliant
- [ ] Documentation updated (if needed)

---

**Last Updated:** November 18, 2025  
**Maintainer:** Carlos Nebrera

