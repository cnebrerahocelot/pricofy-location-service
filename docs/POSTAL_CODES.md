# Spanish Postal Codes Database

**Purpose:** Documentation for the static Spanish postal codes database  
**Last Updated:** November 18, 2025

---

## Overview

The service uses a **static JSON database** of 11,150 Spanish postal codes for unlimited, fast geocoding without external API dependencies.

**Key Points:**
- ✅ 11,150 unique postal codes
- ✅ 1.31 MB file size
- ✅ O(1) lookup for postal codes (<1ms)
- ✅ O(n) search for municipalities (~5ms)
- ✅ Unlimited requests (no rate limit)
- ✅ Zero external API dependencies

---

## Database Source

**Source:** GeoNames (http://download.geonames.org/export/zip/ES.zip)

**Format:** Original TSV format converted to optimized JSON

**Last Updated:** November 2024

**Regeneration:** Postal codes rarely change - regeneration not needed frequently

---

## Database Structure

### File Location

- **Source:** `src/data/postal-codes-es.json`
- **Deployed:** `dist/data/postal-codes-es.json` (copied during build)

### Data Format

```json
{
  "28001": {
    "lat": 40.4168,
    "lon": -3.7038,
    "municipio": "Madrid",
    "provincia": "Madrid"
  },
  "08001": {
    "lat": 41.3851,
    "lon": 2.1734,
    "municipio": "Barcelona",
    "provincia": "Barcelona"
  }
}
```

**Structure:**
- **Key:** Postal code (5 digits, string)
- **Value:** Object with coordinates and location info
  - `lat`: Latitude (number)
  - `lon`: Longitude (number)
  - `municipio`: Municipality name (string)
  - `provincia`: Province name (string)

---

## Regeneration Process

### Step 1: Download GeoNames Data

```bash
cd scripts
curl -O http://download.geonames.org/export/zip/ES.zip
unzip ES.zip
```

**Files:**
- `ES.txt` - Tab-separated values file
- `readme.txt` - Format documentation

### Step 2: Convert to JSON

```bash
node convert-postal-codes.js
```

**Output:** `../data/postal-codes-es.json`

**Script:** `scripts/convert-postal-codes.js`

### Step 3: Verify

```bash
# Check file size
ls -lh data/postal-codes-es.json

# Check entry count
node -e "const data = require('./data/postal-codes-es.json'); console.log(Object.keys(data).length)"
```

**Expected:**
- File size: ~1.31 MB
- Entry count: ~11,150

---

## Usage in Code

### Loading Database

```typescript
import * as fs from 'fs';
import * as path from 'path';

// Singleton pattern (cached in memory)
let codes: Record<string, PostalData> | null = null;

function getCodes(): Record<string, PostalData> {
  if (!codes) {
    const jsonPath = path.join(__dirname, '../data/postal-codes-es.json');
    const jsonContent = fs.readFileSync(jsonPath, 'utf-8');
    codes = JSON.parse(jsonContent);
  }
  return codes!;
}
```

### Lookup by Postal Code

```typescript
const codes = getCodes();
const postalCode = '28001';

if (codes[postalCode]) {
  const data = codes[postalCode];
  // data.lat, data.lon, data.municipio, data.provincia
}
```

### Search by Municipality

```typescript
const codes = getCodes();
const municipio = 'Madrid';

const entry = Object.entries(codes).find(
  ([_, data]) => data.municipio.toLowerCase() === municipio.toLowerCase()
);

if (entry) {
  const [postalCode, data] = entry;
  // postalCode, data.lat, data.lon, etc.
}
```

### Reverse Geocode (Haversine)

```typescript
const codes = getCodes();
const targetLat = 40.4168;
const targetLon = -3.7038;

let nearest: { postalCode: string; data: PostalData; distance: number } | null = null;
let minDistance = Infinity;

for (const [postalCode, data] of Object.entries(codes)) {
  const dist = calculateDistance(targetLat, targetLon, data.lat, data.lon);
  if (dist < minDistance) {
    minDistance = dist;
    nearest = { postalCode, data, distance: dist };
  }
}
```

---

## Performance Characteristics

### Postal Code Lookup

- **Complexity:** O(1)
- **Latency:** <1ms
- **Method:** Direct object property access

### Municipality Search

- **Complexity:** O(n) where n = 11,150
- **Latency:** ~5ms
- **Method:** Linear search through all entries

### Reverse Geocode

- **Complexity:** O(n) where n = 11,150
- **Latency:** ~10-20ms
- **Method:** Brute force Haversine distance calculation

**Optimization Note:** For production, consider spatial indexing (R-tree) if performance becomes an issue. Current performance is acceptable for Lambda use case.

---

## Data Accuracy

### Postal Codes

- **Accuracy:** 100% (official Spanish postal codes)
- **Coverage:** All 11,150 Spanish postal codes
- **Updates:** Rarely needed (postal codes don't change)

### Coordinates

- **Precision:** City/municipality center coordinates
- **Accuracy:** ±1km (sufficient for distance calculations)
- **Source:** GeoNames (official data)

---

## Build Integration

The database is automatically copied during build:

**Makefile:**
```makefile
build:
  npm run build  # Compile TypeScript
  cp src/data/postal-codes-es.json dist/data/  # Copy database
```

**Result:** Database available at `dist/data/postal-codes-es.json` in Lambda package

---

## Maintenance

### When to Regenerate

- **Never** (postal codes don't change)
- **Only if:** GeoNames updates their data format or adds new postal codes

### Regeneration Steps

1. Download latest ES.zip from GeoNames
2. Run conversion script
3. Verify entry count and file size
4. Commit updated JSON file
5. Deploy (database automatically copied during build)

---

## References

- **GeoNames:** http://download.geonames.org/export/zip/ES.zip
- **Conversion Script:** `scripts/convert-postal-codes.js`
- **Database File:** `src/data/postal-codes-es.json`

---

**Last Updated:** November 18, 2025  
**Maintainer:** Carlos Nebrera

