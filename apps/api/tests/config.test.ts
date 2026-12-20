import { describe, expect, it } from "vitest";
import { assertProductionSecrets, loadConfig } from "../src/config";

const STRONG_A = "k7Q2x9LmV4pZr8TnB3yHc6WdE1sFuG5a";
const STRONG_B = "Zt4Nq8Vb2Xc7Mh1Rj6Lw9Pf3Ys5Dk0Ge";

describe("production secret guard", () => {
  it("does not affect development or test runs", () => {
    expect(() => loadConfig({ nodeEnv: "development" })).not.toThrow();
    expect(() => loadConfig({ nodeEnv: "test" })).not.toThrow();
  });

  it("refuses to start in production with the public default secrets", () => {
    expect(() => loadConfig({ nodeEnv: "production" })).toThrow(/Refusing to start in production/);
    expect(() =>
      assertProductionSecrets({
        nodeEnv: "production",
        authSecret: "winter-hacks-change-me-please",
        internalSecret: STRONG_B,
      }),
    ).toThrow(/AUTH_SECRET/);
    expect(() =>
      assertProductionSecrets({
        nodeEnv: "production",
        authSecret: STRONG_A,
        internalSecret: "winter-hacks-internal-change-me",
      }),
    ).toThrow(/INTERNAL_SECRET/);
  });

  it("refuses short secrets in production", () => {
    expect(() =>
      assertProductionSecrets({ nodeEnv: "production", authSecret: "short-secret", internalSecret: STRONG_B }),
    ).toThrow(/at least 32 characters/);
  });

  it("accepts strong, distinct secrets in production", () => {
    expect(() =>
      loadConfig({ nodeEnv: "production", authSecret: STRONG_A, internalSecret: STRONG_B }),
    ).not.toThrow();
  });
});
