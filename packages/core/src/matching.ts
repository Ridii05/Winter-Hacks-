import type { ExclusionType, ParticipantStatus } from "./types";
import { nowIso } from "./types";

/* -------------------------------------------------------------------------- */
/*  Solver contracts                                                           */
/* -------------------------------------------------------------------------- */

export interface SolverParticipant {
  id: string;
  status?: ParticipantStatus;
}

export interface SolverExclusion {
  aId: string;
  bId: string;
  type: ExclusionType;
}

export interface AssignmentPair {
  santaId: string;
  gifteeId: string;
}

export interface SolverOptions {
  /** A single-cycle draw for 2 people is necessarily a mutual pair. */
  avoidMutualPairs?: boolean;
  /** Edges to preserve / maximise when repairing an existing draw. */
  preferExisting?: AssignmentPair[];
  maximizeRetained?: boolean;
  timeBudgetMs?: number;
  /** Stable participant ordering (defaults to the supplied array order). */
  order?: string[];
  /**
   * "mrv" explores the most-constrained next participant first.
   * "declared" follows join order, which keeps demo draws reproducible while
   * still using the same backtracking + feasibility pruning underneath.
   */
  candidateOrder?: "mrv" | "declared";
}

export interface FeasibilityIssue {
  code:
    | "too-few-participants"
    | "duplicate-participant"
    | "no-outgoing-edge"
    | "no-incoming-edge"
    | "not-strongly-connected"
    | "mutual-pair-forbidden"
    | "search-exhausted"
    | "unknown-participant";
  message: string;
  participantIds?: string[];
  suggestion?: string;
}

export interface FeasibilityDiagnostics {
  feasible: boolean;
  participantCount: number;
  activeParticipantIds: string[];
  issues: FeasibilityIssue[];
  suggestions: string[];
  possibleEdgeCount: number;
  checkedAt: string;
}

export interface DrawSuccess {
  ok: true;
  pairs: AssignmentPair[];
  retainedPairs: AssignmentPair[];
  stats: {
    participantCount: number;
    nodesExplored: number;
    elapsedMs: number;
    mode: "fresh" | "repair";
  };
  diagnostics: FeasibilityDiagnostics;
}

export interface DrawFailure {
  ok: false;
  pairs: [];
  diagnostics: FeasibilityDiagnostics;
}

export type DrawOutcome = DrawSuccess | DrawFailure;

/* -------------------------------------------------------------------------- */
/*  Constraint primitives                                                      */
/* -------------------------------------------------------------------------- */

export function activeParticipants<T extends SolverParticipant>(participants: T[]): T[] {
  return participants.filter((p) => p.status !== "dropped");
}

export function isEdgeAllowed(
  fromId: string,
  toId: string,
  exclusions: SolverExclusion[],
): boolean {
  if (fromId === toId) return false;
  for (const rule of exclusions) {
    if (rule.type === "mutual") {
      if (
        (rule.aId === fromId && rule.bId === toId) ||
        (rule.aId === toId && rule.bId === fromId)
      ) {
        return false;
      }
    } else if (rule.aId === fromId && rule.bId === toId) {
      return false;
    }
  }
  return true;
}

function buildAllowedMatrix(
  ids: string[],
  exclusions: SolverExclusion[],
): boolean[][] {
  return ids.map((from) => ids.map((to) => isEdgeAllowed(from, to, exclusions)));
}

function buildExistingMatrix(ids: string[], existing: AssignmentPair[]): boolean[][] {
  const index = new Map(ids.map((id, i) => [id, i]));
  const matrix = ids.map(() => ids.map(() => false));
  for (const pair of existing) {
    const from = index.get(pair.santaId);
    const to = index.get(pair.gifteeId);
    if (from !== undefined && to !== undefined && from !== to) {
      matrix[from]![to] = true;
    }
  }
  return matrix;
}

/* -------------------------------------------------------------------------- */
/*  Structural feasibility diagnostics                                         */
/* -------------------------------------------------------------------------- */

function stronglyConnectedComponents(ids: string[], allowed: boolean[][]): number[][] {
  const n = ids.length;
  let index = 0;
  const indices = new Array<number>(n).fill(-1);
  const low = new Array<number>(n).fill(-1);
  const onStack = new Array<boolean>(n).fill(false);
  const stack: number[] = [];
  const components: number[][] = [];

  const visit = (v: number) => {
    indices[v] = index;
    low[v] = index;
    index += 1;
    stack.push(v);
    onStack[v] = true;

    for (let w = 0; w < n; w += 1) {
      if (!allowed[v]![w]) continue;
      if (indices[w] === -1) {
        visit(w);
        low[v] = Math.min(low[v]!, low[w]!);
      } else if (onStack[w]) {
        low[v] = Math.min(low[v]!, indices[w]!);
      }
    }

    if (low[v] === indices[v]) {
      const component: number[] = [];
      while (stack.length > 0) {
        const w = stack.pop()!;
        onStack[w] = false;
        component.push(w);
        if (w === v) break;
      }
      components.push(component);
    }
  };

  for (let v = 0; v < n; v += 1) {
    if (indices[v] === -1) visit(v);
  }
  return components;
}

export function validateConstraints(
  participants: SolverParticipant[],
  exclusions: SolverExclusion[],
  options: SolverOptions = {},
): FeasibilityDiagnostics {
  const active = activeParticipants(participants);
  const ids = options.order ?? active.map((p) => p.id);
  const issues: FeasibilityIssue[] = [];
  const suggestions: string[] = [];
  let possibleEdgeCount = 0;

  const seen = new Set<string>();
  for (const p of active) {
    if (seen.has(p.id)) {
      issues.push({
        code: "duplicate-participant",
        message: `Participant ${p.id} appears more than once.`,
        participantIds: [p.id],
      });
    }
    seen.add(p.id);
  }

  for (const id of ids) {
    if (!seen.has(id)) {
      issues.push({
        code: "unknown-participant",
        message: `The draw order references ${id}, who is not active in this room.`,
        participantIds: [id],
      });
    }
  }

  if (active.length < 2) {
    issues.push({
      code: "too-few-participants",
      message: "A Secret Santa draw needs at least two active participants.",
      suggestion: "Invite one more person before running the draw.",
    });
    return finish(false);
  }

  if (active.length === 2 && options.avoidMutualPairs) {
    issues.push({
      code: "mutual-pair-forbidden",
      message:
        "With two people the only possible single cycle is a mutual pair, which this room asked to avoid.",
      suggestion: "Invite a third person or allow mutual pairs.",
    });
  }

  const allowed = buildAllowedMatrix(ids, exclusions);

  ids.forEach((id, i) => {
    const out = ids.filter((_, j) => allowed[i]![j]).length;
    const inc = ids.filter((_, j) => allowed[j]![i]).length;
    possibleEdgeCount += out;
    if (out === 0) {
      issues.push({
        code: "no-outgoing-edge",
        message: `${id} has nobody they are allowed to gift.`,
        participantIds: [id],
        suggestion: "Remove or soften an exclusion rule involving this person.",
      });
    }
    if (inc === 0) {
      issues.push({
        code: "no-incoming-edge",
        message: `Nobody is allowed to gift ${id}.`,
        participantIds: [id],
        suggestion: "Remove or soften an exclusion rule involving this person.",
      });
    }
  });

  if (ids.length >= 2 && issues.length === 0) {
    const components = stronglyConnectedComponents(ids, allowed);
    if (components.length > 1) {
      const groups = components.map((component) =>
        component.map((i) => ids[i]!).join(", "),
      );
      issues.push({
        code: "not-strongly-connected",
        message:
          "The exclusion rules split the room into groups that cannot all form one gift-giving cycle.",
        participantIds: components.flat().map((i) => ids[i]!),
        suggestion: `Loosen a rule between these groups: ${groups.join(" | ")}`,
      });
    }
  }

  if (exclusions.length > 0) {
    suggestions.push(
      "Every person must still be able to give and receive — try removing one rule at a time.",
    );
  }
  if (active.length === 2) {
    suggestions.push("A two-person exchange is always a mutual pair.");
  }

  function finish(feasible: boolean): FeasibilityDiagnostics {
    return {
      feasible,
      participantCount: active.length,
      activeParticipantIds: active.map((p) => p.id),
      issues,
      suggestions,
      possibleEdgeCount,
      checkedAt: nowIso(),
    };
  }

  return finish(issues.length === 0);
}

/* -------------------------------------------------------------------------- */
/*  MRV backtracking Hamiltonian-cycle solver                                  */
/* -------------------------------------------------------------------------- */

interface SearchState {
  ids: string[];
  allowed: boolean[][];
  existing: boolean[][];
  visited: Uint8Array;
  path: number[];
  nodesExplored: number;
  deadline: number;
  timedOut: boolean;
  maximize: boolean;
  candidateOrder: "mrv" | "declared";
  bestRetained: number;
  bestPath: number[] | null;
  firstPath: number[] | null;
}

function countOnward(state: SearchState, node: number): number {
  const n = state.ids.length;
  let count = 0;
  for (let k = 0; k < n; k += 1) {
    if (!state.visited[k] && state.allowed[node]![k]) count += 1;
  }
  return count;
}

function hasViableNeighbours(state: SearchState, currentNode: number): boolean {
  const n = state.ids.length;
  for (let u = 0; u < n; u += 1) {
    if (state.visited[u]) continue;
    let hasPred = state.allowed[currentNode]![u]!;
    let hasSucc = false;
    if (!hasPred) {
      for (let v = 0; v < n; v += 1) {
        if (!state.visited[v] && v !== u && state.allowed[v]![u]) {
          hasPred = true;
          break;
        }
      }
    }
    for (let v = 0; v < n; v += 1) {
      if (!state.visited[v] && v !== u && state.allowed[u]![v]) {
        hasSucc = true;
        break;
      }
    }
    if (!hasSucc && state.allowed[u]![state.path[0]!]) hasSucc = true;
    if (!hasPred || !hasSucc) return false;
  }
  return true;
}

function search(state: SearchState, retainedSoFar: number): boolean {
  state.nodesExplored += 1;
  if ((state.nodesExplored & 1023) === 0 && Date.now() > state.deadline) {
    state.timedOut = true;
    return false;
  }

  const n = state.ids.length;
  const current = state.path[state.path.length - 1]!;

  if (state.path.length === n) {
    if (!state.allowed[current]![state.path[0]!]) return false;
    const totalRetained = retainedSoFar + (state.existing[current]![state.path[0]!] ? 1 : 0);
    if (!state.maximize) {
      state.firstPath = [...state.path];
      return true;
    }
    if (totalRetained > state.bestRetained) {
      state.bestRetained = totalRetained;
      state.bestPath = [...state.path];
    }
    return false;
  }

  if (state.maximize) {
    const upperBound = retainedSoFar + (n - state.path.length);
    if (upperBound <= state.bestRetained) return false;
  }

  if (!hasViableNeighbours(state, current)) return false;

  const candidates: Array<{ node: number; onward: number; existing: boolean }> = [];
  for (let j = 0; j < n; j += 1) {
    if (state.visited[j]) continue;
    if (!state.allowed[current]![j]) continue;
    candidates.push({
      node: j,
      onward: countOnward(state, j),
      existing: state.existing[current]![j]!,
    });
  }

  candidates.sort((a, b) => {
    if (state.maximize && a.existing !== b.existing) return a.existing ? -1 : 1;
    if (state.candidateOrder === "declared") return a.node - b.node;
    if (a.onward !== b.onward) return a.onward - b.onward;
    return a.node - b.node;
  });

  for (const candidate of candidates) {
    state.visited[candidate.node] = 1;
    state.path.push(candidate.node);
    const nextRetained = retainedSoFar + (candidate.existing ? 1 : 0);
    const found = search(state, nextRetained);
    if (found) return true;
    state.path.pop();
    state.visited[candidate.node] = 0;
    if (state.timedOut) return false;
  }
  return false;
}

function pairsFromPath(ids: string[], path: number[]): AssignmentPair[] {
  return path.map((node, i) => ({
    santaId: ids[node]!,
    gifteeId: ids[path[(i + 1) % path.length]!]!,
  }));
}

export function generateSecretSantaDraw(
  participants: SolverParticipant[],
  exclusions: SolverExclusion[],
  options: SolverOptions = {},
): DrawOutcome {
  const started = Date.now();
  const active = activeParticipants(participants);
  const baseDiagnostics = validateConstraints(participants, exclusions, options);

  if (!baseDiagnostics.feasible) {
    return { ok: false, pairs: [], diagnostics: baseDiagnostics };
  }

  const ids = options.order ?? active.map((p) => p.id);
  const allowed = buildAllowedMatrix(ids, exclusions);
  const existing = buildExistingMatrix(ids, options.preferExisting ?? []);
  const maximize = Boolean(options.maximizeRetained && (options.preferExisting?.length ?? 0) > 0);
  const timeBudgetMs = options.timeBudgetMs ?? 2_500;

  const state: SearchState = {
    ids,
    allowed,
    existing,
    visited: new Uint8Array(ids.length),
    path: [0],
    nodesExplored: 0,
    deadline: started + timeBudgetMs,
    timedOut: false,
    maximize,
    candidateOrder: options.candidateOrder ?? "mrv",
    bestRetained: -1,
    bestPath: null,
    firstPath: null,
  };
  state.visited[0] = 1;

  const found = search(state, 0);
  const chosen = maximize ? state.bestPath : state.firstPath;
  const elapsedMs = Date.now() - started;

  if (!chosen || (found === false && !state.timedOut && !maximize) || (maximize && !chosen)) {
    const diagnostics: FeasibilityDiagnostics = {
      ...baseDiagnostics,
      feasible: false,
      issues: [
        ...baseDiagnostics.issues,
        {
          code: "search-exhausted",
          message: state.timedOut
            ? "The constraint solver hit its time budget before finding a valid single cycle."
            : "No single gift-giving cycle satisfies all of the current rules.",
          suggestion:
            "Remove an off-limits rule, invite another participant, or allow a replacement.",
        },
      ],
    };
    return { ok: false, pairs: [], diagnostics };
  }

  const pairs = pairsFromPath(ids, chosen);
  const retainedPairs = pairs.filter((pair) => {
    const from = ids.indexOf(pair.santaId);
    const to = ids.indexOf(pair.gifteeId);
    return from >= 0 && to >= 0 && existing[from]![to];
  });

  return {
    ok: true,
    pairs,
    retainedPairs,
    stats: {
      participantCount: ids.length,
      nodesExplored: state.nodesExplored,
      elapsedMs,
      mode: maximize ? "repair" : "fresh",
    },
    diagnostics: { ...baseDiagnostics, feasible: true },
  };
}
