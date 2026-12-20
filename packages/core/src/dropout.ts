import {
  generateSecretSantaDraw,
  isEdgeAllowed,
  validateConstraints,
  type AssignmentPair,
  type FeasibilityDiagnostics,
  type SolverExclusion,
  type SolverOptions,
  type SolverParticipant,
} from "./matching";

export interface DropoutResult {
  ok: boolean;
  mode: "no-draw" | "direct-splice" | "repaired" | "infeasible";
  droppedId: string;
  pairs: AssignmentPair[];
  removedPairs: AssignmentPair[];
  addedPairs: AssignmentPair[];
  retainedPairs: AssignmentPair[];
  /** Santas whose giftee changed — the only people who may be notified. */
  changedSantaIds: string[];
  diagnostics: FeasibilityDiagnostics;
}

function pairEquals(a: AssignmentPair, b: AssignmentPair): boolean {
  return a.santaId === b.santaId && a.gifteeId === b.gifteeId;
}

function pairsForRemaining(edges: AssignmentPair[], droppedId: string): AssignmentPair[] {
  return edges.filter((e) => e.santaId !== droppedId && e.gifteeId !== droppedId);
}

function diffSantaAssignments(
  before: AssignmentPair[],
  after: AssignmentPair[],
): { changedSantaIds: string[]; removedPairs: AssignmentPair[]; addedPairs: AssignmentPair[] } {
  const beforeBySanta = new Map(before.map((p) => [p.santaId, p]));
  const afterBySanta = new Map(after.map((p) => [p.santaId, p]));
  const changedSantaIds: string[] = [];
  const removedPairs: AssignmentPair[] = [];
  const addedPairs: AssignmentPair[] = [];

  for (const [santaId, oldPair] of beforeBySanta) {
    const newPair = afterBySanta.get(santaId);
    if (!newPair || newPair.gifteeId !== oldPair.gifteeId) {
      changedSantaIds.push(santaId);
      removedPairs.push(oldPair);
    }
  }
  for (const [santaId, newPair] of afterBySanta) {
    const oldPair = beforeBySanta.get(santaId);
    if (!oldPair || oldPair.gifteeId !== newPair.gifteeId) {
      addedPairs.push(newPair);
      if (!changedSantaIds.includes(santaId)) changedSantaIds.push(santaId);
    }
  }
  return { changedSantaIds, removedPairs, addedPairs };
}

function retained(before: AssignmentPair[], after: AssignmentPair[]): AssignmentPair[] {
  const beforeSet = new Set(before.map((p) => `${p.santaId}->${p.gifteeId}`));
  return after.filter((p) => beforeSet.has(`${p.santaId}->${p.gifteeId}`));
}

function infeasible(
  droppedId: string,
  currentPairs: AssignmentPair[],
  diagnostics: FeasibilityDiagnostics,
): DropoutResult {
  return {
    ok: false,
    mode: "infeasible",
    droppedId,
    pairs: currentPairs,
    removedPairs: [],
    addedPairs: [],
    retainedPairs: retained(currentPairs, currentPairs),
    changedSantaIds: [],
    diagnostics,
  };
}

/* -------------------------------------------------------------------------- */
/*  Dropout: P → D → N becomes P → N (or a minimal repair)                     */
/* -------------------------------------------------------------------------- */

export function handleParticipantDropout(
  participants: SolverParticipant[],
  exclusions: SolverExclusion[],
  edges: AssignmentPair[],
  droppedId: string,
  options: SolverOptions = {},
): DropoutResult {
  const active = participants.filter((p) => p.status !== "dropped");
  if (!active.some((p) => p.id === droppedId)) {
    return infeasible(droppedId, edges, {
      feasible: false,
      participantCount: active.length,
      activeParticipantIds: active.map((p) => p.id),
      issues: [
        {
          code: "unknown-participant",
          message: "That participant is not active in this room.",
        },
      ],
      suggestions: [],
      possibleEdgeCount: 0,
      checkedAt: new Date().toISOString(),
    });
  }

  const remaining = active.filter((p) => p.id !== droppedId);
  const remainingIds = remaining.map((p) => p.id);
  const baseDiagnostics = validateConstraints(remaining, exclusions, options);

  const incoming = edges.find((e) => e.gifteeId === droppedId);
  const outgoing = edges.find((e) => e.santaId === droppedId);

  // Draw has not run yet, or the dropped participant had no assignments.
  if (!incoming || !outgoing) {
    const pairs = pairsForRemaining(edges, droppedId);
    return {
      ok: true,
      mode: "no-draw",
      droppedId,
      pairs,
      removedPairs: [],
      addedPairs: [],
      retainedPairs: retained(edges, pairs),
      changedSantaIds: [],
      diagnostics: baseDiagnostics,
    };
  }

  if (remaining.length < 2) {
    return {
      ok: true,
      mode: "no-draw",
      droppedId,
      pairs: [],
      removedPairs: [incoming, outgoing],
      addedPairs: [],
      retainedPairs: [],
      changedSantaIds: [],
      diagnostics: baseDiagnostics,
    };
  }

  const predecessor = incoming.santaId;
  const successor = outgoing.gifteeId;

  // The elegant case: close the gap directly, touching exactly one Santa.
  if (
    predecessor !== successor &&
    isEdgeAllowed(predecessor, successor, exclusions) &&
    remainingIds.includes(predecessor) &&
    remainingIds.includes(successor)
  ) {
    const before = pairsForRemaining(edges, droppedId);
    const pairs = [
      ...before.filter((p) => p.santaId !== predecessor),
      { santaId: predecessor, gifteeId: successor },
    ];
    const diff = diffSantaAssignments(before, pairs);
    return {
      ok: true,
      mode: "direct-splice",
      droppedId,
      pairs,
      removedPairs: [incoming, outgoing],
      addedPairs: [{ santaId: predecessor, gifteeId: successor }],
      retainedPairs: retained(edges, pairs),
      changedSantaIds: diff.changedSantaIds,
      diagnostics: baseDiagnostics,
    };
  }

  // Conflict: find a full cycle that keeps the maximum possible number of
  // existing assignments. Never reshuffle just for convenience.
  const before = pairsForRemaining(edges, droppedId);
  const repaired = generateSecretSantaDraw(remaining, exclusions, {
    ...options,
    preferExisting: before,
    maximizeRetained: true,
    timeBudgetMs: options.timeBudgetMs ?? 2_500,
  });

  if (!repaired.ok) {
    return infeasible(droppedId, edges, repaired.diagnostics);
  }

  const diff = diffSantaAssignments(before, repaired.pairs);
  return {
    ok: true,
    mode: "repaired",
    droppedId,
    pairs: repaired.pairs,
    removedPairs: diff.removedPairs,
    addedPairs: diff.addedPairs,
    retainedPairs: retained(edges, repaired.pairs),
    changedSantaIds: diff.changedSantaIds,
    diagnostics: repaired.diagnostics,
  };
}

/* -------------------------------------------------------------------------- */
/*  Replacement: P → D → N becomes P → R → N (or a minimal repair)             */
/* -------------------------------------------------------------------------- */

export interface ReplacementResult extends DropoutResult {
  replacementId: string;
}

export interface SpliceOptions extends SolverOptions {
  /**
   * The gap the dropped participant used to occupy (former incoming/outgoing
   * neighbours). Used to splice a late replacement back into the same spot.
   */
  preferredGap?: { santaId: string; gifteeId: string };
}

export function spliceReplacementParticipant(
  participants: SolverParticipant[],
  exclusions: SolverExclusion[],
  edges: AssignmentPair[],
  droppedId: string,
  replacementId: string,
  options: SpliceOptions = {},
): ReplacementResult {
  const active = participants.filter((p) => p.status !== "dropped");
  const replacement = active.find((p) => p.id === replacementId);

  if (!replacement) {
    return {
      ...infeasible(droppedId, edges, {
        feasible: false,
        participantCount: active.length,
        activeParticipantIds: active.map((p) => p.id),
        issues: [
          {
            code: "unknown-participant",
            message: "The replacement participant is not active in this room.",
          },
        ],
        suggestions: [],
        possibleEdgeCount: 0,
        checkedAt: new Date().toISOString(),
      }),
      replacementId,
    };
  }

  const remaining = active.filter((p) => p.id !== droppedId);
  const baseDiagnostics = validateConstraints(remaining, exclusions, options);
  const incoming = edges.find((e) => e.gifteeId === droppedId);
  const outgoing = edges.find((e) => e.santaId === droppedId);

  if (!incoming || !outgoing) {
    // Two sub-cases:
    //  a) No draw has happened yet → simply add the replacement, nothing to splice.
    //  b) A late replacement arrives after the dropout gap was already closed
    //     (P → N exists) → split the gap edge back open into P → R → N.
    const existing = pairsForRemaining(edges, droppedId);
    if (existing.length === 0 || remaining.length < 2) {
      return {
        ok: true,
        mode: "no-draw",
        droppedId,
        replacementId,
        pairs: existing,
        removedPairs: [],
        addedPairs: [],
        retainedPairs: retained(edges, existing),
        changedSantaIds: [],
        diagnostics: baseDiagnostics,
      };
    }

    const gap = options.preferredGap;
    const orderedEdges = [...existing].sort((a, b) => {
      const aPreferred = gap ? a.santaId === gap.santaId && a.gifteeId === gap.gifteeId : false;
      const bPreferred = gap ? b.santaId === gap.santaId && b.gifteeId === gap.gifteeId : false;
      if (aPreferred === bPreferred) return 0;
      return aPreferred ? -1 : 1;
    });

    for (const edge of orderedEdges) {
      if (edge.santaId === replacementId || edge.gifteeId === replacementId) continue;
      if (!isEdgeAllowed(edge.santaId, replacementId, exclusions)) continue;
      if (!isEdgeAllowed(replacementId, edge.gifteeId, exclusions)) continue;

      const pairs = existing.filter(
        (p) => !(p.santaId === edge.santaId && p.gifteeId === edge.gifteeId),
      );
      pairs.push(
        { santaId: edge.santaId, gifteeId: replacementId },
        { santaId: replacementId, gifteeId: edge.gifteeId },
      );
      const diff = diffSantaAssignments(existing, pairs);
      return {
        ok: true,
        mode: "direct-splice",
        droppedId,
        replacementId,
        pairs,
        removedPairs: [edge],
        addedPairs: diff.addedPairs,
        retainedPairs: retained(existing, pairs),
        changedSantaIds: diff.changedSantaIds,
        diagnostics: baseDiagnostics,
      };
    }

    const repairedLate = generateSecretSantaDraw(remaining, exclusions, {
      ...options,
      preferExisting: existing,
      maximizeRetained: true,
      timeBudgetMs: options.timeBudgetMs ?? 2_500,
    });
    if (!repairedLate.ok) {
      return {
        ...infeasible(droppedId, edges, repairedLate.diagnostics),
        replacementId,
      };
    }
    const lateDiff = diffSantaAssignments(existing, repairedLate.pairs);
    return {
      ok: true,
      mode: "repaired",
      droppedId,
      replacementId,
      pairs: repairedLate.pairs,
      removedPairs: lateDiff.removedPairs,
      addedPairs: lateDiff.addedPairs,
      retainedPairs: retained(existing, repairedLate.pairs),
      changedSantaIds: lateDiff.changedSantaIds,
      diagnostics: repairedLate.diagnostics,
    };
  }

  const predecessor = incoming.santaId;
  const successor = outgoing.gifteeId;

  if (
    predecessor !== replacementId &&
    successor !== replacementId &&
    isEdgeAllowed(predecessor, replacementId, exclusions) &&
    isEdgeAllowed(replacementId, successor, exclusions)
  ) {
    const before = pairsForRemaining(edges, droppedId);
    const pairs = [
      ...before.filter((p) => p.santaId !== predecessor),
      { santaId: predecessor, gifteeId: replacementId },
      { santaId: replacementId, gifteeId: successor },
    ];
    const diff = diffSantaAssignments(before, pairs);
    return {
      ok: true,
      mode: "direct-splice",
      droppedId,
      replacementId,
      pairs,
      removedPairs: [incoming, outgoing],
      addedPairs: [
        { santaId: predecessor, gifteeId: replacementId },
        { santaId: replacementId, gifteeId: successor },
      ],
      retainedPairs: retained(edges, pairs),
      changedSantaIds: diff.changedSantaIds,
      diagnostics: baseDiagnostics,
    };
  }

  const before = pairsForRemaining(edges, droppedId);
  const repaired = generateSecretSantaDraw(remaining, exclusions, {
    ...options,
    preferExisting: before,
    maximizeRetained: true,
    timeBudgetMs: options.timeBudgetMs ?? 2_500,
  });

  if (!repaired.ok) {
    return {
      ...infeasible(droppedId, edges, repaired.diagnostics),
      replacementId,
    };
  }

  const diff = diffSantaAssignments(before, repaired.pairs);
  return {
    ok: true,
    mode: "repaired",
    droppedId,
    replacementId,
    pairs: repaired.pairs,
    removedPairs: diff.removedPairs,
    addedPairs: diff.addedPairs,
    retainedPairs: retained(edges, repaired.pairs),
    changedSantaIds: diff.changedSantaIds,
    diagnostics: repaired.diagnostics,
  };
}

/* -------------------------------------------------------------------------- */
/*  Verification helpers (also used by tests and the API audit log)            */
/* -------------------------------------------------------------------------- */

export interface CycleCheck {
  valid: boolean;
  isSingleCycle: boolean;
  hasSelfGift: boolean;
  missingParticipants: string[];
  duplicateSantas: string[];
  duplicateGiftees: string[];
  excludedEdges: AssignmentPair[];
}

export function verifyCycle(
  participants: SolverParticipant[],
  exclusions: SolverExclusion[],
  pairs: AssignmentPair[],
): CycleCheck {
  const active = participants.filter((p) => p.status !== "dropped").map((p) => p.id);
  const activeSet = new Set(active);
  const santas = new Set<string>();
  const giftees = new Set<string>();
  const duplicateSantas: string[] = [];
  const duplicateGiftees: string[] = [];
  const excludedEdges: AssignmentPair[] = [];
  let hasSelfGift = false;

  for (const pair of pairs) {
    if (santas.has(pair.santaId)) duplicateSantas.push(pair.santaId);
    if (giftees.has(pair.gifteeId)) duplicateGiftees.push(pair.gifteeId);
    santas.add(pair.santaId);
    giftees.add(pair.gifteeId);
    if (pair.santaId === pair.gifteeId) hasSelfGift = true;
    if (!isEdgeAllowed(pair.santaId, pair.gifteeId, exclusions)) excludedEdges.push(pair);
  }

  const missingParticipants = active.filter((id) => !santas.has(id) || !giftees.has(id));
  const mapping = new Map(pairs.map((p) => [p.santaId, p.gifteeId]));

  let isSingleCycle = false;
  if (active.length > 0 && missingParticipants.length === 0 && duplicateSantas.length === 0) {
    const seen = new Set<string>();
    let cursor = active[0]!;
    for (let i = 0; i < active.length; i += 1) {
      if (seen.has(cursor)) break;
      seen.add(cursor);
      const next = mapping.get(cursor);
      if (!next) break;
      cursor = next;
    }
    isSingleCycle = seen.size === active.length && cursor === active[0];
  }

  return {
    valid:
      active.length >= 2 &&
      missingParticipants.length === 0 &&
      duplicateSantas.length === 0 &&
      duplicateGiftees.length === 0 &&
      excludedEdges.length === 0 &&
      !hasSelfGift &&
      isSingleCycle,
    isSingleCycle,
    hasSelfGift,
    missingParticipants,
    duplicateSantas,
    duplicateGiftees,
    excludedEdges,
  };
}

export function pairSetsEqual(a: AssignmentPair[], b: AssignmentPair[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a.map((p) => `${p.santaId}->${p.gifteeId}`));
  return b.every((p) => set.has(`${p.santaId}->${p.gifteeId}`));
}

export { pairEquals };
