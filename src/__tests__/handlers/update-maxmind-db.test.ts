import { handler } from '../../handlers/update-maxmind-db';
import { exec } from 'child_process';
import * as fsPromises from 'fs/promises';
import * as fs from 'fs';
import axios from 'axios';
import archiver from 'archiver';
import { LambdaClient, ResourceNotFoundException } from '@aws-sdk/client-lambda';
import { SSMClient } from '@aws-sdk/client-ssm';

jest.mock('child_process');
jest.mock('fs/promises');
jest.mock('fs');
jest.mock('axios');
jest.mock('archiver');
jest.mock('@aws-sdk/client-lambda');
jest.mock('@aws-sdk/client-ssm');

const mockExec = exec as jest.Mock;
const mockFsPromises = fsPromises as jest.Mocked<typeof fsPromises>;
const mockFs = fs as jest.Mocked<typeof fs>;
const mockAxios = axios as jest.Mocked<typeof axios>;
const mockArchiver = archiver as jest.MockedFunction<typeof archiver>;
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
    mockExec.mockImplementation((cmd, callback) => {
      if (callback) {
        callback(null, { stdout: 'path/to/mmdb', stderr: '' });
      }
      return {} as any;
    });
    mockFsPromises.mkdir = jest.fn().mockResolvedValue(undefined);
    mockFsPromises.readFile = jest.fn().mockResolvedValue(Buffer.from('test'));
    mockFs.createWriteStream = jest.fn().mockReturnValue({
      on: jest.fn((event: string, cb: Function) => {
        if (event === 'finish') cb();
      }),
    } as any);
    mockFs.statSync = jest.fn().mockReturnValue({ size: 100 } as any);
    mockFs.mkdirSync = jest.fn();
    mockFs.rmSync = jest.fn();
    mockFs.copyFileSync = jest.fn();
    mockFs.readFileSync = jest.fn().mockReturnValue(Buffer.from('test'));

    const mockArchive = {
      on: jest.fn(),
      pipe: jest.fn(),
      directory: jest.fn(),
      finalize: jest.fn().mockResolvedValue(undefined),
    };
    mockArchiver.mockReturnValue(mockArchive as any);
  });

  it('should update DB successfully', async () => {
    mockLambdaSend.mockResolvedValueOnce({ LayerVersions: [] });
    mockLambdaSend.mockResolvedValueOnce({ Version: 1, LayerVersionArn: 'arn' });

    const response = await handler();
    expect(response.success).toBe(true);
    expect(mockLambdaSend).toHaveBeenCalled();
  });

  it('should handle download failure', async () => {
    mockAxios.get.mockRejectedValue(new Error('Download error'));

    const response = await handler();
    expect(response.success).toBe(false);
  });
});
