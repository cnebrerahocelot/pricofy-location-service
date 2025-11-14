/**
 * Update MaxMind DB Handler
 * 
 * Scheduled Lambda (weekly via EventBridge) that:
 * 1. Downloads latest GeoLite2-City from MaxMind
 * 2. Creates new Lambda Layer version
 * 3. Updates detect-location function to use new Layer
 * 
 * Requires:
 * - MAXMIND_LICENSE_KEY env var (from SSM Parameter Store)
 * - IAM permissions: lambda:PublishLayerVersion, lambda:UpdateFunctionConfiguration
 * 
 * Trigger: EventBridge scheduled rule (weekly - every Wednesday at 3am UTC)
 */

import { 
  LambdaClient, 
  PublishLayerVersionCommand,
  UpdateFunctionConfigurationCommand,
  GetFunctionCommand,
} from '@aws-sdk/client-lambda';
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import axios from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as child_process from 'child_process';
import { promisify } from 'util';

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
  oldLayerVersion?: number;
  error?: string;
}

/**
 * Get MaxMind license key from SSM Parameter Store
 */
async function getMaxMindLicenseKey(): Promise<string> {
  try {
    const response = await ssm.send(new GetParameterCommand({
      Name: `/pricofy/${ENVIRONMENT}/maxmind-license-key`,
      WithDecryption: true,
    }));

    const key = response.Parameter?.Value;
    if (!key) {
      throw new Error('MaxMind license key not found in SSM');
    }

    return key;
  } catch (error) {
    console.error('❌ Error getting MaxMind license key from SSM:', error);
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

    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    const stats = fs.statSync(tarPath);
    console.log(`✅ Downloaded ${(stats.size / 1024 / 1024).toFixed(2)} MB`);

    // Extract tar.gz
    console.log('📦 Extracting archive...');
    await exec(`tar -xzf ${tarPath} -C ${tmpDir}`);

    // Find .mmdb file
    const { stdout } = await exec(`find ${tmpDir} -name "GeoLite2-City.mmdb" -type f`);
    const mmdbPath = stdout.trim().split('\n')[0];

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

  // Install @maxmind/geoip2-node
  console.log('📥 Installing @maxmind/geoip2-node...');
  await exec(`cd ${nodejsDir} && npm init -y && npm install @maxmind/geoip2-node --save --production`);

  // Create zip
  console.log('🗜️  Creating zip...');
  await exec(`cd ${layerDir} && zip -r ${zipPath} nodejs/ -q`);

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
 * Update function to use new Layer version
 */
async function updateFunctionLayer(newLayerVersion: number): Promise<number> {
  console.log(`🔄 Updating function ${FUNCTION_NAME} to use Layer v${newLayerVersion}...`);

  try {
    // Get current function config
    const currentConfig = await lambda.send(new GetFunctionCommand({
      FunctionName: FUNCTION_NAME,
    }));

    const currentLayers = currentConfig.Configuration?.Layers || [];
    const oldLayerArn = currentLayers.find(l => l.Arn?.includes(LAYER_NAME))?.Arn;
    const oldVersion = oldLayerArn ? parseInt(oldLayerArn.split(':').pop() || '0') : 0;

    console.log(`   Current Layer version: ${oldVersion}`);

    // Build new Layer ARN with new version
    const newLayerArn = oldLayerArn
      ? oldLayerArn.replace(`:${oldVersion}`, `:${newLayerVersion}`)
      : `arn:aws:lambda:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:layer:${LAYER_NAME}:${newLayerVersion}`;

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

  } catch (error) {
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
    // 1. Get MaxMind license key from SSM
    const licenseKey = await getMaxMindLicenseKey();

    // 2. Download latest DB
    const mmdbPath = await downloadMaxMindDB(licenseKey, tmpDir);

    // 3. Create Layer zip
    const zipPath = await createLayerZip(mmdbPath, tmpDir);

    // 4. Publish new Layer version
    const newLayerVersion = await publishNewLayerVersion(zipPath);

    // 5. Update function to use new Layer
    const oldLayerVersion = await updateFunctionLayer(newLayerVersion);

    const result: UpdateResult = {
      success: true,
      message: `Successfully updated MaxMind DB from Layer v${oldLayerVersion} to v${newLayerVersion}`,
      layerVersion: newLayerVersion,
      oldLayerVersion,
    };

    console.log('✅ [MaxMind DB Update] Complete!');
    console.log(`   Old Layer version: ${oldLayerVersion}`);
    console.log(`   New Layer version: ${newLayerVersion}`);

    return result;

  } catch (error: any) {
    console.error('❌ [MaxMind DB Update] Failed:', error);

    return {
      success: false,
      message: 'Failed to update MaxMind DB',
      error: error.message,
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

