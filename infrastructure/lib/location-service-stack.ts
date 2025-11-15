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
 * Provides four Lambda functions:
 * 1. detect-location: IP → city/country/coords (MaxMind)
 * 2. geocode: text → coords (Nominatim) - DEPRECATED, usar geocode-by-postal
 * 3. geocode-by-postal: CP/municipio → coords (BD estática)
 * 4. reverse-geocode: GPS coords → CP más cercano (BD estática)
 * 
 * All functions are PRIVATE (no Function URLs, no API Gateway).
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
  public readonly geocodeByPostalFunction: lambda.Function;
  public readonly reverseGeocodeFunction: lambda.Function;

  constructor(scope: Construct, id: string, props: LocationServiceStackProps) {
    super(scope, id, props);

    // Reference MaxMind Layer by name (created by updater Lambda on first run)
    // Layer name: pricofy-maxmind-geolite2-{env}
    // The layer is created automatically by the updater Lambda
    const layerName = `pricofy-maxmind-geolite2-${props.environment}`;
    
    // Get latest version of the Layer
    // Note: Uses a Custom Resource to get latest version at deployment time
    const maxMindLayer = lambda.LayerVersion.fromLayerVersionAttributes(
      this,
      'MaxMindLayer',
      {
        layerVersionArn: `arn:aws:lambda:${cdk.Stack.of(this).region}:${
          cdk.Stack.of(this).account
        }:layer:${layerName}:1`,
        compatibleRuntimes: [lambda.Runtime.NODEJS_20_X],
      }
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
        projectRoot: path.join(__dirname, '../..'), // Mount repo root for access to src/
      },
    });

    // ===========================================
    // Lambda: geocode (Nominatim) - DEPRECATED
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
      description: 'Geocode text location to coordinates using Nominatim (DEPRECATED)',
      functionName: `pricofy-location-geocode-${props.environment}`,
      bundling: {
        minify: true,
        sourceMap: true,
        projectRoot: path.join(__dirname, '../..'), // Mount repo root for access to src/
      },
    });

    // ===========================================
    // Lambda: geocode-by-postal (BD estática)
    // ===========================================
    
    this.geocodeByPostalFunction = new nodejs.NodejsFunction(this, 'GeocodeByPostalFunction', {
      entry: path.join(__dirname, '../../src/handlers/geocode-by-postal.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(5),
      memorySize: 512, // Need memory for 5MB JSON
      environment: {
        ENVIRONMENT: props.environment,
      },
      description: 'Geocode Spanish postal code to coordinates (static DB, unlimited)',
      functionName: `pricofy-geocode-by-postal-${props.environment}`,
      bundling: {
        minify: true,
        sourceMap: true,
        loader: {
          '.json': 'json', // Bundle JSON file
        },
        projectRoot: path.join(__dirname, '../..'), // Mount repo root for access to src/
      },
    });

    // ===========================================
    // Lambda: reverse-geocode (BD estática Haversine)
    // ===========================================
    
    this.reverseGeocodeFunction = new nodejs.NodejsFunction(this, 'ReverseGeocodeFunction', {
      entry: path.join(__dirname, '../../src/handlers/reverse-geocode.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(5),
      memorySize: 512, // Need memory for 5MB JSON + Haversine calculations
      environment: {
        ENVIRONMENT: props.environment,
      },
      description: 'Reverse geocode GPS coords to nearest postal code (static DB)',
      functionName: `pricofy-reverse-geocode-${props.environment}`,
      bundling: {
        minify: true,
        sourceMap: true,
        loader: {
          '.json': 'json', // Bundle JSON file
        },
        projectRoot: path.join(__dirname, '../..'), // Mount repo root for access to src/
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

    new cdk.CfnOutput(this, 'GeocodeByPostalArn', {
      value: this.geocodeByPostalFunction.functionArn,
      exportName: `Pricofy-GeocodeByPostalArn-${props.environment}`,
      description: 'ARN of geocode-by-postal Lambda function',
    });

    new cdk.CfnOutput(this, 'GeocodeByPostalName', {
      value: this.geocodeByPostalFunction.functionName,
      exportName: `Pricofy-GeocodeByPostalName-${props.environment}`,
      description: 'Name of geocode-by-postal Lambda function',
    });

    new cdk.CfnOutput(this, 'ReverseGeocodeArn', {
      value: this.reverseGeocodeFunction.functionArn,
      exportName: `Pricofy-ReverseGeocodeArn-${props.environment}`,
      description: 'ARN of reverse-geocode Lambda function',
    });

    new cdk.CfnOutput(this, 'ReverseGeocodeName', {
      value: this.reverseGeocodeFunction.functionName,
      exportName: `Pricofy-ReverseGeocodeName-${props.environment}`,
      description: 'Name of reverse-geocode Lambda function',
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

