/**
 * Update MaxMind DB Handler
 * 
 * Smart Lambda that handles both initial setup and updates:
 * 1. Downloads latest GeoLite2-City from MaxMind
 * 2. Creates OR updates Lambda Layer (auto-detects if exists)
 * 3. Updates detect-location function to use Layer (if function exists)
 * 
 * Features:
 * - Self-sufficient: No manual setup required (bash script optional)
 * - Idempotent: Safe to run multiple times
 * - Smart detection: Creates Layer if missing, updates if exists
 * 
 * Requires:
 * - MAXMIND_LICENSE_KEY env var (from SSM Parameter Store)
 * - IAM permissions: lambda:PublishLayerVersion, lambda:UpdateFunctionConfiguration, lambda:ListLayerVersions
 * 
 * Triggers:
 * - EventBridge scheduled rule (weekly - every Wednesday at 3am UTC)
 * - Manual invoke (first-time setup or on-demand update)
 */

import { 
  LambdaClient, 
  PublishLayerVersionCommand,
  UpdateFunctionConfigurationCommand,
  GetFunctionCommand,
  ListLayerVersionsCommand,
  ResourceNotFoundException,
} from '@aws-sdk/client-lambda';
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import axios from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as child_process from 'child_process';
import { promisify } from 'util';
import * as tar from 'tar';
import archiver from 'archiver';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secretsmanager';

const exec = promisify(child_process.exec);

const lambda = new LambdaClient({});
const ssm = new SSMClient({});

const ENVIRONMENT = process.env.ENVIRONMENT || 'dev';
const LAYER_NAME = `pricofy-maxmind-geolite2-${ENVIRONMENT}`;
const FUNCTION_NAME = `pricofy-location-detect-${ENVIRONMENT}`;

interface UpdateResult {
  success: boolean;
  message: string;
  layerVersion?: number;
  oldLayerVersion?: number | null;
  isInitialSetup?: boolean;
  error?: string;
}

/**
 * Get MaxMind license key from SSM Parameter Store
 */
async function getMaxMindLicenseKey(): Promise<string> {
  try {
    const sm = new SecretsManagerClient({});
    const response = await sm.send(new GetSecretValueCommand({
      SecretId: `/pricofy/${ENVIRONMENT}/maxmind-license-key`
    }));

    const key = response.SecretString;
    if (!key) {
      throw new Error('MaxMind license key not found in Secrets Manager');
    }

    return key;
  } catch (error) {
    console.error('❌ Error getting MaxMind license key from Secrets Manager:', error);
    throw error;
  }
}

/**
 * Download GeoLite2-City database from MaxMind
 */
async function downloadMaxMindDB(licenseKey: string, tmpDir: string): Promise<string> {
  const url = `https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-City&license_key=${licenseKey}&suffix=tar.gz`;
  const tarPath = path.join(tmpDir, 'GeoLite2-City.tar.gz');

  console.log('📥 Downloading GeoLite2-City database...');

  try {
    const response = await axios.get(url, {
      responseType: 'stream',
      timeout: 60000, // 1 minute timeout
    });

    const writer = fs.createWriteStream(tarPath);
    response.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on('finish', () => resolve());
      writer.on('error', reject);
    });

    const stats = fs.statSync(tarPath);
    console.log(`✅ Downloaded ${(stats.size / 1024 / 1024).toFixed(2)} MB`);

    // Extract tar.gz using Node.js tar package (Lambda doesn't have tar command)
    console.log('📦 Extracting archive...');
    await tar.x({
      file: tarPath,
      cwd: tmpDir,
    });

    // Find .mmdb file recursively
    function findMmdbFile(dir: string): string | null {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
          const found = findMmdbFile(fullPath);
          if (found) return found;
        } else if (entry.name === 'GeoLite2-City.mmdb') {
          return fullPath;
        }
      }
      
      return null;
    }
    
    const mmdbPath = findMmdbFile(tmpDir);

    if (!mmdbPath || !fs.existsSync(mmdbPath)) {
      throw new Error('GeoLite2-City.mmdb not found in extracted archive');
    }

    console.log(`✅ Extracted to: ${mmdbPath}`);
    return mmdbPath;

  } catch (error) {
    console.error('❌ Error downloading MaxMind DB:', error);
    throw error;
  }
}

/**
 * Create Lambda Layer zip with DB and library
 */
async function createLayerZip(mmdbPath: string, tmpDir: string): Promise<string> {
  const layerDir = path.join(tmpDir, 'layer');
  const nodejsDir = path.join(layerDir, 'nodejs');
  const zipPath = path.join(tmpDir, 'maxmind-layer.zip');

  console.log('📦 Creating Lambda Layer structure...');

  // Create structure
  fs.mkdirSync(nodejsDir, { recursive: true });

  // Copy .mmdb file
  fs.copyFileSync(mmdbPath, path.join(nodejsDir, 'GeoLite2-City.mmdb'));
  console.log('✅ Copied .mmdb file');

  // Copy pre-packaged node_modules (no npm install needed - Lambda has no internet)
  console.log('📦 Copying pre-packaged @maxmind/geoip2-node...');
  // In Lambda: __dirname = /var/task, layer-template is at /var/task/layer-template
  const layerTemplateDir = path.join('/var/task', 'layer-template');
  const nodeModulesDest = path.join(nodejsDir, 'node_modules');
  
  // Recursive copy function
  function copyRecursiveSync(src: string, dest: string) {
    const exists = fs.existsSync(src);
    const stats = exists && fs.statSync(src);
    const isDirectory = exists && stats.isDirectory();
    
    if (isDirectory) {
      fs.mkdirSync(dest, { recursive: true });
      fs.readdirSync(src).forEach((childItemName) => {
        copyRecursiveSync(path.join(src, childItemName), path.join(dest, childItemName));
      });
    } else {
      fs.copyFileSync(src, dest);
    }
  }
  
  // Copy each package from layer-template (they're at root level, not in node_modules/)
  fs.readdirSync(layerTemplateDir).forEach((item) => {
    if (item !== '.package-lock.json') {
      const srcPath = path.join(layerTemplateDir, item);
      const destPath = path.join(nodeModulesDest, item);
      copyRecursiveSync(srcPath, destPath);
    }
  });
  console.log('✅ Copied node_modules');

  // Create zip using archiver (Lambda doesn't have zip command)
  console.log('🗜️  Creating zip...');
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });
    
    output.on('close', () => resolve());
    archive.on('error', (err: any) => reject(err));
    
    archive.pipe(output);
    archive.directory(nodejsDir, 'nodejs');
    archive.finalize();
  });

  const stats = fs.statSync(zipPath);
  console.log(`✅ Layer created: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);

  return zipPath;
}

/**
 * Publish new Lambda Layer version
 */
async function publishNewLayerVersion(zipPath: string): Promise<number> {
  console.log('🚀 Publishing new Lambda Layer version...');

  try {
    const zipContent = fs.readFileSync(zipPath);

    const response = await lambda.send(new PublishLayerVersionCommand({
      LayerName: LAYER_NAME,
      Description: `MaxMind GeoLite2-City DB - Auto-updated ${new Date().toISOString()}`,
      Content: {
        ZipFile: zipContent,
      },
      CompatibleRuntimes: ['nodejs20.x'],
    }));

    const version = response.Version!;
    console.log(`✅ Published Layer version: ${version}`);
    console.log(`   Layer ARN: ${response.LayerVersionArn}`);

    return version;

  } catch (error) {
    console.error('❌ Error publishing Layer:', error);
    throw error;
  }
}

/**
 * Check if Layer already exists
 * Returns latest version number or null if doesn't exist
 */
async function getLatestLayerVersion(): Promise<number | null> {
  try {
    const response = await lambda.send(new ListLayerVersionsCommand({
      LayerName: LAYER_NAME,
      MaxItems: 1, // Only need latest
    }));

    if (response.LayerVersions && response.LayerVersions.length > 0) {
      const latestVersion = response.LayerVersions[0].Version || 0;
      console.log(`✅ Layer exists, latest version: ${latestVersion}`);
      return latestVersion;
    }

    console.log(`ℹ️  Layer does not exist yet (initial setup)`);
    return null;

  } catch (error: any) {
    if (error.name === 'ResourceNotFoundException') {
      console.log(`ℹ️  Layer does not exist yet (initial setup)`);
      return null;
    }
    console.error('❌ Error checking Layer existence:', error);
    throw error;
  }
}

/**
 * Update function to use new Layer version
 * Smart: Skips if function doesn't exist yet (initial CDK deployment)
 */
async function updateFunctionLayer(newLayerVersion: number): Promise<number | null> {
  console.log(`🔄 Updating function ${FUNCTION_NAME} to use Layer v${newLayerVersion}...`);

  try {
    // Check if function exists
    const currentConfig = await lambda.send(new GetFunctionCommand({
      FunctionName: FUNCTION_NAME,
    }));

    const currentLayers = currentConfig.Configuration?.Layers || [];
    const oldLayerArn = currentLayers.find(l => l.Arn?.includes(LAYER_NAME))?.Arn;
    const oldVersion = oldLayerArn ? parseInt(oldLayerArn.split(':').pop() || '0') : null;

    console.log(`   Current Layer version: ${oldVersion || 'none'}`);

    // Build new Layer ARN with new version
    const newLayerArn = oldLayerArn
      ? oldLayerArn.replace(`:${oldVersion}`, `:${newLayerVersion}`)
      : `arn:aws:lambda:${process.env.AWS_DEFAULT_REGION}:${process.env.AWS_ACCOUNT_ID}:layer:${LAYER_NAME}:${newLayerVersion}`;

    // Update function configuration
    await lambda.send(new UpdateFunctionConfigurationCommand({
      FunctionName: FUNCTION_NAME,
      Layers: [
        ...currentLayers.filter(l => !l.Arn?.includes(LAYER_NAME)).map(l => l.Arn!),
        newLayerArn,
      ],
    }));

    console.log(`✅ Function updated to Layer v${newLayerVersion}`);
    return oldVersion;

  } catch (error: any) {
    if (error.name === 'ResourceNotFoundException') {
      console.log(`ℹ️  Function ${FUNCTION_NAME} does not exist yet (will be created by CDK)`);
      console.log(`   Layer is ready for CDK to reference`);
      return null;
    }
    console.error('❌ Error updating function:', error);
    throw error;
  }
}

/**
 * Lambda handler
 * Triggered by EventBridge scheduled rule (monthly)
 */
export async function handler(): Promise<UpdateResult> {
  console.log('🔄 [MaxMind DB Update] Starting update process...');
  console.log(`   Environment: ${ENVIRONMENT}`);
  console.log(`   Layer: ${LAYER_NAME}`);
  console.log(`   Function: ${FUNCTION_NAME}`);

  const tmpDir = path.join(os.tmpdir(), `maxmind-update-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    // 0. Check if this is initial setup or update
    const existingLayerVersion = await getLatestLayerVersion();
    const isInitialSetup = existingLayerVersion === null;

    if (isInitialSetup) {
      console.log('🆕 [MaxMind DB Setup] Initial setup detected');
    } else {
      console.log(`🔄 [MaxMind DB Update] Updating from Layer v${existingLayerVersion}`);
    }

    // 1. Get MaxMind license key from SSM
    const licenseKey = await getMaxMindLicenseKey();

    // 2. Download latest DB
    const mmdbPath = await downloadMaxMindDB(licenseKey, tmpDir);

    // 3. Create Layer zip
    const zipPath = await createLayerZip(mmdbPath, tmpDir);

    // 4. Publish new Layer version (works for initial setup AND updates)
    const newLayerVersion = await publishNewLayerVersion(zipPath);

    // 5. Update function to use new Layer (skip if function doesn't exist yet)
    const oldLayerVersion = await updateFunctionLayer(newLayerVersion);

    const result: UpdateResult = {
      success: true,
      message: isInitialSetup
        ? `Successfully created initial MaxMind DB Layer v${newLayerVersion}`
        : `Successfully updated MaxMind DB from Layer v${oldLayerVersion} to v${newLayerVersion}`,
      layerVersion: newLayerVersion,
      oldLayerVersion,
      isInitialSetup,
    };

    console.log(`✅ [MaxMind DB ${isInitialSetup ? 'Setup' : 'Update'}] Complete!`);
    if (!isInitialSetup) {
      console.log(`   Old Layer version: ${oldLayerVersion}`);
    }
    console.log(`   New Layer version: ${newLayerVersion}`);
    
    if (isInitialSetup) {
      console.log('ℹ️  Next step: Deploy LocationServiceStack to create functions');
    }

    return result;

  } catch (error: any) {
    console.error('❌ [MaxMind DB Update] Failed:', error);
    console.error('   Error stack:', error.stack);
    console.error('   Error name:', error.name);
    console.error('   Error message:', error.message);

    return {
      success: false,
      message: 'Failed to update MaxMind DB',
      error: error.message || error.name || 'UnknownError',
      errorStack: error.stack,
    };

  } finally {
    // Cleanup temp directory
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      console.log('🧹 Cleaned up temporary files');
    } catch (e) {
      console.warn('⚠️  Failed to cleanup temp dir:', e);
    }
  }
}

