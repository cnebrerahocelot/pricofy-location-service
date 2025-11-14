import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as path from 'path';
import { Construct } from 'constructs';

export interface MaxMindLayerStackProps extends cdk.StackProps {
  environment: 'dev' | 'prod';
}

/**
 * MaxMind GeoLite2 Lambda Layer Stack
 * 
 * Provides GeoLite2-City database and @maxmind/geoip2-node library
 * for IP geolocation in Lambda functions.
 * 
 * Features:
 * - IP to city/country/coords detection
 * - ~70MB DB uncompressed, ~25MB compressed
 * - City-level accuracy (~80-90%)
 * - Coordinate precision ±5-50km
 * - Cold start: ~200-500ms (load DB)
 * - Warm: <50ms
 * 
 * Update frequency: Weekly (manual for now)
 * 
 * Privacy compliance:
 * - Only city + postal code stored
 * - No street/number data
 * - GDPR compliant (data minimization)
 */
export class MaxMindLayerStack extends cdk.Stack {
  public readonly layer: lambda.LayerVersion;

  constructor(scope: Construct, id: string, props: MaxMindLayerStackProps) {
    super(scope, id, props);

    const layerPath = path.join(__dirname, '../layers/maxmind-layer.zip');

    // Lambda Layer with MaxMind DB
    this.layer = new lambda.LayerVersion(this, 'MaxMindLayer', {
      code: lambda.Code.fromAsset(layerPath),
      compatibleRuntimes: [lambda.Runtime.NODEJS_20_X],
      description: `MaxMind GeoLite2-City DB + @maxmind/geoip2-node (${props.environment})`,
      layerVersionName: `pricofy-maxmind-geolite2-${props.environment}`,
      removalPolicy: props.environment === 'prod'
        ? cdk.RemovalPolicy.RETAIN
        : cdk.RemovalPolicy.DESTROY,
    });

    // Export Layer ARN for use in other stacks
    new cdk.CfnOutput(this, 'MaxMindLayerArn', {
      value: this.layer.layerVersionArn,
      exportName: `Pricofy-MaxMindLayerArn-${props.environment}`,
      description: 'ARN of MaxMind GeoLite2 Lambda Layer',
    });

    new cdk.CfnOutput(this, 'MaxMindLayerVersion', {
      value: this.layer.layerVersionArn.split(':').pop() || '',
      exportName: `Pricofy-MaxMindLayerVersion-${props.environment}`,
      description: 'Version number of MaxMind Layer',
    });

    // Tag for cost tracking
    cdk.Tags.of(this).add('Project', 'Pricofy');
    cdk.Tags.of(this).add('Environment', props.environment);
    cdk.Tags.of(this).add('Component', 'MaxMind-Layer');
    cdk.Tags.of(this).add('ManagedBy', 'CDK');
  }
}

