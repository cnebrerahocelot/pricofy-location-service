#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { MaxMindLayerStack } from '../lib/maxmind-layer-stack';
import { LocationServiceStack } from '../lib/location-service-stack';
import { MaxMindUpdaterStack } from '../lib/maxmind-updater-stack';

const app = new cdk.App();

// Get environment from context or default to 'dev'
const environment = (app.node.tryGetContext('environment') || 'dev') as 'dev' | 'prod';

// AWS account and region from environment or context
const account = process.env.CDK_DEFAULT_ACCOUNT || app.node.tryGetContext('account');
const region = process.env.CDK_DEFAULT_REGION || app.node.tryGetContext('region') || 'eu-west-1';

// Common stack props with environment
const stackProps = {
  env: { account, region },
  environment,
};

// ===========================================
// MaxMind Layer Stack
// ===========================================

const layerStack = new MaxMindLayerStack(
  app,
  `PricofyLocationLayerStack-${environment}`,
  stackProps
);

// ===========================================
// Location Service Stack
// ===========================================

const serviceStack = new LocationServiceStack(
  app,
  `PricofyLocationServiceStack-${environment}`,
  stackProps
);

// Ensure Layer is deployed before Service
serviceStack.addDependency(layerStack);

// ===========================================
// MaxMind Updater Stack (Auto-update DB)
// ===========================================

const updaterStack = new MaxMindUpdaterStack(
  app,
  `PricofyMaxMindUpdaterStack-${environment}`,
  stackProps
);

// Ensure Service is deployed before Updater (needs function ARN)
updaterStack.addDependency(serviceStack);

app.synth();

