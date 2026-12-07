import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';
import type { ServerConfig } from '../config';

export interface MediaObject {
  body: Uint8Array;
  contentType: string;
}

export interface MediaStorage {
  putObject(key: string, body: Uint8Array, contentType: string): Promise<void>;
  getObject(key: string): Promise<MediaObject | null>;
  deleteObject(key: string): Promise<void>;
}

export class InMemoryMediaStorage implements MediaStorage {
  private readonly store = new Map<string, MediaObject>();

  async putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
    this.store.set(key, {
      body: new Uint8Array(body),
      contentType
    });
  }

  async getObject(key: string): Promise<MediaObject | null> {
    const item = this.store.get(key);
    if (!item) {
      return null;
    }
    return {
      body: new Uint8Array(item.body),
      contentType: item.contentType
    };
  }

  async deleteObject(key: string): Promise<void> {
    this.store.delete(key);
  }
}

export interface S3MediaStorageOptions {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
}

export class S3MediaStorage implements MediaStorage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(options: S3MediaStorageOptions) {
    this.bucket = options.bucket;
    this.client = new S3Client({
      region: options.region,
      endpoint: options.endpoint,
      forcePathStyle: Boolean(options.endpoint),
      credentials:
        options.accessKeyId && options.secretAccessKey
          ? {
              accessKeyId: options.accessKeyId,
              secretAccessKey: options.secretAccessKey
            }
          : undefined
    });
  }

  async putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType
      })
    );
  }

  async getObject(key: string): Promise<MediaObject | null> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key
        })
      );
      if (!response.Body) {
        return null;
      }
      const bytes = await response.Body.transformToByteArray();
      return {
        body: bytes,
        contentType: response.ContentType ?? 'application/octet-stream'
      };
    } catch (error: unknown) {
      if (isNotFoundS3Error(error)) {
        return null;
      }
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key
      })
    );
  }
}

function isNotFoundS3Error(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const maybeErr = error as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    maybeErr.name === 'NoSuchKey' ||
    maybeErr.Code === 'NoSuchKey' ||
    maybeErr.$metadata?.httpStatusCode === 404
  );
}

export function createMediaStorage(config: ServerConfig): MediaStorage {
  if (config.s3Bucket) {
    return new S3MediaStorage({
      bucket: config.s3Bucket,
      region: config.s3Region,
      endpoint: config.s3Endpoint,
      accessKeyId: config.s3AccessKey,
      secretAccessKey: config.s3SecretKey
    });
  }
  return new InMemoryMediaStorage();
}
