import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import type { FeasibilityDiagnostics, ExclusionType } from "@secret-santa/core";
import {
  AppText,
  Avatar,
  Banner,
  Button,
  Card,
  ChipGroup,
  ConfirmSheet,
  Divider,
  Field,
  Loader,
  Pill,
  SectionTitle,
} from "@/components/ui";
import { ApiError, errorLines } from "@/lib/api";
import { api } from "@/lib/endpoints";
import { deadlineLabel, timeAgo } from "@/lib/format";
import { hapticSuccess, hapticTap, hapticWarn } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { useToast } from "@/state/ToastProvider";
import { colors, radii, spacing } from "@/theme";

export function HostTab() {
  const toast = useToast();
  const { session, summary, refresh, refreshPersonas, personasEnabled, refreshing } = useSession();
  const token = session?.token ?? null;
  const code = session?.roomCode ?? "";
  const isHost = Boolean(summary?.viewer.isHost);
  const drawn = summary?.draw.status === "complete";

  /* ------------------------------ feasibility ----------------------------- */
  const [feas, setFeas] = useState<FeasibilityDiagnostics | null>(null);
  const [feasError, setFeasError] = useState<string[]>([]);
  const [feasLoading, setFeasLoading] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const loadFeasibility = useCallback(async () => {
    if (!token || !isHost) return;
    setFeasLoading(true);
    setFeasError([]);
    try {
      const result = await api.feasibility(token, code);
      if (alive.current) setFeas(result);
    } catch (error) {
      if (alive.current) setFeasError(errorLines(error));
    } finally {
      if (alive.current) setFeasLoading(false);
    }
  }, [token, code, isHost]);

  const updatedAt = summary?.room.updatedAt;
  useEffect(() => {
    if (isHost) void loadFeasibility();
  }, [isHost, updatedAt, loadFeasibility]);

  /* --------------------------------- draw --------------------------------- */
  const [confirmDraw, setConfirmDraw] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState<{ message: string; issues: string[] } | null>(null);

  const runDraw = async () => {
    if (!token) return;
    void hapticTap();
    setDrawing(true);
    setDrawError(null);
    try {
      const result = await api.runDraw(token, code, { avoidMutualPairs: false });
      setConfirmDraw(false);
      if (alive.current) setFeas(result.diagnostics);
      await hapticSuccess();
      toast.show(`Draw complete — ${result.edgeCount} assignments sealed 🎲`, "success");
      await refresh().catch(() => null);
    } catch (error) {
      setConfirmDraw(false);
      void hapticWarn();
      if (error instanceof ApiError) {
        setDrawError({ message: error.message, issues: errorLines(error) });
      } else {
        setDrawError({ message: "The draw couldn't run.", issues: errorLines(error) });
      }
      await loadFeasibility();
    } finally {
      if (alive.current) setDrawing(false);
    }
  };

  /* --------------------------------- rules -------------------------------- */
  const [ruleA, setRuleA] = useState<string | null>(null);
  const [ruleB, setRuleB] = useState<string | null>(null);
  const [ruleType, setRuleType] = useState<ExclusionType>("mutual");
  const [ruleBusy, setRuleBusy] = useState(false);
  const [ruleError, setRuleError] = useState<string[]>([]);
  const [ruleNotice, setRuleNotice] = useState<{ tone: "success" | "warn"; lines: string[] } | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const active = useMemo(
    () => (summary ? summary.participants.filter((p) => p.status !== "dropped") : []),
    [summary],
  );
  const nameById = useMemo(
    () => new Map((summary?.participants ?? []).map((p) => [p.id, p.name])),
    [summary],
  );

  const addRule = async () => {
    if (!token || !ruleA || !ruleB) return;
    void hapticTap();
    setRuleBusy(true);
    setRuleError([]);
    setRuleNotice(null);
    try {
      const result = await api.addExclusion(token, code, { aId: ruleA, bId: ruleB, type: ruleType });
      if (alive.current) {
        setFeas(result.feasibility);
        if (result.feasibility.feasible) {
          setRuleNotice({ tone: "success", lines: ["Rule added. The circle is still feasible."] });
        } else {
          setRuleNotice({
            tone: "warn",
            lines: [
              "Rule added — but the circle is infeasible now. Check the feasibility panel before drawing.",
              ...result.feasibility.issues.slice(0, 2).map((issue) => issue.message),
            ],
          });
        }
      }
      setRuleA(null);
      setRuleB(null);
      setRuleType("mutual");
      toast.show("Off-limits rule added", "success");
      await refresh().catch(() => null);
    } catch (error) {
      setRuleError(errorLines(error));
    } finally {
      if (alive.current) setRuleBusy(false);
    }
  };

  const removeRule = async (ruleId: string) => {
    if (!token) return;
    void hapticTap();
    setRemovingId(ruleId);
    setRuleError([]);
    setRuleNotice(null);
    try {
      const result = await api.removeExclusion(token, code, ruleId);
      if (alive.current) {
        setFeas(result.feasibility);
        setRuleNotice({
          tone: "success",
          lines: [
            result.feasibility.feasible
              ? "Rule removed. The circle is feasible."
              : "Rule removed — the circle still needs attention. See feasibility above.",
          ],
        });
      }
      toast.show("Rule removed", "success");
      await refresh().catch(() => null);
    } catch (error) {
      setRuleError(errorLines(error));
    } finally {
      if (alive.current) setRemovingId(null);
    }
  };

  /* -------------------------------- dropout ------------------------------- */
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dropReason, setDropReason] = useState("");
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [dropError, setDropError] = useState<string[]>([]);
  const [dropNotice, setDropNotice] = useState<string | null>(null);

  const eligibleDrop = active.filter((p) => p.id !== summary?.viewer.participantId);
  const droppedPeople = summary ? summary.participants.filter((p) => p.status === "dropped") : [];
  const replacementByDropped = useMemo(() => {
    const map = new Map<string, (typeof active)[number]>();
    for (const person of summary?.participants ?? []) {
      if (person.status === "replacement" && person.replacedParticipantId) {
        map.set(person.replacedParticipantId, person);
      }
    }
    return map;
  }, [summary]);

  const runDropout = async () => {
    if (!token || !dropTarget) return;
    setDropping(true);
    setDropError([]);
    try {
      const result = await api.dropout(token, code, {
        participantId: dropTarget,
        ...(dropReason.trim() ? { reason: dropReason.trim() } : {}),
      });
      setConfirmDrop(false);
      if (alive.current) {
        const who = nameById.get(result.droppedParticipantId) ?? "They";
        setDropNotice(
          result.mode === "splice"
            ? `${who} left. The circle was spliced with zero extra changes — only the affected Santa was notified privately.`
            : result.mode === "repair"
              ? `${who} left. The circle was minimally repaired — only Santas whose match changed were notified privately.`
              : `${who} left the circle.`,
        );
      }
      setDropTarget(null);
      setDropReason("");
      await hapticSuccess();
      toast.show(
        result.mode === "splice"
          ? "Zero-leakage splice complete ✂️"
          : result.mode === "repair"
            ? "Circle minimally repaired 🔁"
            : "Participant removed",
        "success",
      );
      await refresh().catch(() => null);
    } catch (error) {
      setConfirmDrop(false);
      void hapticWarn();
      setDropError(errorLines(error));
      await refresh().catch(() => null);
    } finally {
      if (alive.current) setDropping(false);
    }
  };

  /* ------------------------------ replacement ----------------------------- */
  const [replaceFor, setReplaceFor] = useState<string | null>(null);
  const [replName, setReplName] = useState("");
  const [replCity, setReplCity] = useState("");
  const [replEmail, setReplEmail] = useState("");
  const [replErrors, setReplErrors] = useState<Record<string, string>>({});
  const [replError, setReplError] = useState<string[]>([]);
  const [replBusy, setReplBusy] = useState(false);
  const [replacementNotice, setReplacementNotice] = useState<string | null>(null);

  const openReplacement = (droppedId: string) => {
    void hapticTap();
    setReplaceFor(droppedId);
    setReplName("");
    setReplCity("");
    setReplEmail("");
    setReplErrors({});
    setReplError([]);
    setReplacementNotice(null);
  };

  const submitReplacement = async () => {
    if (!token || !replaceFor) return;
    const errs: Record<string, string> = {};
    if (replName.trim().length < 2) errs.name = "Add the replacement's name.";
    if (replCity.trim().length < 2) errs.city = "Add their city.";
    if (replEmail.trim() && !/^\S+@\S+\.\S+$/.test(replEmail.trim())) errs.email = "That email doesn't look right.";
    setReplErrors(errs);
    setReplError([]);
    if (Object.keys(errs).length > 0) return;

    setReplBusy(true);
    try {
      const droppedName = nameById.get(replaceFor) ?? "the dropped participant";
      const result = await api.replacement(token, code, {
        droppedParticipantId: replaceFor,
        name: replName.trim(),
        city: replCity.trim(),
        ...(replEmail.trim() ? { email: replEmail.trim() } : {}),
      });
      const newName = result.replacement.name;
      if (alive.current) {
        setReplacementNotice(
          `${result.replacement.avatar} ${newName} joined in ${droppedName}'s spot (${result.mode} mode). Only the Santa whose giftee changed was notified. Their match stays sealed until they tap reveal — switch to ${newName} in the persona switcher to see it.`,
        );
      }
      setReplaceFor(null);
      await hapticSuccess();
      toast.show(`${newName} spliced in as the replacement ✨`, "success");
      await refresh().catch(() => null);
      await refreshPersonas();
    } catch (error) {
      setReplError(errorLines(error));
    } finally {
      if (alive.current) setReplBusy(false);
    }
  };

  /* ------------------------------- reminders ------------------------------ */
  const [remindersBusy, setRemindersBusy] = useState(false);
  const [reminderResult, setReminderResult] = useState<{ sent: number; skipped: number } | null>(null);
  const [reminderError, setReminderError] = useState<string[]>([]);

  const sendReminders = async () => {
    if (!token) return;
    void hapticTap();
    setRemindersBusy(true);
    setReminderError([]);
    setReminderResult(null);
    try {
      const result = await api.reminders(token, code);
      if (alive.current) setReminderResult(result);
      toast.show(
        result.sent > 0
          ? `${result.sent} shipping reminder${result.sent === 1 ? "" : "s"} queued ⏰`
          : "Everyone's already been reminded today",
        result.sent > 0 ? "success" : "info",
      );
      await hapticSuccess();
      await refresh().catch(() => null);
    } catch (error) {
      setReminderError(errorLines(error));
    } finally {
      if (alive.current) setRemindersBusy(false);
    }
  };

  /* --------------------------------- render ------------------------------- */

  if (!session || !summary) return null;

  const contentStyle = styles.content;

  if (!isHost) {
    return (
      <ScrollView contentContainerStyle={contentStyle} showsVerticalScrollIndicator={false}>
        <AppText variant="label">Host control room</AppText>
        <AppText variant="title" style={{ marginTop: 4 }}>
          Hosts only — and even hosts are blind
        </AppText>
        <Card tone="gold" style={{ marginTop: 16, alignItems: "center", gap: 8, paddingVertical: 26 }}>
          <AppText style={{ fontSize: 44, lineHeight: 54 }}>🕶️</AppText>
          <AppText variant="heading" center>
            This is {nameById.get(summary.room.hostId) ?? "the host"}'s cockpit
          </AppText>
          <AppText variant="small" center style={{ maxWidth: 330 }}>
            Only the host can manage off-limits rules, run the draw, handle dropouts and send
            reminders. As a guest you can still edit your wishlist, reveal your match, chat with
            your Santa and track your gift.
          </AppText>
        </Card>
        <Banner
          tone="info"
          icon="🛡️"
          title="Hosts never see secrets"
          lines={[
            "The host sees progress numbers, the spoiler-free audit log and who has added a wishlist or address — never a match, a wishlist item, a wishlist note or an address.",
            personasEnabled
              ? "Running the demo on your own? Open the persona switcher (your avatar, top right) and become the host to try these controls."
              : "Ask the room's host to run these steps.",
          ]}
          style={{ marginTop: 14 }}
        />
      </ScrollView>
    );
  }

  const draw = summary.draw;
  const ruleATarget = active.find((p) => p.id === ruleA);
  const ruleBTarget = active.find((p) => p.id === ruleB);
  const ruleTypeOptions = [
    { value: "mutual" as ExclusionType, label: "Mutual", sub: "Neither can gift the other" },
    { value: "one-way" as ExclusionType, label: "One-way", sub: "Only A → B is blocked" },
  ];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={contentStyle}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh().catch(() => null);
              void loadFeasibility();
            }}
            tintColor={colors.gold}
            colors={[colors.gold]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <AppText variant="label">Host control room</AppText>
        <AppText variant="title" style={{ marginTop: 4 }}>
          Run the mechanics. Keep the secrets.
        </AppText>
        <AppText variant="subtitle" style={{ marginTop: 6 }}>
          You're {summary.viewer.avatar} {summary.viewer.name}, host of {summary.room.name}.
        </AppText>

        <Banner
          tone="gold"
          icon="🕶️"
          title="Blind host, by design"
          lines={[
            "You can't see any match, wishlist, allergy note, address, or who revealed what. The API strips all of it before it reaches this screen.",
          ]}
          style={{ marginTop: 14 }}
        />

        {/* Feasibility */}
        <SectionTitle title="Feasibility check" kicker="Before you draw" style={{ marginTop: 22 }} right={
          <Button title="Re-check" icon="↻" size="sm" variant="ghost" loading={feasLoading && Boolean(feas)} onPress={() => void loadFeasibility()} />
        } />
        <Card style={{ gap: 12 }}>
          {feasError.length > 0 ? (
            <Banner tone="error" title="Couldn't check feasibility" lines={feasError} />
          ) : !feas ? (
            <Loader label="Checking every possible circle…" />
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Pill
                  label={feas.feasible ? "Feasible" : "Needs attention"}
                  tone={feas.feasible ? "mint" : "danger"}
                  icon={feas.feasible ? "✅" : "⛔"}
                />
                <AppText variant="tiny">
                  {feas.participantCount} active · {summary.exclusionCount} rule{summary.exclusionCount === 1 ? "" : "s"} ·{" "}
                  {feas.possibleEdgeCount} possible gift edges · checked {timeAgo(feas.checkedAt)}
                </AppText>
              </View>

              {feas.feasible ? (
                <AppText variant="small">
                  A valid single-cycle assignment exists. The solver will find it without ever
                  letting anyone gift themselves or a forbidden person.
                </AppText>
              ) : (
                <View style={{ gap: 8 }}>
                  {feas.issues.map((issue, index) => (
                    <View key={`${issue.code}-${index}`} style={styles.issueRow}>
                      <AppText style={{ fontSize: 14 }}>⚠️</AppText>
                      <View style={{ flex: 1 }}>
                        <AppText variant="small" color={colors.cream}>
                          {issue.message}
                        </AppText>
                        {issue.suggestion ? (
                          <AppText variant="tiny" style={{ marginTop: 2 }}>
                            💡 {issue.suggestion}
                          </AppText>
                        ) : null}
                      </View>
                    </View>
                  ))}
                  {feas.issues.length === 0 && feas.suggestions.length > 0
                    ? feas.suggestions.map((suggestion, index) => (
                        <AppText key={index} variant="small">
                          💡 {suggestion}
                        </AppText>
                      ))
                    : null}
                </View>
              )}
            </>
          )}
        </Card>

        {/* Draw */}
        <SectionTitle title="The draw" kicker="One valid circle" style={{ marginTop: 22 }} />
        {drawn ? (
          <Card tone="gold" style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={styles.bigIcon}>
                <AppText style={{ fontSize: 26 }}>🎲</AppText>
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="heading">Draw complete</AppText>
                <AppText variant="small" style={{ marginTop: 2 }}>
                  {draw.edgeCount} assignment{draw.edgeCount === 1 ? "" : "s"} sealed
                  {draw.runAt ? ` · run ${timeAgo(draw.runAt)}` : ""}
                  {draw.mode ? ` · ${draw.mode} mode` : ""}
                </AppText>
              </View>
              <Pill label="Sealed" tone="mint" icon="🔒" />
            </View>
            <Divider />
            <AppText variant="small">
              Every active member has exactly one giftee and one Santa. Matches stay hidden until
              each person reveals their own — you'll only ever see the count of reveals on the
              Overview tab.
            </AppText>
            {draw.lastRepairAt ? (
              <Banner
                tone="info"
                icon="✂️"
                title="Circle changed after the draw"
                lines={[
                  `Last ${draw.lastRepairMode === "splice" ? "zero-leakage splice" : "minimal repair"} ${timeAgo(draw.lastRepairAt)}${draw.lastRepairRetained !== undefined ? ` · ${draw.lastRepairRetained} original match${draw.lastRepairRetained === 1 ? "" : "es"} kept` : ""}. Only affected Santas were notified privately.`,
                ]}
              />
            ) : null}
            <Button
              title="Redraw from scratch"
              icon="♻️"
              variant="soft"
              size="sm"
              onPress={() => {
                setDrawError(null);
                setConfirmDraw(true);
              }}
            />
            <AppText variant="tiny">
              Redrawing re-seals everyone's match, resets reveals and clears Elf Chat. Rules and
              membership stay as they are.
            </AppText>
          </Card>
        ) : (
          <Card tone="gold" style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={styles.bigIcon}>
                <AppText style={{ fontSize: 26 }}>🎲</AppText>
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="heading">Ready when you are</AppText>
                <AppText variant="small" style={{ marginTop: 2 }}>
                  {active.length} people in the circle. The draw finds one valid cycle using
                  MRV backtracking — no self-gifts, no rule-breakers.
                </AppText>
              </View>
            </View>
            <AppText variant="small">
              Rules and membership lock once the draw runs. Running it queues a private “your match
              is ready” email to every active participant — with no spoilers in it.
            </AppText>
            {feas && !feas.feasible ? (
              <Banner
                tone="warn"
                title="Fix feasibility first"
                lines={["Loosen an off-limits rule below, then run the draw."]}
              />
            ) : null}
            <Button
              title={drawing ? "Searching for a valid circle…" : "Run the draw"}
              icon="🎲"
              variant="gold"
              size="lg"
              full
              loading={drawing}
              disabled={!feas || !feas.feasible || drawing}
              onPress={() => {
                setDrawError(null);
                setConfirmDraw(true);
              }}
            />
          </Card>
        )}

        {drawError ? (
          <Banner
            tone="error"
            title={drawError.message}
            lines={drawError.issues}
            style={{ marginTop: 12 }}
          />
        ) : null}

        {/* Rules */}
        <SectionTitle
          title="Off-limits rules"
          kicker="Exclusions"
          style={{ marginTop: 22 }}
          right={<Pill label={`${summary.exclusionCount} rule${summary.exclusionCount === 1 ? "" : "s"}`} tone="neutral" />}
        />
        <Card style={{ gap: 12 }}>
          {summary.exclusions.length === 0 ? (
            <AppText variant="small">
              No rules yet. Anyone can gift anyone (except themselves) — as long as the whole
              circle forms one cycle.
            </AppText>
          ) : (
            <View style={{ gap: 8 }}>
              {summary.exclusions.map((rule) => (
                <View key={rule.id} style={styles.ruleRow}>
                  <View style={styles.ruleIcon}>
                    <AppText style={{ fontSize: 13 }}>{rule.type === "mutual" ? "🔗" : "➡️"}</AppText>
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyStrong" style={{ fontSize: 14 }}>
                      {rule.type === "mutual"
                        ? `${rule.aName} ↔ ${rule.bName}`
                        : `${rule.aName} 🚫→ ${rule.bName}`}
                    </AppText>
                    <AppText variant="tiny">
                      {rule.type === "mutual"
                        ? "Neither can be the other's Santa"
                        : `${rule.aName} can't be ${rule.bName}'s Santa (the reverse is allowed)`}
                    </AppText>
                  </View>
                  {!drawn ? (
                    <Button
                      title="Remove"
                      size="sm"
                      variant="danger"
                      loading={removingId === rule.id}
                      disabled={removingId !== null}
                      onPress={() => void removeRule(rule.id)}
                    />
                  ) : (
                    <Pill label="Locked" tone="neutral" icon="🔒" />
                  )}
                </View>
              ))}
            </View>
          )}

          {!drawn ? (
            <>
              <Divider />
              <AppText variant="label" color={colors.textMuted}>
                Add a rule
              </AppText>
              <View style={{ gap: 6 }}>
                <AppText variant="small" color={colors.text}>
                  Person A
                </AppText>
                <ChipGroup
                  options={active.map((p) => ({ value: p.id, label: `${p.avatar} ${p.name}` }))}
                  value={ruleA}
                  onChange={(value) => {
                    setRuleA(value);
                    if (ruleB === value) setRuleB(null);
                    setRuleError([]);
                    setRuleNotice(null);
                  }}
                  compact
                />
              </View>
              <View style={{ gap: 6 }}>
                <AppText variant="small" color={colors.text}>
                  Person B
                </AppText>
                {ruleA ? (
                  <ChipGroup
                    options={active
                      .filter((p) => p.id !== ruleA)
                      .map((p) => ({ value: p.id, label: `${p.avatar} ${p.name}` }))}
                    value={ruleB}
                    onChange={(value) => {
                      setRuleB(value);
                      setRuleError([]);
                      setRuleNotice(null);
                    }}
                    compact
                  />
                ) : (
                  <AppText variant="tiny">Pick Person A first.</AppText>
                )}
              </View>
              <View style={{ gap: 6 }}>
                <AppText variant="small" color={colors.text}>
                  Rule type
                </AppText>
                <ChipGroup options={ruleTypeOptions} value={ruleType} onChange={setRuleType} compact />
                <AppText variant="tiny">
                  {ruleType === "mutual"
                    ? ruleATarget && ruleBTarget
                      ? `${ruleATarget.name} and ${ruleBTarget.name} can't give to each other.`
                      : "Neither person can give to the other."
                    : ruleATarget && ruleBTarget
                      ? `${ruleATarget.name} can't give to ${ruleBTarget.name}. ${ruleBTarget.name} can still give to ${ruleATarget.name}.`
                      : "A can't give to B; B can still give to A."}
                </AppText>
              </View>

              {ruleError.length > 0 ? <Banner tone="error" title="Couldn't add that rule" lines={ruleError} /> : null}
              {ruleNotice ? (
                <Banner tone={ruleNotice.tone === "warn" ? "warn" : "success"} lines={ruleNotice.lines} />
              ) : null}

              <Button
                title="Add off-limits rule"
                icon="🚫"
                variant="soft"
                full
                loading={ruleBusy}
                disabled={!ruleA || !ruleB || ruleBusy}
                onPress={() => void addRule()}
              />
            </>
          ) : (
            <AppText variant="tiny">
              Rules are locked after the draw. Dropouts and replacements keep respecting every rule
              here.
            </AppText>
          )}
        </Card>

        {/* Dropout + replacement */}
        {drawn ? (
          <>
            <SectionTitle title="Dropout & replacement" kicker="Zero-leakage repair" style={{ marginTop: 24 }} />
            <Card style={{ gap: 12 }}>
              <AppText variant="small">
                Someone had to step back? We try a direct splice first (their Santa simply takes
                their giftee — one affected Santa, zero extra changes). If a rule blocks that, the
                solver keeps as many existing matches as possible. Only Santas whose match changed
                are notified privately, and nobody learns who took whose place.
              </AppText>

              {eligibleDrop.length === 0 ? (
                <AppText variant="small">There's nobody else active in the circle to drop right now.</AppText>
              ) : (
                <>
                  <View style={{ gap: 6 }}>
                    <AppText variant="small" color={colors.text}>
                      Who needs to step out?
                    </AppText>
                    <ChipGroup
                      options={eligibleDrop.map((p) => ({ value: p.id, label: `${p.avatar} ${p.name}` }))}
                      value={dropTarget}
                      onChange={(value) => {
                        setDropTarget(value);
                        setDropError([]);
                        setDropNotice(null);
                      }}
                      disabled={dropping}
                      compact
                    />
                  </View>
                  <Field
                    label="Reason (optional, never broadcast with names)"
                    placeholder="e.g. Travel conflict"
                    value={dropReason}
                    onChangeText={setDropReason}
                    maxLength={200}
                    editable={!dropping}
                  />
                  {dropError.length > 0 ? (
                    <Banner tone="error" title="Couldn't handle that dropout" lines={dropError} />
                  ) : null}
                  {dropNotice ? <Banner tone="success" lines={[dropNotice]} /> : null}
                  <Button
                    title="Handle dropout"
                    icon="🚪"
                    variant="danger"
                    full
                    disabled={!dropTarget || dropping}
                    onPress={() => setConfirmDrop(true)}
                  />
                </>
              )}
            </Card>

            {droppedPeople.length > 0 ? (
              <>
                <SectionTitle
                  title="Dropped participants"
                  kicker="Gaps & replacements"
                  style={{ marginTop: 22 }}
                  right={<Pill label={`${droppedPeople.length} dropped`} tone="danger" />}
                />
                <View style={{ gap: 10 }}>
                  {droppedPeople.map((person) => {
                    const replacement = replacementByDropped.get(person.id);
                    const editing = replaceFor === person.id;
                    return (
                      <Card key={person.id} style={{ gap: 12 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                          <Avatar emoji={person.avatar} size={42} tone="ink" />
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <AppText variant="bodyStrong">{person.name}</AppText>
                              <Pill label="Dropped" tone="danger" />
                            </View>
                            <AppText variant="small">{person.city}</AppText>
                          </View>
                          {replacement ? (
                            <Pill
                              label={`Replaced by ${replacement.name}`}
                              tone="mint"
                              icon={replacement.avatar}
                            />
                          ) : !editing ? (
                            <Button
                              title="Add replacement"
                              icon="➕"
                              size="sm"
                              variant="outline"
                              onPress={() => openReplacement(person.id)}
                              disabled={replBusy}
                            />
                          ) : null}
                        </View>

                        {replacement ? (
                          <AppText variant="tiny">
                            {replacement.avatar} {replacement.name} from {replacement.city} took the gap and
                            was spliced into the circle. Only the affected Santa was notified — and{" "}
                            {replacement.name}'s own match stays sealed until they reveal it.
                          </AppText>
                        ) : null}

                        {editing ? (
                          <View style={{ gap: 12 }}>
                            <Divider />
                            <AppText variant="label" color={colors.textMuted}>
                              Replacement for {person.avatar} {person.name}
                            </AppText>
                            <View style={{ flexDirection: "row", gap: 10 }}>
                              <Field
                                label="Name"
                                placeholder="Riya"
                                value={replName}
                                onChangeText={setReplName}
                                error={replErrors.name}
                                autoCapitalize="words"
                                maxLength={40}
                                containerStyle={{ flex: 1 }}
                              />
                              <Field
                                label="City"
                                placeholder="Kolkata"
                                value={replCity}
                                onChangeText={setReplCity}
                                error={replErrors.city}
                                autoCapitalize="words"
                                maxLength={60}
                                containerStyle={{ flex: 1 }}
                              />
                            </View>
                            <Field
                              label="Email (optional)"
                              placeholder="riya@example.com"
                              value={replEmail}
                              onChangeText={setReplEmail}
                              error={replErrors.email}
                              autoCapitalize="none"
                              keyboardType="email-address"
                              maxLength={120}
                              hint="Used only for their welcome email in the outbox."
                            />
                            {replError.length > 0 ? (
                              <Banner tone="error" title="Couldn't add the replacement" lines={replError} />
                            ) : null}
                            <View style={{ flexDirection: "row", gap: 8 }}>
                              <Button
                                title="Cancel"
                                variant="soft"
                                size="sm"
                                style={{ flex: 1 }}
                                disabled={replBusy}
                                onPress={() => {
                                  setReplaceFor(null);
                                  setReplError([]);
                                }}
                              />
                              <Button
                                title={replBusy ? "Splicing…" : "Splice replacement in"}
                                icon="✂️"
                                variant="gold"
                                size="sm"
                                loading={replBusy}
                                style={{ flex: 1.5 }}
                                onPress={() => void submitReplacement()}
                              />
                            </View>
                          </View>
                        ) : null}
                      </Card>
                    );
                  })}
                </View>
              </>
            ) : null}

            {replacementNotice ? (
              <Banner tone="success" icon="✨" title="Replacement spliced in" lines={[replacementNotice]} style={{ marginTop: 12 }} />
            ) : null}

            {/* Reminders */}
            <SectionTitle title="Shipping reminders" kicker="Nudge the stragglers" style={{ marginTop: 24 }} />
            <Card style={{ gap: 12 }}>
              <AppText variant="small">
                Shipping deadline: {deadlineLabel(summary.room.shippingDeadline)}. Each active
                participant gets one spoiler-free reminder per day — duplicates are skipped
                automatically.
              </AppText>
              {reminderResult ? (
                <Banner
                  tone="success"
                  icon="⏰"
                  title={`${reminderResult.sent} reminder${reminderResult.sent === 1 ? "" : "s"} queued`}
                  lines={[
                    reminderResult.skipped > 0
                      ? `${reminderResult.skipped} skipped — already reminded today.`
                      : "Every active participant is covered. They'll find it in their own outbox.",
                  ]}
                />
              ) : null}
              {reminderError.length > 0 ? (
                <Banner tone="error" title="Couldn't queue reminders" lines={reminderError} />
              ) : null}
              <Button
                title={remindersBusy ? "Queueing reminders…" : "Queue shipping reminders"}
                icon="⏰"
                variant="soft"
                full
                loading={remindersBusy}
                onPress={() => void sendReminders()}
              />
            </Card>
          </>
        ) : null}

        <View style={{ height: 20 }} />
      </ScrollView>

      <ConfirmSheet
        visible={confirmDraw}
        icon={drawn ? "♻️" : "🎲"}
        title={drawn ? "Redraw the whole circle?" : "Run the draw now?"}
        message={
          drawn
            ? "This replaces every current match, resets every reveal, archives Elf Chat and clears parcel progress. Rules and membership stay locked. Only do this if you really mean to start over."
            : `We'll search for one valid single-cycle assignment for ${active.length} people respecting ${summary.exclusionCount} off-limits rule${summary.exclusionCount === 1 ? "" : "s"}. Assignments stay sealed until each Santa reveals their own — including yours.`
        }
        confirmLabel={drawn ? "Yes, redraw everything" : "Run the draw"}
        tone={drawn ? "danger" : "gold"}
        loading={drawing}
        onCancel={() => setConfirmDraw(false)}
        onConfirm={() => void runDraw()}
      />

      <ConfirmSheet
        visible={confirmDrop}
        icon="🚪"
        title={`Mark ${dropTarget ? nameById.get(dropTarget) ?? "this person" : "this person"} as dropped?`}
        message={`${dropTarget ? nameById.get(dropTarget) ?? "They" : "They"} will be removed from the circle and can no longer sign in. We'll splice their Santa straight to their giftee if your rules allow it — otherwise we minimally repair the circle, keeping as many existing matches as possible. Only Santas whose match changes are notified, and nobody learns who replaced whom.`}
        confirmLabel="Drop & repair circle"
        tone="danger"
        loading={dropping}
        onCancel={() => setConfirmDrop(false)}
        onConfirm={() => void runDropout()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 110,
  },
  bigIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  issueRow: {
    flexDirection: "row",
    gap: 8,
    padding: 10,
    borderRadius: radii.md,
    backgroundColor: "rgba(255,139,139,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,139,139,0.22)",
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  ruleIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
