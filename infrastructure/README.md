# Pricofy Location Service - Infrastructure (AWS CDK)

Infrastructure as Code for the Pricofy Location Service using AWS Cloud Development Kit (CDK).

## Overview

This directory contains the **AWS CDK** stacks that deploy the Location Service as serverless Lambda functions with MaxMind GeoLite2 integration.

### What Gets Deployed

#### Stack 1: MaxMind Updater Stack

- **Lambda Function** (`pricofy-maxmind-updater-{env}`)
  - Runtime: Node.js 20.x
  - Memory: 512 MB
  - Timeout: 5 minutes
  - Handler: `handlers/update-maxmind-db.handler`
  - Purpose: Downloads MaxMind DB and creates/updates Lambda Layer
  - Trigger: EventBridge schedule (weekly, Wednesdays 3am UTC)
  
- **EventBridge Rule** (weekly schedule)
  - Triggers updater Lambda automatically
  - Updates MaxMind database weekly
  
- **IAM Roles & Permissions**
  - SSM Parameter Store read access (MaxMind license key)
  - Lambda Layer publish permissions
  - Lambda function update permissions

#### Stack 2: Location Service Stack

- **Lambda Functions** (3 functions)
  - `pricofy-location-detect-{env}` - IP geolocation (MaxMind)
  - `pricofy-geocode-by-postal-{env}` - Postal code geocoding (static DB)
  - `pricofy-reverse-geocode-{env}` - Reverse geocoding (static DB)
  
- **Lambda Configuration**
  - Runtime: Node.js 20.x
  - Memory: 512 MB (detect-location, geocode-by-postal, reverse-geocode)
  - Timeout: 5-10 seconds
  - Handler: `handlers/{function-name}.handler`
  - Code: Packaged from `../dist/`
  
- **MaxMind Lambda Layer**
  - Created automatically by updater Lambda
  - Contains GeoLite2-City database (~70 MB)
  - Contains @maxmind/geoip2-node library
  - Path: `/opt/nodejs/GeoLite2-City.mmdb`
  
- **IAM Roles & Permissions**
  - Minimal required permissions
  - No public endpoints (IAM invocation only)
  - Invoked by pricofy-api as secure proxy
  
- **CloudWatch Logs**
  - Structured JSON logs
  - Log retention: 30 days (configurable)

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    AWS Account                               │
│                                                              │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  PricofyMaxMindUpdaterStack                         │   │
│  │                                                      │   │
│  │  ┌──────────────────────────────────────────────┐  │   │
│  │  │ Lambda: pricofy-maxmind-updater-{env}        │  │   │
│  │  │ - Downloads GeoLite2-City from MaxMind        │  │   │
│  │  │ - Creates/updates Lambda Layer                │  │   │
│  │  │ - Updates detect-location function            │  │   │
│  │  └────────┬─────────────────────────────────────┘  │   │
│  │           │                                          │   │
│  │           ├──► SSM Parameter Store                  │   │
│  │           │    - /pricofy/{env}/maxmind-license-key│   │
│  │           │                                          │   │
│  │           └──► Lambda API (Layer publish)          │   │
│  │                                                      │   │
│  │  ┌──────────────────────────────────────────────┐  │   │
│  │  │ EventBridge Rule (weekly schedule)            │  │   │
│  │  │ - Triggers updater Lambda                     │  │   │
│  │  └──────────────────────────────────────────────┘  │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                              │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  PricofyLocationServiceStack                        │   │
│  │                                                      │   │
│  │  ┌──────────────────────────────────────────────┐  │   │
│  │  │ Lambda: pricofy-location-detect-{env}      │  │   │
│  │  │ - IP → location (MaxMind)                   │  │   │
│  │  │ - Uses MaxMind Layer                        │  │   │
│  │  └──────────────────────────────────────────────┘  │   │
│  │                                                      │   │
│  │  ┌──────────────────────────────────────────────┐  │   │
│  │  │ Lambda: pricofy-geocode-by-postal-{env}     │  │   │
│  │  │ - Postal code → coordinates (static DB)     │  │   │
│  │  └──────────────────────────────────────────────┘  │   │
│  │                                                      │   │
│  │  ┌──────────────────────────────────────────────┐  │   │
│  │  │ Lambda: pricofy-reverse-geocode-{env}        │  │   │
│  │  │ - Coordinates → postal code (static DB)      │  │   │
│  │  └──────────────────────────────────────────────┘  │   │
│  │                                                      │   │
│  │  ┌──────────────────────────────────────────────┐  │   │
│  │  │ MaxMind Lambda Layer                         │  │   │
│  │  │ - GeoLite2-City.mmdb                        │  │   │
│  │  │ - @maxmind/geoip2-node library              │  │   │
│  │  └──────────────────────────────────────────────┘  │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

---

## Directory Structure

```
infrastructure/
├── bin/
│   └── service.ts              # CDK app entry point
├── lib/
│   ├── maxmind-updater-stack.ts    # MaxMind updater stack
│   └── location-service-stack.ts    # Location service stack
├── test/
│   └── location-service-stack.test.ts  # CDK stack tests
├── cdk.json                    # CDK configuration
├── package.json                # CDK dependencies
├── tsconfig.json               # TypeScript config for CDK
└── README.md                   # This file
```

---

## Prerequisites

### 1. AWS CLI & Credentials

Ensure AWS CLI is configured with valid credentials:

```bash
aws configure
# Or use environment variables:
export AWS_PROFILE=your-profile
export AWS_DEFAULT_REGION=eu-west-1
```

### 2. CDK Bootstrap (One-time setup per account/region)

**IMPORTANT:** Bootstrap is shared across ALL CDK stacks in the same AWS account + region.

#### For GitHub Actions Deployment (Recommended)

Bootstrap with trust policy for GitHub Actions OIDC role:

```bash
# Use the automated script (from pricofy-infra)
cd ../../pricofy-infra/aws-setup
./bootstrap-cdk-github-actions.sh \
  <AWS_ACCOUNT_ID> \
  <GITHUB_OIDC_ROLE_ARN> \
  eu-west-1
```

**Example:**
```bash
./bootstrap-cdk-github-actions.sh \
  123456789012 \
  arn:aws:iam::123456789012:role/GitHubActionsDeployRole \
  eu-west-1
```

This enables GitHub Actions workflows to deploy CDK stacks using temporary OIDC credentials.

📖 **Full documentation:** [CDK Bootstrap Guide](../../../pricofy-infra/docs/CDK_BOOTSTRAP.md)

#### For Manual/Local Deployment

If deploying from your local machine only:

```bash
cd infrastructure
npx cdk bootstrap aws://ACCOUNT-ID/eu-west-1
```

### 3. Required Secrets & Parameters

Before deploying, create this parameter in **AWS Systems Manager Parameter Store** (SSM):

```bash
# MaxMind License Key (free - get from https://www.maxmind.com/en/geolite2/signup)
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString \
  --region eu-west-1
```

**For Production:**
```bash
aws ssm put-parameter \
  --name /pricofy/prod/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString \
  --region eu-west-1
```

**Note:** SSM Parameter Store is used instead of Secrets Manager for cost efficiency:
- **SSM Parameter Store (Standard)**: Free for SecureString parameters
- **Secrets Manager**: $0.40 per secret/month + API call costs

📖 **Full guide:** [MaxMind Setup Guide](../docs/MAXMIND_SETUP.md)

---

## Deployment

### From Project Root (Recommended)

Use the Makefile from the project root:

```bash
# Full build + deployment (includes tests)
make deploy ENV=dev

# Quick deployment (skips tests)
make deploy-quick ENV=dev
```

**What it does:**
1. `make clean` - Removes build artifacts
2. `make install` - Installs dependencies
3. `make build` - Compiles TypeScript + copies data files
4. `make test` - Runs tests (if using `make deploy`)
5. `cd infrastructure && npx cdk deploy` - Deploys CDK stacks

### Manual Deployment

From the `infrastructure/` directory:

```bash
# 1. Build the Lambda code first
cd ..
make build

# 2. Deploy MaxMind Updater Stack (creates updater Lambda)
cd infrastructure
npx cdk deploy PricofyMaxMindUpdaterStack-dev \
  --context environment=dev

# 3. Configure MaxMind license key (if not done)
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_LICENSE_KEY" \
  --type SecureString

# 4. Trigger initial MaxMind DB download (first time only)
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  response.json

# 5. Deploy Location Service Stack (creates service functions)
npx cdk deploy PricofyLocationServiceStack-dev \
  --context environment=dev
```

### Deploy Both Stacks

```bash
# Deploy all stacks
npx cdk deploy --all \
  --context environment=dev
```

---

## Stack Details

### MaxMind Updater Stack

**Purpose:** Automatically downloads and updates MaxMind GeoLite2-City database

**Components:**
- Lambda function (updater)
- EventBridge rule (weekly schedule)
- IAM role (SSM read, Lambda Layer publish)

**Deployment Order:** Deploy this stack FIRST (before Location Service Stack)

**First-Time Setup:**
1. Deploy stack
2. Configure MaxMind license key in SSM
3. Invoke updater Lambda manually (creates initial Layer)
4. Deploy Location Service Stack (uses Layer)

### Location Service Stack

**Purpose:** Provides location detection and geocoding Lambda functions

**Components:**
- 3 Lambda functions (detect-location, geocode-by-postal, reverse-geocode)
- IAM roles (minimal permissions)
- CloudWatch log groups

**Deployment Order:** Deploy this stack AFTER MaxMind Updater Stack

**Dependencies:**
- MaxMind Layer must exist (created by updater Lambda)

---

## Environment Configuration

### Development (dev)

```bash
npx cdk deploy --all \
  --context environment=dev
```

**Resources:**
- Functions: `pricofy-*-dev`
- Layer: `pricofy-maxmind-geolite2-dev`
- SSM Parameter: `/pricofy/dev/maxmind-license-key`

### Production (prod)

```bash
npx cdk deploy --all \
  --context environment=prod
```

**Resources:**
- Functions: `pricofy-*-prod`
- Layer: `pricofy-maxmind-geolite2-prod`
- SSM Parameter: `/pricofy/prod/maxmind-license-key`

---

## Verification

### Check Deployment

```bash
# List all Lambda functions
aws lambda list-functions --query 'Functions[?contains(FunctionName, `pricofy-location`)].FunctionName'

# Check MaxMind Layer
aws lambda list-layer-versions --layer-name pricofy-maxmind-geolite2-dev

# Check EventBridge rule
aws events list-rules --name-prefix PricofyMaxMindUpdater
```

### Test Functions

```bash
# Test detect-location
aws lambda invoke \
  --function-name pricofy-location-detect-dev \
  --payload '{"headers": {"x-forwarded-for": "192.168.1.1"}}' \
  response.json

# Test geocode-by-postal
aws lambda invoke \
  --function-name pricofy-geocode-by-postal-dev \
  --payload '{"body": "{\"postalCode\": \"28001\"}"}' \
  response.json

# Test reverse-geocode
aws lambda invoke \
  --function-name pricofy-reverse-geocode-dev \
  --payload '{"body": "{\"lat\": 40.4168, \"lon\": -3.7038}"}' \
  response.json
```

---

## Troubleshooting

### MaxMind Layer Not Found

**Error:** `Function not found: arn:aws:lambda:...:layer:pricofy-maxmind-geolite2-dev:1`

**Solution:**
1. Verify updater stack is deployed
2. Configure MaxMind license key in SSM
3. Invoke updater Lambda to create Layer:
   ```bash
   aws lambda invoke --function-name pricofy-maxmind-updater-dev response.json
   ```

### License Key Not Configured

**Error:** `MaxMind license key not found in SSM`

**Solution:**
```bash
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_LICENSE_KEY" \
  --type SecureString
```

### EventBridge Not Triggering

**Check schedule:**
```bash
aws events describe-rule --name PricofyMaxMindUpdaterRule-dev
```

**Manually trigger:**
```bash
aws lambda invoke --function-name pricofy-maxmind-updater-dev response.json
```

---

## Cost Estimation

### Monthly Costs (Dev Environment)

| Resource | Usage | Cost |
|----------|-------|------|
| Lambda Invocations | 10K/month | $0 (free tier) |
| Lambda Duration | 100K GB-seconds | $0 (free tier) |
| Lambda Layer Storage | 70 MB | ~$0.01 |
| CloudWatch Logs | 1 GB | $0.50 |
| SSM Parameter | 1 parameter | $0 (free) |
| EventBridge | 4 invocations/month | $0 (free tier) |
| **Total** | | **~$0.51/month** |

**Production:** Similar costs (within free tier for low traffic)

---

## Security

### IAM Permissions

**Updater Lambda:**
- `ssm:GetParameter` - Read MaxMind license key
- `lambda:PublishLayerVersion` - Create/update Layer
- `lambda:UpdateFunctionConfiguration` - Update detect-location function
- `lambda:ListLayerVersions` - Check existing Layer versions

**Service Lambdas:**
- Minimal permissions (no external access needed)
- No public endpoints (IAM invocation only)

### Secrets Management

- MaxMind license key stored in SSM Parameter Store (SecureString)
- Encrypted with KMS (default key)
- Only accessible by Lambda execution roles

---

## Monitoring

### CloudWatch Logs

All Lambda functions log to CloudWatch with structured JSON format:

```bash
# View logs
aws logs tail /aws/lambda/pricofy-location-detect-dev --follow

# Query logs
aws logs filter-log-events \
  --log-group-name /aws/lambda/pricofy-location-detect-dev \
  --filter-pattern "ERROR"
```

### CloudWatch Metrics

Key metrics to monitor:
- Invocations (total requests)
- Duration (execution time)
- Errors (failed invocations)
- Throttles (rate limiting)

---

## Updates and Maintenance

### MaxMind Database Updates

**Automatic:** Weekly via EventBridge (Wednesdays 3am UTC)

**Manual:**
```bash
aws lambda invoke --function-name pricofy-maxmind-updater-dev response.json
```

### Code Updates

Deploy via GitHub Actions (recommended) or manually:

```bash
make deploy ENV=dev
```

---

## References

- **CDK Documentation:** https://docs.aws.amazon.com/cdk/
- **MaxMind Setup Guide:** [../docs/MAXMIND_SETUP.md](../docs/MAXMIND_SETUP.md)
- **Architecture Documentation:** [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md)

---

**Last Updated:** November 18, 2025  
**Maintainer:** Carlos Nebrera

