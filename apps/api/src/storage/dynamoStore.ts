import { randomUUID } from "node:crypto";
import type { Room } from "@secret-santa/core";
import { signedAwsFetch, type AwsCredentials } from "../lib/sigv4";
import { ConflictError, type StorageProvider } from "./types";

interface DynamoItem {
  PK?: { S?: string };
  SK?: { S?: string };
  code?: { S?: string };
  data?: { S?: string };
  rev?: { S?: string };
}

interface DynamoOptions {
  tableName: string;
  region: string;
  credentials: AwsCredentials;
  endpoint?: string;
}

/**
 * Single-table DynamoDB adapter. Each room is one item:
 *   PK = ROOM#<CODE>, SK = META, GSI1PK = ROOM, GSI1SK = <CODE>
 * Uses the dependency-free SigV4 signer. The table + GSI are provisioned in
 * infra/template.yaml.
 */
export class DynamoStore implements StorageProvider {
  readonly kind = "dynamo" as const;
  private readonly endpoint: string;
  /** Revision each loaded Room object was read at ("" = item has no rev yet). */
  private readonly loadedRevs = new WeakMap<Room, string>();

  constructor(private readonly options: DynamoOptions) {
    this.endpoint = options.endpoint ?? `https://dynamodb.${options.region}.amazonaws.com/`;
  }

  async init(): Promise<void> {
    // Table and GSI are created by AWS SAM (infra/template.yaml).
  }

  private async call<T>(target: string, payload: unknown): Promise<T> {
    const response = await signedAwsFetch({
      url: this.endpoint,
      service: "dynamodb",
      region: this.options.region,
      method: "POST",
      headers: {
        "content-type": "application/x-amz-json-1.0",
        "x-amz-target": `DynamoDB_20120810.${target}`,
      },
      body: JSON.stringify(payload),
      credentials: this.options.credentials,
      timeoutMs: 10_000,
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`DynamoDB ${target} failed (${response.status}): ${text.slice(0, 400)}`);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }

  async getRoom(code: string): Promise<Room | null> {
    const key = code.toUpperCase();
    const result = await this.call<{ Item?: DynamoItem }>("GetItem", {
      TableName: this.options.tableName,
      Key: { PK: { S: `ROOM#${key}` }, SK: { S: "META" } },
      ConsistentRead: true,
    });
    const raw = result.Item?.data?.S;
    if (!raw) return null;
    const room = JSON.parse(raw) as Room;
    this.loadedRevs.set(room, result.Item?.rev?.S ?? "");
    return room;
  }

  async saveRoom(room: Room): Promise<void> {
    const code = room.code.toUpperCase();
    const expected = this.loadedRevs.get(room);
    const nextRev = randomUUID();
    const condition =
      expected === undefined
        ? {}
        : expected === ""
          ? {
              ConditionExpression: "attribute_exists(PK) AND attribute_not_exists(#rev)",
              ExpressionAttributeNames: { "#rev": "rev" },
            }
          : {
              ConditionExpression: "#rev = :expected",
              ExpressionAttributeNames: { "#rev": "rev" },
              ExpressionAttributeValues: { ":expected": { S: expected } },
            };
    try {
      await this.call("PutItem", {
        TableName: this.options.tableName,
        Item: {
          PK: { S: `ROOM#${code}` },
          SK: { S: "META" },
          GSI1PK: { S: "ROOM" },
          GSI1SK: { S: code },
          code: { S: code },
          rev: { S: nextRev },
          updatedAt: { S: new Date().toISOString() },
          data: { S: JSON.stringify(room) },
        },
        ...condition,
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes("ConditionalCheckFailedException")) {
        throw new ConflictError(code);
      }
      throw error;
    }
    this.loadedRevs.set(room, nextRev);
  }

  async deleteRoom(code: string): Promise<void> {
    await this.call("DeleteItem", {
      TableName: this.options.tableName,
      Key: { PK: { S: `ROOM#${code.toUpperCase()}` }, SK: { S: "META" } },
    });
  }

  async listRoomCodes(): Promise<string[]> {
    const result = await this.call<{ Items?: DynamoItem[] }>("Query", {
      TableName: this.options.tableName,
      IndexName: "GSI1",
      KeyConditionExpression: "GSI1PK = :pk",
      ExpressionAttributeValues: { ":pk": { S: "ROOM" } },
      ProjectionExpression: "code",
    });
    return (result.Items ?? [])
      .map((item) => item.code?.S)
      .filter((code): code is string => Boolean(code))
      .sort();
  }
}
