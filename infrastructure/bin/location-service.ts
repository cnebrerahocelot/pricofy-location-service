#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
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
// MaxMind Updater Stack (Creates Layer + Auto-updates)
// ===========================================
//
// This Lambda creates the MaxMind Layer on first run
// and updates it weekly via EventBridge

const updaterStack = new MaxMindUpdaterStack(
  app,
  `PricofyMaxMindUpdaterStack-${environment}`,
  stackProps
);

// ===========================================
// Location Service Stack
// ===========================================
//
// Note: The Layer MUST exist before deploying this stack
// Deploy updaterStack first, then invoke the Lambda to create the Layer

const serviceStack = new LocationServiceStack(
  app,
  `PricofyLocationServiceStack-${environment}`,
  stackProps
);

// Ensure Updater is deployed before Service (creates Layer)
serviceStack.addDependency(updaterStack);

app.synth();

