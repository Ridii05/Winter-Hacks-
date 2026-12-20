import { createHmac, createPublicKey, timingSafeEqual, verify as cryptoVerify } from "node:crypto";

export interface AuthClaims {
  participantId: string;
  roomCode: string;
  name: string;
  iat: number;
  exp: number;
  kind: "local" | "cognito";
}

interface LocalPayload {
  sub: string;
  room: string;
  name: string;
  iat: number;
  exp: number;
  kind: "local";
}

function base64UrlEncode(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function base64UrlDecode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

interface Jwk {
  kid?: string;
  kty: string;
  n?: string;
  e?: string;
  alg?: string;
  use?: string;
}

export interface AuthOptions {
  cognitoUserPoolId?: string;
  cognitoRegion?: string;
  cognitoClientId?: string;
}

export class AuthService {
  private jwksCache: { fetchedAt: number; keys: Jwk[] } | null = null;

  constructor(
    private readonly secret: string,
    private readonly options: AuthOptions = {},
  ) {}

  issue(participantId: string, roomCode: string, name: string, ttlSeconds = 7 * 24 * 60 * 60): string {
    const now = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payload: LocalPayload = {
      sub: participantId,
      room: roomCode.toUpperCase(),
      name,
      iat: now,
      exp: now + ttlSeconds,
      kind: "local",
    };
    const body = base64UrlEncode(JSON.stringify(payload));
    const signature = createHmac("sha256", this.secret).update(`${header}.${body}`).digest("base64url");
    return `${header}.${body}.${signature}`;
  }

  private verifyLocal(token: string): AuthClaims | null {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, body, signature] = parts as [string, string, string];
    const expected = createHmac("sha256", this.secret).update(`${header}.${body}`).digest("base64url");
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    try {
      const payload = JSON.parse(base64UrlDecode(body)) as LocalPayload;
      if (payload.kind !== "local") return null;
      if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
      return {
        participantId: payload.sub,
        roomCode: payload.room,
        name: payload.name,
        iat: payload.iat,
        exp: payload.exp,
        kind: "local",
      };
    } catch {
      return null;
    }
  }

  private async getJwks(): Promise<Jwk[]> {
    const { cognitoUserPoolId, cognitoRegion } = this.options;
    if (!cognitoUserPoolId || !cognitoRegion) return [];
    if (this.jwksCache && Date.now() - this.jwksCache.fetchedAt < 60 * 60 * 1000) {
      return this.jwksCache.keys;
    }
    const url = `https://cognito-idp.${cognitoRegion}.amazonaws.com/${cognitoUserPoolId}/.well-known/jwks.json`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return [];
    const data = (await response.json()) as { keys?: Jwk[] };
    const keys = Array.isArray(data.keys) ? data.keys : [];
    this.jwksCache = { fetchedAt: Date.now(), keys };
    return keys;
  }

  private async verifyCognito(token: string): Promise<AuthClaims | null> {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];
    try {
      const header = JSON.parse(base64UrlDecode(headerB64)) as { kid?: string; alg?: string };
      if (header.alg !== "RS256") return null;
      const keys = await this.getJwks();
      const jwk = keys.find((key) => key.kid === header.kid);
      if (!jwk || !jwk.n || !jwk.e) return null;

      const publicKey = createPublicKey({
        key: { kty: jwk.kty, n: jwk.n, e: jwk.e } as never,
        format: "jwk",
      });
      const verified = cryptoVerify(
        "RSA-SHA256",
        Buffer.from(`${headerB64}.${payloadB64}`),
        publicKey,
        Buffer.from(signatureB64, "base64url"),
      );
      if (!verified) return null;

      const claims = JSON.parse(base64UrlDecode(payloadB64)) as Record<string, unknown>;
      const now = Math.floor(Date.now() / 1000);
      if (typeof claims.exp !== "number" || claims.exp <= now) return null;
      if (this.options.cognitoClientId && claims.aud !== this.options.cognitoClientId) return null;
      // Only ID tokens issued by *our* user pool are acceptable.
      const expectedIssuer = `https://cognito-idp.${this.options.cognitoRegion}.amazonaws.com/${this.options.cognitoUserPoolId}`;
      if (claims.iss !== expectedIssuer) return null;
      if (claims.token_use !== "id") return null;

      const participantId =
        (claims["custom:participant_id"] as string | undefined) ??
        (claims["participant_id"] as string | undefined);
      const roomCode =
        (claims["custom:room_code"] as string | undefined) ??
        (claims["room_code"] as string | undefined);
      if (!participantId || !roomCode) return null;

      return {
        participantId,
        roomCode: roomCode.toUpperCase(),
        name: (claims.name as string | undefined) ?? "Member",
        iat: typeof claims.iat === "number" ? claims.iat : now,
        exp: claims.exp,
        kind: "cognito",
      };
    } catch {
      return null;
    }
  }

  async verify(token: string): Promise<AuthClaims | null> {
    // Local demo tokens are HMAC-signed; Cognito tokens are RS256 and not
    // signed with our local secret, so the checks are unambiguous.
    const local = this.verifyLocal(token);
    if (local) return local;
    return this.verifyCognito(token);
  }
}
