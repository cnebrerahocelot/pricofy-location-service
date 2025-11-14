import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as path from 'path';
import { Construct } from 'constructs';

export interface LocationServiceStackProps extends cdk.StackProps {
  environment: 'dev' | 'prod';
}

/**
 * Pricofy Location Service Stack
 * 
 * Provides two Lambda functions:
 * 1. detect-location: IP → city/country/coords (MaxMind)
 * 2. geocode: text → coords (Nominatim)
 * 
 * Both functions are PRIVATE (no Function URLs, no API Gateway).
 * Only invokable by pricofy-api via IAM role.
 * 
 * Security:
 * - No public endpoints
 * - IAM-based invocation only
 * - Invoked by pricofy-api as secure proxy
 */
export class LocationServiceStack extends cdk.Stack {
  public readonly detectLocationFunction: lambda.Function;
  public readonly geocodeFunction: lambda.Function;

  constructor(scope: Construct, id: string, props: LocationServiceStackProps) {
    super(scope, id, props);

    // Import MaxMind Layer
    const maxMindLayerArn = cdk.Fn.importValue(
      `Pricofy-MaxMindLayerArn-${props.environment}`
    );
    const maxMindLayer = lambda.LayerVersion.fromLayerVersionArn(
      this,
      'MaxMindLayer',
      maxMindLayerArn
    );

    // ===========================================
    // Lambda: detect-location (MaxMind)
    // ===========================================
    
    this.detectLocationFunction = new nodejs.NodejsFunction(this, 'DetectLocationFunction', {
      entry: path.join(__dirname, '../../src/handlers/detect-location.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 512, // Needs more memory for MaxMind DB
      layers: [maxMindLayer],
      environment: {
        ENVIRONMENT: props.environment,
      },
      description: 'Detect user location from IP using MaxMind GeoLite2',
      functionName: `pricofy-location-detect-${props.environment}`,
      bundling: {
        minify: true,
        sourceMap: true,
        externalModules: [
          '@maxmind/geoip2-node', // Provided by Layer
        ],
      },
    });

    // ===========================================
    // Lambda: geocode (Nominatim)
    // ===========================================
    
    this.geocodeFunction = new nodejs.NodejsFunction(this, 'GeocodeFunction', {
      entry: path.join(__dirname, '../../src/handlers/geocode.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(15),
      memorySize: 256,
      environment: {
        ENVIRONMENT: props.environment,
      },
      description: 'Geocode text location to coordinates using Nominatim',
      functionName: `pricofy-location-geocode-${props.environment}`,
      bundling: {
        minify: true,
        sourceMap: true,
      },
    });

    // ===========================================
    // Exports (for pricofy-api to import)
    // ===========================================
    
    new cdk.CfnOutput(this, 'DetectLocationArn', {
      value: this.detectLocationFunction.functionArn,
      exportName: `Pricofy-DetectLocationArn-${props.environment}`,
      description: 'ARN of detect-location Lambda function',
    });

    new cdk.CfnOutput(this, 'DetectLocationName', {
      value: this.detectLocationFunction.functionName,
      exportName: `Pricofy-DetectLocationName-${props.environment}`,
      description: 'Name of detect-location Lambda function',
    });

    new cdk.CfnOutput(this, 'GeocodeArn', {
      value: this.geocodeFunction.functionArn,
      exportName: `Pricofy-GeocodeArn-${props.environment}`,
      description: 'ARN of geocode Lambda function',
    });

    new cdk.CfnOutput(this, 'GeocodeName', {
      value: this.geocodeFunction.functionName,
      exportName: `Pricofy-GeocodeName-${props.environment}`,
      description: 'Name of geocode Lambda function',
    });

    // ===========================================
    // Tags
    // ===========================================
    
    cdk.Tags.of(this).add('Project', 'Pricofy');
    cdk.Tags.of(this).add('Environment', props.environment);
    cdk.Tags.of(this).add('Component', 'Location-Service');
    cdk.Tags.of(this).add('ManagedBy', 'CDK');
  }
}

