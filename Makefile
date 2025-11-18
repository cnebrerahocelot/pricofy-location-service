# ========================================
# Makefile - Pricofy Location Service
# ========================================
#
# Purpose: Automate common development tasks
#
# Available targets:
#   help         → Show this help message (default)
#   install      → Install dependencies
#   build        → Build Lambda package (TypeScript + data files)
#   test         → Run all tests (application + infrastructure)
#   deploy       → Build + deploy to AWS via CDK
#   clean        → Remove build artifacts and dependencies
#
# Typical workflows:
#   Development:  make clean && make install && make build && make test
#   Deployment:   make deploy
#   CI/CD:        make clean && make install && make build && make test
#
# ========================================

.PHONY: help install build test deploy deploy-quick verify clean

# Default target: show help
.DEFAULT_GOAL := help

# Default environment for deployment
ENV ?= dev

# ========================================
# Help - Show Available Targets
# ========================================
# Displays all targets with their descriptions
# Descriptions are extracted from inline comments (##)
help: ## Show this help message
	@echo 'Usage: make [target]'
	@echo ''
	@echo 'Available targets:'
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

# ========================================
# Install - Install Dependencies
# ========================================
# What it does:
#   1. Installs application dependencies (package.json)
#   2. Installs infrastructure dependencies (infrastructure/package.json)
#
# Dependencies installed:
#   - Application: TypeScript, Jest, AWS SDKs, MaxMind SDK
#   - Infrastructure: AWS CDK, CDK libraries, constructs
#
# When to use:
#   - First time setup
#   - After pulling changes that modify package.json
#   - After running 'make clean'
install: ## Install dependencies
	@echo "📦 Installing dependencies..."
	npm install
	cd infrastructure && npm install

# ========================================
# Build - Build Lambda Package
# ========================================
# What it does:
#   1. Compiles TypeScript → JavaScript (src/ → dist/)
#   2. Copies postal codes database (src/data/ → dist/data/)
#   3. Copies package.json to dist/ (for Lambda to read dependencies)
#   4. Installs production-only dependencies in dist/node_modules/
#
# Output: dist/ directory ready for Lambda deployment
#   dist/
#   ├── handlers/         → Compiled Lambda handlers
#   ├── services/         → Compiled services
#   ├── providers/        → Compiled providers
#   ├── types/            → Compiled types
#   ├── utils/            → Compiled utilities
#   ├── data/             → Postal codes database (copied)
#   ├── node_modules/     → Production dependencies
#   └── package.json      → Package metadata
#
# Package size: ~10MB (optimized for Lambda)
#
# Why separate build?
#   - Excludes devDependencies (Jest, TypeScript, etc.) → smaller package
#   - Faster Lambda cold starts
#   - Lower deployment time
build: ## Build for Lambda (TypeScript + data + deps)
	@echo "🔨 Building..."
	@echo "  → Compiling TypeScript..."
	npm run build
	@echo "  → Copying postal codes database..."
	mkdir -p dist/data
	cp src/data/postal-codes-es.json dist/data/
	@echo "  → Copying package.json..."
	cp package.json dist/
	@echo "  → Installing production dependencies..."
	cd dist && npm install --production --no-package-lock
	@echo "✅ Build complete - Lambda package ready in dist/"

# ========================================
# Test - Run All Tests
# ========================================
# What it does:
#   1. Runs application unit tests (Jest)
#   2. Runs infrastructure tests (CDK stack tests)
#   3. Generates coverage report (coverage/lcov.info)
#
# Application tests:
#   - Handler implementations (detect-location, geocode-by-postal, reverse-geocode)
#   - Service layer (geolocation-service, postal-code-service)
#   - Provider implementations (MaxMind, PostalCode)
#   - Utilities (logger, cors, rate-limiter)
#   - Types (errors, constants)
#
# Infrastructure tests:
#   - CDK stack synthesis validation
#   - Lambda configuration verification
#   - IAM policies validation
#   - Stack outputs verification
#
# Coverage requirements:
#   - Overall: > 80%
#   - Handlers: > 80%
#
# Exit codes:
#   0 → All tests passed
#   1 → Tests failed (CI/CD will fail)
test: ## Run all tests (application + infrastructure)
	@echo "🧪 Running application tests..."
	npm test || exit 1
	@echo "🧪 Running infrastructure tests..."
	@if [ -f "infrastructure/package.json" ] && grep -q '"test"' infrastructure/package.json; then \
		cd infrastructure && npm test || exit 1; \
	else \
		echo "⚠️  No infrastructure tests configured, skipping..."; \
	fi
	@echo "✅ All tests passed"

# ========================================
# Verify - Verify Deployment Prerequisites
# ========================================
# What it checks:
#   1. AWS CLI configured
#   2. SSM Parameters exist (MAXMIND_LICENSE_KEY)
#   3. CDK Bootstrap complete
#   4. GitHub OIDC provider configured
#   5. GitHub Actions IAM role exists
#
# Usage:
#   make verify           # Verify dev environment
#   make verify ENV=prod  # Verify prod environment
#
# This is useful to run BEFORE deploying to catch missing prerequisites
verify: ## Verify deployment prerequisites
	@echo "🔍 Verifying deployment prerequisites for $(ENV)..."
	@if [ -f ".github/scripts/verify-deployment-ready.sh" ]; then \
		.github/scripts/verify-deployment-ready.sh $(ENV); \
	else \
		echo "⚠️  Verification script not found. Run manually:"; \
		echo "   aws ssm get-parameter --name /pricofy/$(ENV)/maxmind-license-key --with-decryption"; \
	fi

# ========================================
# Deploy - Safe Deployment (Recommended)
# ========================================
# What it does (COMPLETE PROCESS):
#   1. Clean: Removes all build artifacts (dist/, node_modules/, etc.)
#   2. Install: Installs fresh dependencies (app + infrastructure)
#   3. Build: Compiles Lambda code (src/ → dist/)
#   4. Test: Runs full test suite (blocks deployment if tests fail)
#   5. Deploy: Compiles CDK and deploys to AWS
#
# This is the SAFE way to deploy:
#   - Ensures no stale artifacts
#   - Validates code with tests before deploying
#   - Fresh dependency installation
#   - Reproducible builds
#
# Note: Both builds are INDEPENDENT:
#   - Application build: src/ → dist/ (Lambda code that gets deployed)
#   - Infrastructure build: infrastructure/ → infrastructure/dist/ (CDK metadata, NOT deployed)
#
# Usage:
#   make deploy                     # Safe deploy to dev (recommended)
#   make deploy ENV=prod            # Safe deploy to prod
#   make deploy-quick               # Skip clean/test (use with caution)
#
# What gets deployed:
#   - Lambda functions (detect-location, geocode-by-postal, reverse-geocode)
#   - MaxMind Layer (created by updater Lambda)
#   - IAM roles and policies
#   - CloudWatch log groups
#
# Prerequisites:
#   - AWS CLI configured (aws configure)
#   - SSM Parameters created (/pricofy/dev/MAXMIND_LICENSE_KEY)
#   - CDK bootstrapped (see .github/scripts/verify-deployment-ready.sh)
#
# Tip: Run verification script first:
#   .github/scripts/verify-deployment-ready.sh dev
deploy: clean install build test ## Safe deployment (clean + test + deploy)
	@echo ""
	@echo "🚀 Starting SAFE deployment to $(ENV)..."
	@echo "  → All artifacts cleaned ✓"
	@echo "  → Dependencies installed ✓"
	@echo "  → Code compiled ✓"
	@echo "  → Tests passed ✓"
	@echo ""
	@$(MAKE) deploy-quick ENV=$(ENV)

# ========================================
# Deploy Quick - Fast Deployment (Use with Caution)
# ========================================
# Skips clean and test steps for faster iteration during development
# Use this ONLY when:
#   - You've already run tests locally
#   - You're iterating quickly on infrastructure changes
#   - You know there are no stale artifacts
#
# For production deploys, ALWAYS use 'make deploy' (not this)
deploy-quick: ## Quick deploy (skips clean/test - use with caution)
	@echo "⚡ Quick deployment to $(ENV) (skipping clean/test)..."
	@if [ -z "$$CDK_DEFAULT_ACCOUNT" ]; then \
		echo "⚠️  CDK_DEFAULT_ACCOUNT not set, CDK will use default AWS credentials"; \
	fi
	@echo "  → Compiling CDK infrastructure..."
	cd infrastructure && npm install --silent && npm run build
	@echo "  → Deploying CloudFormation stacks..."
	cd infrastructure && npx cdk deploy --all \
		--context environment=$(ENV) \
		--require-approval never
	@echo "✅ Deployment complete!"

# ========================================
# Clean - Remove Build Artifacts
# ========================================
# What it removes:
#   - dist/                        → Compiled Lambda code (application)
#   - infrastructure/dist/         → Compiled CDK TypeScript (infrastructure)
#   - infrastructure/cdk.out/      → CDK CloudFormation synthesized outputs
#   - node_modules/                → Application dependencies
#   - infrastructure/node_modules/ → Infrastructure dependencies
#   - coverage/                    → Test coverage reports (if exists)
#
# Why clean infrastructure/dist/?
#   - Prevents stale CDK TypeScript compilation
#   - Ensures infrastructure changes are properly compiled
#   - Avoids deployment of outdated stack definitions
#
# When to use:
#   - Before fresh build (ensures no cached artifacts)
#   - After major dependency updates
#   - When troubleshooting build issues
#   - Before deploying (via 'make deploy')
#
# Note: Does NOT remove:
#   - src/ (source code)
#   - infrastructure/bin/, infrastructure/lib/ (infrastructure source)
#   - src/data/ (postal codes database)
#   - .env (local environment variables)
clean: ## Clean build artifacts
	@echo "🧹 Cleaning..."
	@echo "  → Removing compiled Lambda code (dist/)..."
	rm -rf dist
	@echo "  → Removing compiled infrastructure (infrastructure/dist/)..."
	rm -rf infrastructure/dist
	@echo "  → Removing CDK outputs (infrastructure/cdk.out/)..."
	rm -rf infrastructure/cdk.out
	@echo "  → Removing dependencies (node_modules/)..."
	rm -rf node_modules
	rm -rf infrastructure/node_modules
	@echo "  → Removing test coverage (coverage/)..."
	rm -rf coverage
	@echo "✨ Clean complete"
