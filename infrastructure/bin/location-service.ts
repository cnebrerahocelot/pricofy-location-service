#!/usr/bin/env node
/**
 * Pricofy Location Service - CDK App Entry Point
 *
 * Defines Lambda functions for location detection and geocoding operations.
 */

import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { LocationServiceStack } from '../lib/location-service-stack';
import { MaxMindUpdaterStack } from '../lib/maxmind-updater-stack';

const app = new cdk.App();

// Get environment from context (defaults to 'dev')
const environment = app.node.tryGetContext('environment') || 'dev';

// Validate environment
if (!['dev', 'prod'].includes(environment)) {
  throw new Error(`Invalid environment: ${environment}. Must be 'dev' or 'prod'.`);
}

// Common props
const stackProps: cdk.StackProps = {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: 'eu-west-1',
  },
  tags: { 
    Project: "Pricofy",
    Service: "Location-Service",
    Environment: environment,
  },
};

// MaxMind Updater Stack: Automatically updates MaxMind GeoLite2 database
// This stack creates the MaxMind Layer and updater Lambda function
new MaxMindUpdaterStack(app, `PricofyMaxMindUpdaterStack-${environment}`, {
  ...stackProps,
  description: `Pricofy MaxMind Updater (${environment}) - Automatically updates GeoLite2 database`,
  environment,
});

// Location Service Stack: Main Lambda functions for location services
// Note: This stack references the MaxMind Layer by name (created by updater stack)
// The layer is resolved at runtime by Lambda, so no explicit dependency needed
new LocationServiceStack(app, `PricofyLocationServiceStack-${environment}`, {
  ...stackProps,
  description: `Pricofy Location Service (${environment}) - IP geolocation and geocoding Lambda functions`,
  environment,
});

console.log(`✅ Stack names: PricofyMaxMindUpdaterStack-${environment}, PricofyLocationServiceStack-${environment}`);

app.synth();

