import { describe, expect, it } from "vitest";
import {
  buildDemoRoom,
  generateSecretSantaDraw,
  handleParticipantDropout,
  isEdgeAllowed,
  spliceReplacementParticipant,
  verifyCycle,
  type AssignmentPair,
  type SolverExclusion,
  type SolverParticipant,
} from "@secret-santa/core";

function drawPairs(participants: SolverParticipant[], exclusions: SolverExclusion[]): AssignmentPair[] {
  const draw = generateSecretSantaDraw(participants, exclusions, { candidateOrder: "declared" });
  if (!draw.ok) throw new Error("demo draw failed");
  return draw.pairs;
}

function demoEdges(roomCode = "WINTER26") {
  const room = buildDemoRoom(new Date("2026-12-19T10:00:00.000Z"));
  const pairs = drawPairs(room.participants, room.exclusions);
  const edges = pairs.map((p) => ({
    ...p,
    id: `edge_${p.santaId}`,
    threadId: `thread_${p.santaId}`,
  }));
  return { room, pairs, edges };
}

function dropped(participants: SolverParticipant[], id: string): SolverParticipant[] {
  return participants.map((p) => (p.id === id ? { ...p, status: "dropped" as const } : p));
}

describe("handleParticipantDropout — direct splice", () => {
  it("turns P → D → N into P → N and touches exactly one Santa", () => {
    const { room, edges } = demoEdges();
    const result = handleParticipantDropout(room.participants, room.exclusions, edges, "p_dev");

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("direct-splice");
    expect(result.changedSantaIds).toEqual(["p_priya"]);

    const cycle = new Map(result.pairs.map((p) => [p.santaId, p.gifteeId]));
    expect(cycle.get("p_priya")).toBe("p_neha");
    expect(cycle.get("p_neha")).toBe("p_omar");
    expect(cycle.get("p_omar")).toBe("p_ananya");
    expect(cycle.get("p_ananya")).toBe("p_rohan");
    expect(cycle.get("p_rohan")).toBe("p_priya");
    expect(cycle.has("p_dev")).toBe(false);

    expect(result.addedPairs).toEqual([{ santaId: "p_priya", gifteeId: "p_neha" }]);
    expect(result.removedPairs).toHaveLength(2);
    expect(result.retainedPairs).toHaveLength(4);

    const remaining = dropped(room.participants, "p_dev");
    expect(verifyCycle(remaining, room.exclusions, result.pairs).valid).toBe(true);
  });

  it("never changes an unaffected Santa's giftee", () => {
    const { room, edges } = demoEdges();
    const before = new Map(edges.map((e) => [e.santaId, e.gifteeId]));
    const result = handleParticipantDropout(room.participants, room.exclusions, edges, "p_dev");
    expect(result.ok).toBe(true);

    for (const pair of result.pairs) {
      if (pair.santaId === "p_priya") continue;
      expect(before.get(pair.santaId)).toBe(pair.gifteeId);
    }
  });
});

describe("handleParticipantDropout — minimal perturbation repair", () => {
  function conflictFixture() {
    const participants: SolverParticipant[] = ["A", "B", "C", "D", "E", "F"].map((id) => ({
      id,
      status: "active",
    }));
    const basePairs = drawPairs(participants, []);
    const baseEdges = basePairs.map((p) => ({
      ...p,
      id: `edge_${p.santaId}`,
      threadId: `thread_${p.santaId}`,
    }));
    // B → D was never used in the original cycle; it only becomes relevant
    // when C drops out and the direct B → D splice is attempted.
    const exclusions: SolverExclusion[] = [{ aId: "B", bId: "D", type: "one-way" }];
    return { participants, baseEdges, exclusions };
  }

  it("repairs a forbidden direct splice and preserves the maximum possible edges", () => {
    const { participants, baseEdges, exclusions } = conflictFixture();
    const result = handleParticipantDropout(participants, exclusions, baseEdges, "C", {
      timeBudgetMs: 10_000,
    });

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("repaired");
    expect(result.changedSantaIds.length).toBeGreaterThan(0);
    expect(result.changedSantaIds).not.toContain("C");

    const remaining = dropped(participants, "C");
    const check = verifyCycle(remaining, exclusions, result.pairs);
    expect(check.valid).toBe(true);
    expect(check.excludedEdges).toEqual([]);

    // Brute-force the optimum for this 5-person room and prove the repair is minimal.
    const ids = remaining.filter((p) => p.status !== "dropped").map((p) => p.id);
    const beforeBySanta = new Map(
      baseEdges.filter((e) => e.santaId !== "C" && e.gifteeId !== "C").map((e) => [e.santaId, e.gifteeId]),
    );
    let best = -1;
    const permute = (prefix: string[], rest: string[]) => {
      if (rest.length === 0) {
        let retained = 0;
        for (let i = 0; i < prefix.length; i += 1) {
          const santa = prefix[i]!;
          const giftee = prefix[(i + 1) % prefix.length]!;
          if (!isEdgeAllowed(santa, giftee, exclusions)) return;
          if (beforeBySanta.get(santa) === giftee) retained += 1;
        }
        best = Math.max(best, retained);
        return;
      }
      for (let i = 0; i < rest.length; i += 1) {
        permute([...prefix, rest[i]!], rest.filter((_, j) => j !== i));
      }
    };
    permute([ids[0]!], ids.slice(1));
    expect(result.retainedPairs).toHaveLength(best);
    expect(best).toBeGreaterThanOrEqual(2);

    // Every Santa not reported as changed keeps their original giftee.
    for (const pair of result.pairs) {
      if (result.changedSantaIds.includes(pair.santaId)) continue;
      expect(beforeBySanta.get(pair.santaId)).toBe(pair.gifteeId);
    }
  });

  it("keeps the room drawable when the gap cannot be closed directly", () => {
    const { participants, baseEdges, exclusions } = conflictFixture();
    const result = handleParticipantDropout(participants, exclusions, baseEdges, "C");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pairs).toHaveLength(5);
    expect(new Set(result.pairs.map((p) => p.gifteeId)).size).toBe(5);
  });
});

describe("handleParticipantDropout — edge cases", () => {
  it("removes a participant cleanly when no draw has run", () => {
    const room = buildDemoRoom(new Date("2026-12-19T10:00:00.000Z"));
    const result = handleParticipantDropout(room.participants, room.exclusions, [], "p_dev");
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("no-draw");
    expect(result.pairs).toEqual([]);
    expect(result.changedSantaIds).toEqual([]);
  });

  it("handles dropping one half of a two-person exchange", () => {
    const participants: SolverParticipant[] = [
      { id: "A", status: "active" },
      { id: "B", status: "active" },
    ];
    const edges = [
      { santaId: "A", gifteeId: "B" },
      { santaId: "B", gifteeId: "A" },
    ];
    const result = handleParticipantDropout(participants, [], edges, "A");
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("no-draw");
    expect(result.pairs).toEqual([]);
  });

  it("rejects an unknown participant", () => {
    const room = buildDemoRoom(new Date("2026-12-19T10:00:00.000Z"));
    const result = handleParticipantDropout(room.participants, room.exclusions, [], "p_nobody");
    expect(result.ok).toBe(false);
    expect(result.mode).toBe("infeasible");
  });
});

describe("spliceReplacementParticipant", () => {
  function withReplacement() {
    const { room, edges } = demoEdges();
    const riya: SolverParticipant = { id: "p_riya", status: "replacement" };
    return { room, edges, participants: [...room.participants, riya] };
  }

  it("inserts a replacement as P → R → N", () => {
    const { room, edges, participants } = withReplacement();
    const result = spliceReplacementParticipant(
      participants,
      room.exclusions,
      edges,
      "p_dev",
      "p_riya",
    );

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("direct-splice");
    expect(result.changedSantaIds.sort()).toEqual(["p_priya", "p_riya"]);
    const cycle = new Map(result.pairs.map((p) => [p.santaId, p.gifteeId]));
    expect(cycle.get("p_priya")).toBe("p_riya");
    expect(cycle.get("p_riya")).toBe("p_neha");
    expect(cycle.get("p_neha")).toBe("p_omar");
    expect(cycle.get("p_omar")).toBe("p_ananya");
    expect(cycle.get("p_ananya")).toBe("p_rohan");
    expect(cycle.get("p_rohan")).toBe("p_priya");

    const remaining = dropped(participants, "p_dev");
    expect(verifyCycle(remaining, room.exclusions, result.pairs).valid).toBe(true);
  });

  it("reopens the preferred gap edge when a replacement arrives after the dropout was already spliced", () => {
    const { room, edges } = demoEdges();
    const droppedResult = handleParticipantDropout(room.participants, room.exclusions, edges, "p_dev");
    expect(droppedResult.ok).toBe(true);
    const before = new Map(droppedResult.pairs.map((p) => [p.santaId, p.gifteeId]));
    expect(before.get("p_priya")).toBe("p_neha");

    const riya: SolverParticipant = { id: "p_riya", status: "replacement" };
    const late = spliceReplacementParticipant(
      [...room.participants, riya],
      room.exclusions,
      droppedResult.pairs,
      "p_dev",
      "p_riya",
      { preferredGap: { santaId: "p_priya", gifteeId: "p_neha" } },
    );

    expect(late.ok).toBe(true);
    expect(late.mode).toBe("direct-splice");
    expect(late.changedSantaIds.sort()).toEqual(["p_priya", "p_riya"]);
    expect(late.removedPairs).toEqual([{ santaId: "p_priya", gifteeId: "p_neha" }]);
    const cycle = new Map(late.pairs.map((p) => [p.santaId, p.gifteeId]));
    expect(cycle.get("p_priya")).toBe("p_riya");
    expect(cycle.get("p_riya")).toBe("p_neha");
    expect(cycle.get("p_neha")).toBe("p_omar");
    expect(cycle.get("p_omar")).toBe("p_ananya");
    expect(cycle.get("p_ananya")).toBe("p_rohan");
    expect(cycle.get("p_rohan")).toBe("p_priya");
    expect(late.retainedPairs).toHaveLength(4);
    expect(
      verifyCycle(dropped([...room.participants, riya], "p_dev"), room.exclusions, late.pairs).valid,
    ).toBe(true);
  });

  it("falls back to a minimal repair when P → R is off-limits", () => {
    const { room, edges, participants } = withReplacement();
    const exclusions: SolverExclusion[] = [
      ...room.exclusions,
      { aId: "p_priya", bId: "p_riya", type: "one-way" },
    ];
    const result = spliceReplacementParticipant(
      participants,
      exclusions,
      edges,
      "p_dev",
      "p_riya",
      { timeBudgetMs: 10_000 },
    );

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("repaired");
    const remaining = dropped(participants, "p_dev");
    expect(verifyCycle(remaining, exclusions, result.pairs).valid).toBe(true);
    expect(result.pairs).toHaveLength(6);
  });
});
