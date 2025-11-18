import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as path from 'path';
import { Construct } from 'constructs';

export interface LocationServiceStackProps extends cdk.StackProps {
  environment: 'dev' | 'prod';
}

/**
 * Pricofy Location Service Stack
 * 
 * Provides three Lambda functions:
 * 1. detect-location: IP → city/country/coords (MaxMind)
 * 2. geocode-by-postal: CP/municipio → coords (BD estática)
 * 3. reverse-geocode: GPS coords → CP más cercano (BD estática)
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
  public readonly geocodeByPostalFunction: lambda.Function;
  public readonly reverseGeocodeFunction: lambda.Function;

  constructor(scope: Construct, id: string, props: LocationServiceStackProps) {
    super(scope, id, props);

    // MaxMind Layer reference
    // NOTE: On first deployment, the layer doesn't exist yet.
    // The updater Lambda will create it on its first execution.
    // After the layer is created, you need to:
    // 1. Run the updater Lambda manually or wait for scheduled execution
    // 2. Update this stack to include the layer ARN
    // 
    // For now, we deploy without the layer. The detect-location function
    // will fail until the layer is created, but the other functions will work.
    // 
    // To add the layer after it's created, uncomment the following:
    // const layerName = `pricofy-maxmind-geolite2-${props.environment}`;
    // const maxMindLayer = lambda.LayerVersion.fromLayerVersionArn(
    //   this,
    //   'MaxMindLayer',
    //   `arn:aws:lambda:${cdk.Stack.of(this).region}:${
    //     cdk.Stack.of(this).account
    //   }:layer:${layerName}:1`
    // );
    const maxMindLayer: lambda.ILayerVersion | undefined = undefined;

    // ===========================================
    // Lambda: detect-location (MaxMind)
    // ===========================================
    
    this.detectLocationFunction = new lambda.Function(this, 'DetectLocationFunction', {
      code: lambda.Code.fromAsset(path.join(__dirname, '../../dist')),
      handler: 'handlers/detect-location.handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 512, // Needs more memory for MaxMind DB
      layers: maxMindLayer ? [maxMindLayer] : undefined, // Layer may not exist on first deployment
      environment: {
        ENVIRONMENT: props.environment,
      },
      description: 'Detect user location from IP using MaxMind GeoLite2',
      functionName: `pricofy-location-detect-${props.environment}`,
    });

    // ===========================================
    // Lambda: geocode-by-postal (BD estática)
    // ===========================================
    
    this.geocodeByPostalFunction = new lambda.Function(this, 'GeocodeByPostalFunction', {
      code: lambda.Code.fromAsset(path.join(__dirname, '../../dist')),
      handler: 'handlers/geocode-by-postal.handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(5),
      memorySize: 512, // Need memory for 5MB JSON
      environment: {
        ENVIRONMENT: props.environment,
      },
      description: 'Geocode Spanish postal code to coordinates (static DB, unlimited)',
      functionName: `pricofy-geocode-by-postal-${props.environment}`,
    });

    // ===========================================
    // Lambda: reverse-geocode (BD estática Haversine)
    // ===========================================
    
    this.reverseGeocodeFunction = new lambda.Function(this, 'ReverseGeocodeFunction', {
      code: lambda.Code.fromAsset(path.join(__dirname, '../../dist')),
      handler: 'handlers/reverse-geocode.handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(5),
      memorySize: 512, // Need memory for 5MB JSON + Haversine calculations
      environment: {
        ENVIRONMENT: props.environment,
      },
      description: 'Reverse geocode GPS coords to nearest postal code (static DB)',
      functionName: `pricofy-reverse-geocode-${props.environment}`,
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

