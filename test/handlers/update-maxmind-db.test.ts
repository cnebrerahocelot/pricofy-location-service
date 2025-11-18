import * as child_process from 'child_process';
import * as fsPromises from 'fs/promises';
import * as fs from 'fs';
import axios from 'axios';
import { LambdaClient, ResourceNotFoundException } from '@aws-sdk/client-lambda';
import { SSMClient } from '@aws-sdk/client-ssm';

jest.mock('child_process');
jest.mock('fs/promises');
jest.mock('fs');
jest.mock('axios');
jest.mock('@aws-sdk/client-lambda');
jest.mock('@aws-sdk/client-ssm');

const mockExec = jest.spyOn(child_process, 'exec') as jest.Mock;
const mockFsPromises = fsPromises as jest.Mocked<typeof fsPromises>;
const mockFs = fs as jest.Mocked<typeof fs>;
const mockAxios = axios as jest.Mocked<typeof axios>;
const mockLambdaClient = LambdaClient as jest.MockedClass<typeof LambdaClient>;
const mockSSMClient = SSMClient as jest.MockedClass<typeof SSMClient>;

describe('update-maxmind-db handler', () => {
  let mockLambdaSend: jest.Mock;
  let mockSSMSend: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();

    mockLambdaSend = jest.fn();
    mockSSMSend = jest.fn();

    mockLambdaClient.mockImplementation(() => ({
      send: mockLambdaSend,
    }) as any);

    mockSSMClient.mockImplementation(() => ({
      send: mockSSMSend,
    }) as any);

    mockSSMSend.mockResolvedValue({ Parameter: { Value: 'test-key' } });
    mockAxios.get.mockResolvedValue({ data: 'mock db content' } as any);
    mockExec.mockImplementation((cmd: string) => {
      // Handle different commands
      if (cmd.includes('find')) {
        return Promise.resolve({ 
          stdout: '/tmp/path/GeoLite2-City.mmdb\n', 
          stderr: '' 
        });
      }
      if (cmd.includes('npm init')) {
        return Promise.resolve({ stdout: '', stderr: '' });
      }
      if (cmd.includes('npm install')) {
        return Promise.resolve({ stdout: '', stderr: '' });
      }
      if (cmd.includes('zip')) {
        return Promise.resolve({ stdout: '', stderr: '' });
      }
      if (cmd.includes('tar')) {
        return Promise.resolve({ stdout: '', stderr: '' });
      }
      return Promise.resolve({ stdout: '', stderr: '' });
    });
    // Handler uses fs.mkdirSync, not fsPromises.mkdir, so we don't need to mock fsPromises.mkdir
    jest.spyOn(mockFs, 'createWriteStream').mockReturnValue({
      on: jest.fn((event: string, cb: Function) => {
        if (event === 'finish') cb();
      }),
    } as any);
    jest.spyOn(mockFs, 'statSync').mockReturnValue({ size: 100 } as any);
    jest.spyOn(mockFs, 'mkdirSync').mockImplementation(() => undefined);
    jest.spyOn(mockFs, 'rmSync').mockImplementation(() => undefined);
    jest.spyOn(mockFs, 'copyFileSync').mockImplementation(() => undefined);
    jest.spyOn(mockFs, 'readFileSync').mockReturnValue(Buffer.from('test'));
    jest.spyOn(mockFs, 'existsSync').mockReturnValue(true);
  });

  it('should update DB successfully', async () => {
    // Use jest.isolateModules to get a fresh handler instance with mocked clients
    await jest.isolateModules(async () => {
      // Re-setup all mocks inside isolateModules
      const isolatedMockLambdaSend = jest.fn();
      const isolatedMockSSMSend = jest.fn();
      mockLambdaClient.mockImplementation(() => ({
        send: isolatedMockLambdaSend,
      }) as any);
      mockSSMClient.mockImplementation(() => ({
        send: isolatedMockSSMSend,
      }) as any);
      
      isolatedMockSSMSend.mockResolvedValue({ Parameter: { Value: 'test-key' } });
      // Mock axios to return a stream-like object
      const mockStream = {
        pipe: jest.fn(),
      };
      mockAxios.get.mockResolvedValue({ data: mockStream } as any);
      mockExec.mockImplementation((cmd: string) => {
        if (cmd.includes('find')) {
          return Promise.resolve({ stdout: '/tmp/path/GeoLite2-City.mmdb\n', stderr: '' });
        }
        return Promise.resolve({ stdout: '', stderr: '' });
      });
      jest.spyOn(mockFs, 'createWriteStream').mockReturnValue({
        on: jest.fn((event: string, cb: Function) => { if (event === 'finish') cb(); }),
      } as any);
      jest.spyOn(mockFs, 'statSync').mockReturnValue({ size: 100 } as any);
      jest.spyOn(mockFs, 'mkdirSync').mockImplementation(() => undefined);
      jest.spyOn(mockFs, 'rmSync').mockImplementation(() => undefined);
      jest.spyOn(mockFs, 'copyFileSync').mockImplementation(() => undefined);
      jest.spyOn(mockFs, 'readFileSync').mockReturnValue(Buffer.from('test'));
      jest.spyOn(mockFs, 'existsSync').mockReturnValue(true);
      
      // Mock the sequence of Lambda calls:
      isolatedMockLambdaSend
        .mockResolvedValueOnce({ LayerVersions: [] }) // getLatestLayerVersion - no existing layer
        .mockResolvedValueOnce({ Version: 1, LayerVersionArn: 'arn:aws:lambda:us-east-1:123456789012:layer:pricofy-maxmind-geolite2-dev:1' }) // publishNewLayerVersion
        .mockRejectedValueOnce({ name: 'ResourceNotFoundException' }); // updateFunctionLayer - function doesn't exist yet

      const { handler } = require('../../src/handlers/update-maxmind-db');
      const response = await handler();
      if (!response.success) {
        console.log('Handler error:', response.error);
      }
      expect(response.success).toBe(true);
      expect(isolatedMockLambdaSend).toHaveBeenCalled();
    });
  });

  it('should handle download failure', async () => {
    await jest.isolateModules(async () => {
      const isolatedMockLambdaSend = jest.fn();
      const isolatedMockSSMSend = jest.fn();
      mockLambdaClient.mockImplementation(() => ({
        send: isolatedMockLambdaSend,
      }) as any);
      mockSSMClient.mockImplementation(() => ({
        send: isolatedMockSSMSend,
      }) as any);
      
      isolatedMockSSMSend.mockResolvedValue({ Parameter: { Value: 'test-key' } });
      mockAxios.get.mockRejectedValue(new Error('Download error'));
      
      // Setup mocks for fs operations
      jest.spyOn(mockFs, 'mkdirSync').mockImplementation(() => undefined);

      const { handler: isolatedHandler } = require('../../src/handlers/update-maxmind-db');
      const response = await isolatedHandler();
      expect(response.success).toBe(false);
    });
  });
});
