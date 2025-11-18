import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import * as path from 'path';
import { Construct } from 'constructs';

export interface MaxMindUpdaterStackProps extends cdk.StackProps {
  environment: 'dev' | 'prod';
}

/**
 * MaxMind DB Auto-Updater Stack
 * 
 * Scheduled Lambda (monthly) that:
 * 1. Downloads latest GeoLite2-City from MaxMind
 * 2. Creates new Lambda Layer version
 * 3. Updates detect-location function to use new Layer
 * 
 * Trigger: EventBridge scheduled rule (1st of each month at 3am UTC)
 * 
 * Benefits vs GitHub Actions:
 * - AWS-native (no external dependencies)
 * - Free (within Lambda Free Tier)
 * - Faster (no checkout/build overhead)
 * - CloudWatch logs
 */
export class MaxMindUpdaterStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: MaxMindUpdaterStackProps) {
    super(scope, id, props);

    const LAYER_NAME = `pricofy-maxmind-geolite2-${props.environment}`;
    const FUNCTION_NAME = `pricofy-location-detect-${props.environment}`;

    // ========================================
    // SSM Parameter for MaxMind License Key
    // ========================================
    
    // Note: Value must be set manually first time:
    // aws ssm put-parameter \
    //   --name /pricofy/dev/maxmind-license-key \
    //   --value "YOUR_MAXMIND_LICENSE_KEY" \
    //   --type SecureString \
    //   --profile pricofy-dev

    const licenseKeyParam = ssm.StringParameter.fromSecureStringParameterAttributes(
      this,
      'MaxMindLicenseKey',
      {
        parameterName: `/pricofy/${props.environment}/maxmind-license-key`,
      }
    );

    // ========================================
    // Lambda: Update MaxMind DB
    // ========================================
    
    const updaterFunction = new lambda.Function(this, 'UpdateMaxMindDB', {
      code: lambda.Code.fromAsset(path.join(__dirname, '../../dist')),
      handler: 'handlers/update-maxmind-db.handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.minutes(5), // Needs time to download ~70MB
      memorySize: 1024, // Needs memory for zip operations
      ephemeralStorageSize: cdk.Size.mebibytes(1024), // 1GB temp storage for DB
      environment: {
        ENVIRONMENT: props.environment,
        AWS_ACCOUNT_ID: this.account,
        // AWS_REGION is reserved (use AWS_DEFAULT_REGION instead)
      },
      description: 'Auto-updates MaxMind GeoLite2-City database monthly',
      functionName: `pricofy-maxmind-updater-${props.environment}`,
    });

    // Grant permissions to read MaxMind license key from SSM
    updaterFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: [
        'ssm:GetParameter',
        'ssm:GetParameters',
      ],
      resources: [
        `arn:aws:ssm:${this.region}:${this.account}:parameter/pricofy/${props.environment}/maxmind-license-key`,
      ],
    }));

    // Grant permissions to manage Lambda Layers
    updaterFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: [
        'lambda:PublishLayerVersion',
        'lambda:ListLayerVersions', // For smart detection
        'lambda:DeleteLayerVersion', // For cleanup old versions
      ],
      resources: [
        `arn:aws:lambda:${this.region}:${this.account}:layer:${LAYER_NAME}`,
        `arn:aws:lambda:${this.region}:${this.account}:layer:${LAYER_NAME}:*`,
      ],
    }));

    // Grant permissions to update function configuration
    updaterFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: [
        'lambda:GetFunction',
        'lambda:UpdateFunctionConfiguration',
      ],
      resources: [
        `arn:aws:lambda:${this.region}:${this.account}:function:${FUNCTION_NAME}`,
      ],
    }));

    // ========================================
    // EventBridge: Weekly Schedule
    // ========================================
    
    // Run every Wednesday at 3am UTC (day after MaxMind updates on Tuesday)
    const updateRule = new events.Rule(this, 'WeeklyUpdateRule', {
      schedule: events.Schedule.cron({
        minute: '0',
        hour: '3',
        weekDay: 'WED', // Wednesday (MaxMind updates Tuesday)
        month: '*',
        year: '*',
      }),
      description: `Weekly MaxMind DB update for ${props.environment}`,
      ruleName: `pricofy-maxmind-update-${props.environment}`,
    });

    // Add Lambda as target
    updateRule.addTarget(new targets.LambdaFunction(updaterFunction));

    // ========================================
    // Outputs
    // ========================================
    
    new cdk.CfnOutput(this, 'UpdaterFunctionName', {
      value: updaterFunction.functionName,
      exportName: `Pricofy-MaxMindUpdaterName-${props.environment}`,
      description: 'Name of MaxMind DB updater function',
    });

    new cdk.CfnOutput(this, 'UpdateSchedule', {
      value: 'Every Wednesday at 3am UTC (weekly)',
      description: 'MaxMind DB update schedule',
    });

    // ========================================
    // Tags
    // ========================================
    
    cdk.Tags.of(this).add('Project', 'Pricofy');
    cdk.Tags.of(this).add('Environment', props.environment);
    cdk.Tags.of(this).add('Component', 'MaxMind-Updater');
    cdk.Tags.of(this).add('ManagedBy', 'CDK');
  }
}

