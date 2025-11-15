/**
 * Common Types for Lambda handlers
 */

export interface LambdaEvent {
  body?: string | any;
  headers?: Record<string, string>;
  requestContext?: {
    http?: {
      sourceIp?: string;
    };
    identity?: {
      sourceIp?: string;
    };
  };
}

export interface LambdaResponse {
  statusCode: number;
  headers?: Record<string, string>;
  body: string;
}

