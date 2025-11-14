# MaxMind Lambda Layer

## ⚡ Smart Lambda (Recommended)

La Lambda `update-maxmind-db` puede crear el Layer automáticamente.

**No necesitas este script bash** para setup inicial si usas la Lambda.

### Setup con Lambda (Recomendado):

```bash
# 1. Deploy Updater Stack
cd ../infrastructure
npx cdk deploy PricofyMaxMindUpdaterStack-dev --profile pricofy-dev

# 2. Invoke Lambda (auto-creates Layer)
aws lambda invoke \
  --function-name pricofy-maxmind-updater-dev \
  --profile pricofy-dev \
  response.json

cat response.json
# {"success": true, "isInitialSetup": true, "layerVersion": 1}

# 3. Deploy Service Stack (Layer ya existe)
npx cdk deploy PricofyLocationServiceStack-dev --profile pricofy-dev
```

**Ventajas:**
- ✅ No download manual de DB
- ✅ No ejecutar bash script
- ✅ Consistente con updates automáticos
- ✅ Idempotent (safe to run múltiples veces)

---

## 🔧 Manual Bash Script (Fallback)

Si la Lambda falla o prefieres control manual:

### Cuándo Usar

- Primera vez y quieres control manual
- Lambda update-maxmind-db falla
- Desarrollo/testing local
- Disaster recovery

### Cómo Usar

```bash
# 1. Download DB from MaxMind
export MAXMIND_KEY="YOUR_LICENSE_KEY"

wget "https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-City&license_key=$MAXMIND_KEY&suffix=tar.gz" \
  -O ~/Downloads/GeoLite2-City.tar.gz

tar -xzf ~/Downloads/GeoLite2-City.tar.gz -C ~/Downloads/

# 2. Run script
./create-maxmind-layer.sh ~/Downloads/GeoLite2-City_*/GeoLite2-City.mmdb

# Output: maxmind-layer.zip (~25MB)

# 3. Deploy Layer with CDK
cd ../infrastructure
npx cdk deploy PricofyLocationLayerStack-dev --profile pricofy-dev
```

---

## 🤔 ¿Cuándo Usar Qué?

| Escenario | Método | Razón |
|-----------|--------|-------|
| **Initial setup** | Lambda | ✅ Más simple, sin downloads manuales |
| **Weekly updates** | Lambda (auto) | ✅ EventBridge trigger automático |
| **Manual update** | Lambda | ✅ Invoke on-demand |
| **Lambda fails** | Bash script | ✅ Fallback manual |
| **Local testing** | Bash script | ✅ No necesita deploy |
| **CI/CD testing** | Bash script | ✅ GitHub Actions puede usar |

---

## 📊 Comparativa

| Aspecto | Bash Script | Smart Lambda |
|---------|-------------|--------------|
| **Setup inicial** | Manual download DB | Auto-download |
| **Updates** | Manual | Automático (EventBridge) |
| **Dependencies** | bash, wget, tar, zip | Node.js (ya disponible) |
| **Ejecutar** | Local o CI/CD | AWS Lambda |
| **Logs** | stdout | CloudWatch |
| **Idempotent** | No (crea cada vez) | Sí (smart detection) |
| **Fallback** | ✅ Siempre funciona | Puede fallar (network, permisos) |

---

## 🎯 Recomendación

### Primera Vez:

**Opción A (Recomendada):** Smart Lambda
- Deploy Updater Stack
- Invoke Lambda (crea Layer)
- Deploy Service Stack

**Opción B (Fallback):** Bash Script
- Download DB manual
- Run script
- Deploy Layer Stack
- Deploy Service Stack

### Updates:

**Siempre Lambda automática** (EventBridge weekly)

---

## 🔄 Lifecycle

```
Day 0: Initial Setup
    ├─ Option A: Lambda auto-creates Layer ✅
    └─ Option B: Bash script creates Layer

Week 1-52: Updates
    └─ Lambda auto-updates (EventBridge) ✅

Disaster Recovery:
    └─ Bash script (manual fallback)
```

---

**Conclusión:** Script bash es **fallback/backup**, Lambda es el método principal.

