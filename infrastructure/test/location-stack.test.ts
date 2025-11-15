/**
 * CDK tests for Location Service Stack
 */

import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { LocationServiceStack } from '../lib/location-service-stack'; // Adjust import as needed

describe('Location Service Stack', () => {
  const app = new cdk.App();
  const stack = new LocationServiceStack(app, 'TestStack', {
    env: { account: 'test-account', region: 'us-east-1' },
    environment: 'dev',
  });
  const template = Template.fromStack(stack);

  it('should create Lambda functions', () => {
    template.resourceCountIs('AWS::Lambda::Function', 5); // Adjust to actual count
  });

  it('should create MaxMind Lambda Layer', () => {
    template.resourceCountIs('AWS::Lambda::LayerVersion', 1);
  });

  it('should configure Lambda with Layer', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Layers: [{ Ref: /MaxMindLayer/ }],
    });
  });

  it('should have proper memory for MaxMind DB', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      MemorySize: 512,
    });
  });
});

