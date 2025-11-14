#!/bin/bash
set -e

echo "📦 Creating MaxMind Lambda Layer..."

# Check if DB path provided
if [ -z "$1" ]; then
  echo "❌ Error: GeoLite2-City.mmdb path required"
  echo ""
  echo "Usage: ./create-maxmind-layer.sh /path/to/GeoLite2-City.mmdb"
  echo ""
  echo "How to get the database:"
  echo "1. Register at https://www.maxmind.com/en/geolite2/signup"
  echo "2. Get license key at https://www.maxmind.com/en/accounts/current/license-key"
  echo "3. Download:"
  echo "   wget \"https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-City&license_key=YOUR_KEY&suffix=tar.gz\" -O GeoLite2-City.tar.gz"
  echo "4. Extract: tar -xzf GeoLite2-City.tar.gz"
  echo "5. Run this script with the .mmdb file path"
  exit 1
fi

DB_PATH="$1"

# Verify DB exists
if [ ! -f "$DB_PATH" ]; then
  echo "❌ Error: GeoLite2-City.mmdb not found at $DB_PATH"
  exit 1
fi

echo "✅ Found database at: $DB_PATH"
echo ""

# Create structure
echo "📁 Creating layer structure..."
rm -rf maxmind-layer
mkdir -p maxmind-layer/nodejs
cd maxmind-layer/nodejs

# Install MaxMind library
echo "📥 Installing @maxmind/geoip2-node..."
npm init -y > /dev/null 2>&1
npm install @maxmind/geoip2-node --save --silent

# Copy DB
echo "📋 Copying GeoLite2-City.mmdb..."
cp "$DB_PATH" .

# Get DB size
DB_SIZE=$(du -h GeoLite2-City.mmdb | cut -f1)
echo "   Database size: $DB_SIZE"

# Create ZIP
echo "🗜️  Creating layer.zip..."
cd ..
zip -r ../maxmind-layer.zip nodejs/ -q

cd ..

# Cleanup
rm -rf maxmind-layer/

# Final stats
LAYER_SIZE=$(du -h maxmind-layer.zip | cut -f1)
echo ""
echo "✅ Layer created successfully!"
echo "   File: maxmind-layer.zip"
echo "   Size: $LAYER_SIZE (compressed)"
echo ""
echo "Next steps:"
echo "1. Deploy MaxMind Layer Stack:"
echo "   cd ../.. && npx cdk deploy MaxMindLayerStack-dev --profile pricofy-dev"
echo ""
echo "2. Deploy API Stack (with detect-location handler):"
echo "   npx cdk deploy PricofyApiStack-dev --profile pricofy-dev"
echo ""
echo "3. Test endpoint:"
echo "   curl https://YOUR_API_URL/detect-location -H \"X-Api-Key: YOUR_KEY\""

