# MaxMind GeoLite2 Setup Guide

**Purpose:** Guide for setting up MaxMind GeoLite2-City database for IP geolocation  
**Last Updated:** November 18, 2025

---

## Overview

MaxMind GeoLite2-City is a **free** geolocation database that provides city-level IP geolocation. This service uses it for the `detect-location` handler.

**Key Points:**
- ✅ Completely free (no cost)
- ✅ Requires free license key (2-minute registration)
- ✅ Updated weekly via EventBridge (automatic)
- ✅ ~70 MB database size
- ✅ 80-90% city-level accuracy

---

## Step 1: Get Free MaxMind License Key

### Registration (2 minutes)

1. **Go to:** https://www.maxmind.com/en/geolite2/signup
2. **Fill form:**
   - Name, Email
   - Industry: "Internet Services"
   - Use Case: "Geolocation"
3. **Confirm email** (check inbox)
4. **Login** → My License Keys → "Generate New License Key"
5. **Copy the key** (shown only once - save it!)

**Note:** You can use the same license key for dev and prod environments.

---

## Step 2: Configure License Key in AWS

### For Dev Environment

```bash
aws ssm put-parameter \
  --name /pricofy/dev/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString \
  --region eu-west-1
```

### For Prod Environment

```bash
aws ssm put-parameter \
  --name /pricofy/prod/maxmind-license-key \
  --value "YOUR_MAXMIND_LICENSE_KEY" \
  --type SecureString \
  --region eu-west-1
```

**Security:**
- Stored as SecureString (encrypted with KMS)
- Only accessible by Lambda execution role
- Never exposed in logs or environment variables

---

## Step 3: Deploy via GitHub Actions

The deployment is **fully automated**. Just push to `develop`:

```bash
git push origin develop
```

**What happens automatically:**
1. ✅ Deploys MaxMind Updater Stack (creates updater Lambda)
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

---

## Step 4: Automatic Weekly Updates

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

---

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

**Solution:** Follow Step 2 above to configure the license key.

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

---

## Architecture

### MaxMind Updater Lambda

**Purpose:** Downloads MaxMind DB and creates/updates Lambda Layer

**Process:**
1. Get license key from SSM Parameter Store
2. Download GeoLite2-City.tar.gz from MaxMind
3. Extract .mmdb file
4. Create Lambda Layer zip (DB + @maxmind/geoip2-node library)
5. Publish new Layer version
6. Update detect-location function to use new Layer

**Triggers:**
- EventBridge schedule (weekly, Wednesdays 3am UTC)
- Manual invoke (first-time setup or on-demand update)

### Lambda Layer Structure

```
/opt/nodejs/
├── GeoLite2-City.mmdb  (MaxMind database)
└── nodejs/
    └── node_modules/
        └── @maxmind/
            └── geoip2-node/  (MaxMind SDK)
```

**Path in Lambda:** `/opt/nodejs/GeoLite2-City.mmdb`

---

## Cost

- **MaxMind GeoLite2:** $0 (free, unlimited)
- **Lambda Layer Storage:** $0.0000000099 per GB-second (negligible)
- **Lambda Invocations:** Within free tier (1M requests/month)

**Total:** $0/month

---

## References

- **MaxMind Signup:** https://www.maxmind.com/en/geolite2/signup
- **MaxMind Documentation:** https://dev.maxmind.com/geoip/geoip2/geolite2/
- **GeoLite2 License:** https://www.maxmind.com/en/geolite2/eula

---

**Last Updated:** November 18, 2025  
**Maintainer:** Carlos Nebrera

