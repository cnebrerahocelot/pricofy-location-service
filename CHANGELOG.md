# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2025-11-18

### Added
- Hexagonal architecture implementation (handlers, services, providers layers)
- Custom error classes (6 types: LocationError, ProviderUnavailableError, InvalidCoordinatesError, PostalCodeNotFoundError, RateLimitExceededError, ThirdPartyAPIError)
- Structured logging utility (CloudWatch Insights compatible)
- Professional Makefile with 10 targets (install, build, test, verify, deploy, deploy-quick, clean)
- Pre-deployment verification script (`.github/scripts/verify-deployment-ready.sh`)
- Coverage threshold enforcement (80% global, 80% for handlers)
- SonarCloud integration (sonar-project.properties updated)
- .cursorrules for AI assistant guidance
- CHANGELOG.md for version tracking

### Changed
- Tests moved from `src/__tests__/` to `test/` directory (proper separation)
- Jest configuration updated (roots: test/, thresholds increased to 80%)
- Build process simplified (uses `tsc` instead of esbuild, handled by Makefile)
- Infrastructure CDK stack updated (handlers path: `dist/handlers/` → `dist/`)
- GitHub Actions workflow refactored (uses Makefile, includes verification step)
- package.json scripts simplified (build, test, lint only)
- sonar-project.properties updated (test directory: `test/`, version auto-read)

### Removed
- Nominatim provider and handler (deprecated, replaced by static postal code database)
- Handler `geocode.ts` (deprecated)
- Lambda function `geocode` from CDK stack
- CloudFormation exports for geocode function
- Test `geocode.test.ts`
- All references to Nominatim in code and documentation
- Constants related to Nominatim (NOMINATIM_BASE_URL, NOMINATIM_TIMEOUT_MS, NOMINATIM_USER_AGENT)
- Old `lib/` directory (moved to `utils/` and `types/`)
- Compiled files from infrastructure/src/ (removed from repository)

### Fixed
- Postal code provider path resolution (works correctly in Lambda runtime)
- CDK stack handler paths (now use `dist/` with `handlers/` prefix)
- Test imports (updated to use `src/` prefix from `test/` directory)

## [1.0.0] - 2024-11-14

### Added
- Initial release
- IP geolocation using MaxMind GeoLite2-City
- Spanish postal code geocoding (static database)
- Reverse geocoding (coordinates → postal code)
- MaxMind Layer auto-updater (weekly EventBridge schedule)

