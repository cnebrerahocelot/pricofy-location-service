import { handler } from '../../handlers/update-maxmind-db';
import { exec } from 'child_process';
import * as fs from 'fs/promises';
import axios from 'axios';
import archiver from 'archiver';
import * as path from 'path';
import * as os from 'os';
// Mock Lambda and SSM clients
import { LambdaClient } from '@aws-sdk/client-lambda';
import { SSMClient } from '@aws-sdk/client-ssm';
import { ListLayerVersionsCommand, PublishLayerVersionCommand, GetFunctionCommand } from '@aws-sdk/client-lambda';
import { ResourceNotFoundException } from '@aws-sdk/client-lambda';

jest.mock('child_process', () => ({ exec: jest.fn() }));
jest.mock('fs/promises');
jest.mock('axios');
(axios.get as jest.Mock).mockResolvedValue({ data: 'mock db content' });
jest.mock('archiver');
(archiver as jest.Mock).mockReturnValue({
  on: jest.fn(),
  pipe: jest.fn(),
  directory: jest.fn(),
  finalize: jest.fn().mockResolvedValue(undefined),
});
// Mock Lambda and SSM clients
jest.mock('@aws-sdk/client-lambda');
const mockLambda = { send: jest.fn().mockResolvedValue({ LayerVersionArn: 'arn' }) };
(LambdaClient as jest.Mock).mockImplementation(() => mockLambda);
jest.mock('path');
jest.mock('os');
(os.tmpdir as jest.Mock).mockReturnValue('/tmp');
(path.join as jest.Mock).mockImplementation((...args) => args.join('/'));
jest.mock('fs');
(fs.mkdirSync as jest.Mock).mockImplementation(() => {});
(fs.readFileSync as jest.Mock).mockReturnValue(Buffer.from('zip content'));
(fs.statSync as jest.Mock).mockReturnValue({ size: 100 });
(fs.rmSync as jest.Mock).mockImplementation(() => {});
// For exec
(child_process.exec as jest.Mock).mockResolvedValue({ stdout: 'path/to/mmdb', stderr: '' });
// SSM mock
(SSMClient as jest.Mock).mockImplementation(() => ({
  send: jest.fn().mockResolvedValue({ Parameter: { Value: 'key' } }),
}));
// Mocks for getMaxMindLicenseKey
(SSMClient as jest.Mock).mockImplementation(() => ({
  send: jest.fn().mockResolvedValue({ Parameter: { Value: 'test-key' } }),
}));
// For downloadMaxMindDB
(axios.get as jest.Mock).mockResolvedValue({ data: { pipe: jest.fn() } });
// Mock writer
jest.mock('fs', () => ({
  createWriteStream: jest.fn().mockReturnValue({
    on: jest.fn((event, cb) => if (event === 'finish') cb()),
  }),
  statSync: jest.fn().mockReturnValue({ size: 100 }),
  mkdirSync: jest.fn(),
  rmSync: jest.fn(),
  copyFileSync: jest.fn(),
  readFileSync: jest.fn().mockReturnValue(Buffer.from('test')),
}));
// Mock exec for tar and zip
(child_process.exec as jest.Mock).mockResolvedValue({ stdout: 'test-path', stderr: '' });
// For publishNewLayerVersion
(LambdaClient as jest.Mock).mockImplementation(() => ({
  send: jest.fn().mockResolvedValue({ Version: 1, LayerVersionArn: 'arn' }),
}));
// Mock getLatestLayerVersion to return null for initial
jest.mock('@aws-sdk/client-lambda', () => ({
  LambdaClient: jest.fn(() => ({
    send: jest.fn().mockImplementation((cmd) => {
      if (cmd instanceof ListLayerVersionsCommand) {
        return { LayerVersions: [] };
      } if (cmd instanceof PublishLayerVersionCommand) {
        return { Version: 1, LayerVersionArn: 'arn' };
      } if (cmd instanceof GetFunctionCommand) {
        throw new ResourceNotFoundException({ message: 'Not found' });
      }
      // etc.
    }),
  })),
  ResourceNotFoundException: class {},
}));
// Add test for initial setup
it('should handle initial setup', async () => {
  const response = await handler();
  expect(response.isInitialSetup).toBe(true);
});
// Test for update
it('should handle update', async () => {
  (mockLambda.send as jest.Mock).mockResolvedValueOnce({ LayerVersions: [{ Version: 1 }] });
  (mockLambda.send as jest.Mock).mockResolvedValueOnce({ Configuration: { Layers: [{ Arn: 'arn:1' }] } });
  const response = await handler();
  expect(response.success).toBe(true);
});

describe('update-maxmind-db handler', () => {
  it('should update DB successfully', async () => {
    // Mock dependencies
    (exec as jest.Mock).mockResolvedValue({ stdout: '', stderr: '' });
    (fs.mkdir as jest.Mock).mockResolvedValue(undefined);
    // etc.

    const response = await handler();
    expect(response.success).toBe(true);
    expect(mockLambda.send).toHaveBeenCalled();
  });

  it('should handle download failure', async () => {
    (axios.get as jest.Mock).mockRejectedValue(new Error('Download error'));
    const response = await handler();
    expect(response.success).toBe(false);
  });

  // Add failure cases
});
