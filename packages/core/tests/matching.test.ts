import { describe, expect, it } from "vitest";
import {
  buildDemoRoom,
  generateSecretSantaDraw,
  validateConstraints,
  verifyCycle,
  type SolverExclusion,
  type SolverParticipant,
} from "@secret-santa/core";

function people(n: number): SolverParticipant[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i}`, status: "active" as const }));
}

describe("generateSecretSantaDraw", () => {
  it.each([3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25])(
    "creates a valid single cycle for %i participants",
    (n) => {
      const participants = people(n);
      const result = generateSecretSantaDraw(participants, []);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.pairs).toHaveLength(n);
      const check = verifyCycle(participants, [], result.pairs);
      expect(check.valid).toBe(true);
      expect(check.isSingleCycle).toBe(true);
      expect(check.hasSelfGift).toBe(false);
    },
  );

  it("is deterministic for the same room", () => {
    const participants = people(8);
    const a = generateSecretSantaDraw(participants, []);
    const b = generateSecretSantaDraw(participants, []);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.pairs).toEqual(b.pairs);
  });

  it("supports a two-person mutual exchange, and can forbid it", () => {
    const participants = people(2);
    const ok = generateSecretSantaDraw(participants, []);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.pairs).toHaveLength(2);

    const forbidden = generateSecretSantaDraw(participants, [], { avoidMutualPairs: true });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.diagnostics.issues.map((i) => i.code)).toContain("mutual-pair-forbidden");
    }
  });

  it("never creates self-gifts or excluded edges", () => {
    const participants = people(7);
    const exclusions: SolverExclusion[] = [
      { aId: "p0", bId: "p1", type: "mutual" },
      { aId: "p2", bId: "p3", type: "one-way" },
      { aId: "p4", bId: "p0", type: "one-way" },
    ];
    const result = generateSecretSantaDraw(participants, exclusions);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const check = verifyCycle(participants, exclusions, result.pairs);
    expect(check.valid).toBe(true);
    expect(check.excludedEdges).toEqual([]);
    expect(result.pairs.some((p) => p.santaId === p.gifteeId)).toBe(false);
    expect(
      result.pairs.some(
        (p) =>
          (p.santaId === "p0" && p.gifteeId === "p1") ||
          (p.santaId === "p1" && p.gifteeId === "p0") ||
          (p.santaId === "p2" && p.gifteeId === "p3"),
      ),
    ).toBe(false);
  });

  it("solves the WINTER26 scenario into the story cycle", () => {
    const room = buildDemoRoom(new Date("2026-12-19T10:00:00.000Z"));
    const result = generateSecretSantaDraw(room.participants, room.exclusions, {
      candidateOrder: "declared",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const cycle = new Map(result.pairs.map((p) => [p.santaId, p.gifteeId]));
    expect(cycle.get("p_priya")).toBe("p_dev");
    expect(cycle.get("p_dev")).toBe("p_neha");
    expect(cycle.get("p_neha")).toBe("p_omar");
    expect(cycle.get("p_omar")).toBe("p_ananya");
    expect(cycle.get("p_ananya")).toBe("p_rohan");
    expect(cycle.get("p_rohan")).toBe("p_priya");

    expect(verifyCycle(room.participants, room.exclusions, result.pairs).valid).toBe(true);
  });

  it("also finds a valid WINTER26 cycle with MRV ordering", () => {
    const room = buildDemoRoom(new Date("2026-12-19T10:00:00.000Z"));
    const result = generateSecretSantaDraw(room.participants, room.exclusions);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(verifyCycle(room.participants, room.exclusions, result.pairs).valid).toBe(true);
    }
  });

  it("explains an impossible room instead of returning a broken draw", () => {
    const participants = people(3);
    const exclusions: SolverExclusion[] = [
      { aId: "p0", bId: "p1", type: "mutual" },
      { aId: "p0", bId: "p2", type: "mutual" },
    ];
    const result = generateSecretSantaDraw(participants, exclusions);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics.feasible).toBe(false);
    expect(result.diagnostics.issues.some((i) => i.code === "no-outgoing-edge")).toBe(true);
  });

  it("detects a strongly-connected room that still has no Hamiltonian cycle", () => {
    const participants = people(3);
    const exclusions: SolverExclusion[] = [{ aId: "p1", bId: "p2", type: "mutual" }];
    const validation = validateConstraints(participants, exclusions);
    expect(validation.feasible).toBe(true);

    const result = generateSecretSantaDraw(participants, exclusions);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics.issues.some((i) => i.code === "search-exhausted")).toBe(true);
    }
  });

  it("handles a larger constrained room", () => {
    const participants = people(18);
    const exclusions: SolverExclusion[] = [
      { aId: "p0", bId: "p1", type: "mutual" },
      { aId: "p2", bId: "p3", type: "mutual" },
      { aId: "p4", bId: "p5", type: "mutual" },
      { aId: "p6", bId: "p7", type: "one-way" },
      { aId: "p8", bId: "p9", type: "one-way" },
      { aId: "p10", bId: "p11", type: "mutual" },
    ];
    const result = generateSecretSantaDraw(participants, exclusions, { timeBudgetMs: 10_000 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(verifyCycle(participants, exclusions, result.pairs).valid).toBe(true);
    }
  });
});
