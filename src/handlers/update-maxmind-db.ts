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
import { Logger } from '../utils/logger';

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
    Logger.error('MaxMindUpdater', 'Failed to get license key from SSM', error);
    throw error;
  }
}

/**
 * Download GeoLite2-City database from MaxMind
 */
async function downloadMaxMindDB(licenseKey: string, tmpDir: string): Promise<string> {
  const url = `https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-City&license_key=${licenseKey}&suffix=tar.gz`;
  const tarPath = path.join(tmpDir, 'GeoLite2-City.tar.gz');

  Logger.info('MaxMindUpdater', 'Downloading GeoLite2-City database', { url });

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
    const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
    Logger.info('MaxMindUpdater', 'Database downloaded successfully', { sizeMB });

    // Extract tar.gz
    Logger.debug('MaxMindUpdater', 'Extracting archive', { tarPath });
    await exec(`tar -xzf ${tarPath} -C ${tmpDir}`);

    // Find .mmdb file
    const { stdout } = await exec(`find ${tmpDir} -name "GeoLite2-City.mmdb" -type f`);
    const mmdbPath = stdout.trim().split('\n')[0];

    if (!mmdbPath || !fs.existsSync(mmdbPath)) {
      throw new Error('GeoLite2-City.mmdb not found in extracted archive');
    }

    Logger.info('MaxMindUpdater', 'Archive extracted successfully', { mmdbPath });
    return mmdbPath;

  } catch (error) {
    Logger.error('MaxMindUpdater', 'Failed to download MaxMind DB', error);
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

  Logger.info('MaxMindUpdater', 'Creating Lambda Layer structure', { layerDir });

  // Create structure
  fs.mkdirSync(nodejsDir, { recursive: true });

  // Copy .mmdb file
  fs.copyFileSync(mmdbPath, path.join(nodejsDir, 'GeoLite2-City.mmdb'));
  Logger.debug('MaxMindUpdater', 'Copied .mmdb file', { mmdbPath, target: nodejsDir });

  // Install @maxmind/geoip2-node
  Logger.debug('MaxMindUpdater', 'Installing @maxmind/geoip2-node', { nodejsDir });
  await exec(`cd ${nodejsDir} && npm init -y && npm install @maxmind/geoip2-node --save --production`);

  // Create zip
  Logger.debug('MaxMindUpdater', 'Creating zip archive', { zipPath });
  await exec(`cd ${layerDir} && zip -r ${zipPath} nodejs/ -q`);

  const stats = fs.statSync(zipPath);
  const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
  Logger.info('MaxMindUpdater', 'Layer zip created successfully', { sizeMB, zipPath });

  return zipPath;
}

/**
 * Publish new Lambda Layer version
 */
async function publishNewLayerVersion(zipPath: string): Promise<number> {
  Logger.info('MaxMindUpdater', 'Publishing new Lambda Layer version', { layerName: LAYER_NAME });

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
    Logger.info('MaxMindUpdater', 'Layer version published successfully', {
      version,
      layerArn: response.LayerVersionArn,
    });

    return version;

  } catch (error) {
    Logger.error('MaxMindUpdater', 'Failed to publish Layer version', error, { layerName: LAYER_NAME });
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
      Logger.info('MaxMindUpdater', 'Layer exists', { layerName: LAYER_NAME, latestVersion });
      return latestVersion;
    }

    Logger.info('MaxMindUpdater', 'Layer does not exist yet (initial setup)', { layerName: LAYER_NAME });
    return null;

  } catch (error: any) {
    if (error.name === 'ResourceNotFoundException') {
      Logger.info('MaxMindUpdater', 'Layer does not exist yet (initial setup)', { layerName: LAYER_NAME });
      return null;
    }
    Logger.error('MaxMindUpdater', 'Failed to check Layer existence', error, { layerName: LAYER_NAME });
    throw error;
  }
}

/**
 * Update function to use new Layer version
 * Smart: Skips if function doesn't exist yet (initial CDK deployment)
 */
async function updateFunctionLayer(newLayerVersion: number): Promise<number | null> {
  Logger.info('MaxMindUpdater', 'Updating function to use new Layer version', {
    functionName: FUNCTION_NAME,
    newLayerVersion,
  });

  try {
    // Check if function exists
    const currentConfig = await lambda.send(new GetFunctionCommand({
      FunctionName: FUNCTION_NAME,
    }));

    const currentLayers = currentConfig.Configuration?.Layers || [];
    const oldLayerArn = currentLayers.find(l => l.Arn?.includes(LAYER_NAME))?.Arn;
    const oldVersion = oldLayerArn ? parseInt(oldLayerArn.split(':').pop() || '0') : null;

    Logger.debug('MaxMindUpdater', 'Current function configuration', {
      functionName: FUNCTION_NAME,
      currentLayerVersion: oldVersion || 'none',
    });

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

    Logger.info('MaxMindUpdater', 'Function updated to new Layer version', {
      functionName: FUNCTION_NAME,
      newLayerVersion,
      oldVersion,
    });
    return oldVersion;

  } catch (error: any) {
    if (error.name === 'ResourceNotFoundException') {
      Logger.info('MaxMindUpdater', 'Function does not exist yet (will be created by CDK)', {
        functionName: FUNCTION_NAME,
        layerVersion: newLayerVersion,
      });
      return null;
    }
    Logger.error('MaxMindUpdater', 'Failed to update function Layer', error, {
      functionName: FUNCTION_NAME,
      newLayerVersion,
    });
    throw error;
  }
}

/**
 * Lambda handler
 * Triggered by EventBridge scheduled rule (monthly)
 */
export async function handler(): Promise<UpdateResult> {
  Logger.info('MaxMindUpdater', 'Starting update process', {
    environment: ENVIRONMENT,
    layerName: LAYER_NAME,
    functionName: FUNCTION_NAME,
  });

  const tmpDir = path.join(os.tmpdir(), `maxmind-update-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    // 0. Check if this is initial setup or update
    const existingLayerVersion = await getLatestLayerVersion();
    const isInitialSetup = existingLayerVersion === null;

    if (isInitialSetup) {
      Logger.info('MaxMindUpdater', 'Initial setup detected', { layerName: LAYER_NAME });
    } else {
      Logger.info('MaxMindUpdater', 'Updating existing Layer', {
        layerName: LAYER_NAME,
        existingVersion: existingLayerVersion,
      });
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

    Logger.info('MaxMindUpdater', `${isInitialSetup ? 'Initial setup' : 'Update'} complete`, {
      isInitialSetup,
      newLayerVersion,
      oldLayerVersion,
      layerName: LAYER_NAME,
    });
    
    if (isInitialSetup) {
      Logger.info('MaxMindUpdater', 'Next step: Deploy LocationServiceStack to create functions');
    }

    return result;

  } catch (error: any) {
    Logger.error('MaxMindUpdater', 'Update process failed', error, {
      environment: ENVIRONMENT,
      layerName: LAYER_NAME,
    });

    return {
      success: false,
      message: 'Failed to update MaxMind DB',
      error: error.message,
    };

  } finally {
    // Cleanup temp directory
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      Logger.debug('MaxMindUpdater', 'Cleaned up temporary files', { tmpDir });
    } catch (e) {
      Logger.warn('MaxMindUpdater', 'Failed to cleanup temp directory', { tmpDir, error: e });
    }
  }
}

