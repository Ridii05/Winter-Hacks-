import { createSign, generateKeyPairSync } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthService } from "../src/auth";

const REGION = "ap-south-1";
const POOL = "ap-south-1_TestPool1";
const CLIENT = "test-client-id";
const ISS = `https://cognito-idp.${REGION}.amazonaws.com/${POOL}`;

let privateKey: ReturnType<typeof generateKeyPairSync>["privateKey"];
let jwks: { keys: unknown[] };

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function sign(claims: Record<string, unknown>, header: Record<string, unknown> = {}): string {
  const head = b64({ alg: "RS256", kid: "k1", typ: "JWT", ...header });
  const body = b64(claims);
  const signature = createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url");
  return `${head}.${body}.${signature}`;
}

function goodClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: ISS,
    aud: CLIENT,
    token_use: "id",
    iat: now,
    exp: now + 600,
    name: "Dev",
    "custom:participant_id": "p_dev",
    "custom:room_code": "winter26",
    ...overrides,
  };
}

function makeAuth(): AuthService {
  return new AuthService("unit-test-secret-unit-test-secret!", {
    cognitoUserPoolId: POOL,
    cognitoRegion: REGION,
    cognitoClientId: CLIENT,
  });
}

beforeAll(() => {
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  privateKey = pair.privateKey;
  const jwk = pair.publicKey.export({ format: "jwk" });
  jwks = { keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(jwks), { status: 200 })),
  );
});

afterEach(() => vi.clearAllMocks());

describe("Cognito token verification (mocked JWKS)", () => {
  it("accepts a valid ID token from our pool and maps its claims", async () => {
    const claims = await makeAuth().verify(sign(goodClaims()));
    expect(claims).toMatchObject({ participantId: "p_dev", roomCode: "WINTER26", kind: "cognito" });
  });

  it("rejects a token from a different issuer", async () => {
    const forged = sign(goodClaims({ iss: "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_Other" }));
    expect(await makeAuth().verify(forged)).toBeNull();
  });

  it("rejects access tokens (token_use must be id)", async () => {
    expect(await makeAuth().verify(sign(goodClaims({ token_use: "access" })))).toBeNull();
  });

  it("rejects wrong audience, expired tokens and bad signatures", async () => {
    expect(await makeAuth().verify(sign(goodClaims({ aud: "someone-else" })))).toBeNull();
    expect(await makeAuth().verify(sign(goodClaims({ exp: Math.floor(Date.now() / 1000) - 5 })))).toBeNull();
    const [h, p] = sign(goodClaims()).split(".");
    expect(await makeAuth().verify(`${h}.${p}.${Buffer.from("bad").toString("base64url")}`)).toBeNull();
  });
});
