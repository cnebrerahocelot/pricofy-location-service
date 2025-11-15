.PHONY: help install build test lint clean deploy-dev deploy-prod

help:
	@echo "Pricofy Location Service - Makefile"
	@echo ""
	@echo "Available targets:"
	@echo "  install       - Install dependencies"
	@echo "  build         - Build TypeScript"
	@echo "  test          - Run tests"
	@echo "  lint          - Run linter"
	@echo "  clean         - Clean build artifacts"
	@echo "  deploy-dev    - Deploy to DEV environment"
	@echo "  deploy-prod   - Deploy to PROD environment"
	@echo "  create-layer  - Create MaxMind Lambda Layer"
	@echo ""

install:
	@echo "📦 Installing dependencies..."
	npm install
	cd infrastructure && npm install

build:
	@echo "🔨 Building TypeScript..."
	npm run build

test: ## Run all tests (application + infrastructure)
	@echo "🧪 Running application tests..."
	npm test
	@echo "🧪 Running infrastructure tests..."
	cd infrastructure && npm test
	@echo "✅ All tests passed"

lint:
	@echo "🔍 Running linter..."
	npm run lint

clean:
	@echo "🧹 Cleaning build artifacts..."
	rm -rf dist
	rm -rf node_modules
	rm -rf infrastructure/node_modules
	rm -rf infrastructure/cdk.out

create-layer:
	@echo "📦 Creating MaxMind Lambda Layer..."
	@echo ""
	@echo "⚠️  You need to download GeoLite2-City.mmdb first:"
	@echo "   1. Register at https://www.maxmind.com/en/geolite2/signup"
	@echo "   2. Get license key"
	@echo "   3. Download database"
	@echo "   4. Run: cd layers && ./create-maxmind-layer.sh /path/to/GeoLite2-City.mmdb"
	@echo ""

deploy-dev:
	@echo "🚀 Deploying to DEV environment..."
	cd infrastructure && npm run deploy:dev

deploy-prod:
	@echo "🚀 Deploying to PROD environment..."
	cd infrastructure && npm run deploy:prod

destroy-dev:
	@echo "💥 Destroying DEV environment..."
	cd infrastructure && npm run destroy:dev

