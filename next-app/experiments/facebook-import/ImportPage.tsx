"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { isThetaError } from "@theta/api-client";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Notice } from "@/components/ui/Notice";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { formatFullDate } from "@/lib/dates";
import { useCopyToClipboard } from "@/lib/hooks/useCopyToClipboard";
import { useV1Group } from "@/lib/hooks/useGroupPage";
import { useUploadLimits } from "@/lib/hooks/usePlatformMeta";
import { useTitle } from "@/lib/hooks/useTitle";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  moveIn,
  rememberedNames,
  rememberNames,
  removeAll,
  setGroupSettings,
  setPreferences,
  uploadMedia,
  useAfterWrite,
  useFacebookImport,
  type FacebookImportState,
} from "./api";
import { downloadDay, ExportProblem, nameCode, planMove, readExport, suggestedUnassigned, type FbExport } from "./lib/export";
import m from "./messages";

type Done = (s: FacebookImportState) => void;
/** The later of two `YYYY-MM-DD` dates; empty is no limit. */
const laterOf = (a: string | null, b: string | null) => (!a ? b || null : !b ? a : a > b ? a : b);
/** Where Facebook's "Export your information" lives (Meta's data portability docs). */
const FACEBOOK_EXPORT = "https://accountscenter.facebook.com/info_and_permissions/dyi";
const dayToSeconds = (day: string | null) => (day ? Date.parse(`${day}T00:00:00Z`) / 1000 : null);
/** Two months from today, `YYYY-MM-DD`: the deadline the page suggests. */
function suggestedDeadline(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 2);
  return d.toISOString().slice(0, 10);
}
/** A day on this device's calendar, `YYYY-MM-DD`. */
const localDay = (d: Date) => new Intl.DateTimeFormat("en-CA").format(d);
const FORMER_KEY = (groupId: number) => `theta.facebook-import.former.${groupId}`;
function readFormer(groupId: number): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(FORMER_KEY(groupId)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeFormer(groupId: number, names: string[]) {
  try {
    localStorage.setItem(FORMER_KEY(groupId), JSON.stringify(names));
  } catch {
    /* private mode: the codes are on the server anyway */
  }
}

/** A heading that takes focus when its part of the page has just replaced another. */
function useFocusOnArrival(arrived: boolean) {
  const ref = useRef<HTMLHeadingElement>(null);
  // As it was when the part appeared: put there by a move or an undo, or not.
  const [onMount] = useState(arrived);
  useEffect(() => {
    if (onMount) ref.current?.focus();
  }, [onMount]);
  return ref;
}

/** A short list, as the page's texts give them. */
function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  );
}

/**
 * `/grupper/{slug}/facebook` — a member moves their OWN posts, comments,
 * photos, videos and documents from the group on Facebook, in a group with the
 * `facebook_import` experiment. Nobody is asked anything afterwards: comments
 * on others are placed automatically once those people have moved. The
 * group's admins may set a start date; a member may choose a later one.
 */
export default function ImportPage({ slug }: { slug: string }) {
  const t = useT(m);
  const locale = useLocale();
  const { data: group } = useV1Group(slug);
  useTitle(group ? t.title(group.name) : undefined);
  const state = useFacebookImport(slug);
  const after = useAfterWrite(slug);
  // Moving (or undoing) swaps the steps for the summary, or back, and the
  // button that had focus goes with them: take keyboard and screen reader to
  // the new part's heading then, and only then, not on an ordinary visit.
  const moved = state.data ? !!state.data.mine : null;
  const [shown, setShown] = useState(moved);
  const [arrived, setArrived] = useState(false);
  if (moved !== shown) {
    setShown(moved);
    setArrived(shown !== null && moved !== null);
  }

  const frame = (body: React.ReactNode) => (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-xl font-semibold text-foreground">{t.heading}</h1>
      {body}
    </div>
  );
  if (!group || state.isPending) return frame(<Spinner className="h-5 w-5 text-muted-foreground" />);
  if (isThetaError(state.error, "notFound")) return frame(<p className="text-sm text-muted-foreground">{t.notAvailable}</p>);
  if (state.isError || !state.data) {
    return frame(
      <Card className="space-y-3 p-4">
        <p className="text-sm text-foreground">{t.onlyMembers}</p>
        <Link className="text-sm font-medium text-primary underline" href={`/grupper/${slug}`}>
          {t.toGroup}
        </Link>
      </Card>,
    );
  }
  const s = state.data;
  const shownDate = (day: string) => formatFullDate(`${day}T12:00:00Z`, locale);
  const shownInstant = (iso: string) => formatFullDate(iso, locale);
  return frame(
    <>
      {s.isAdmin && <AdminPanel slug={slug} groupName={group.name} state={s} onDone={after} shownDate={shownDate} shownInstant={shownInstant} />}
      <Card className="space-y-2 p-4">
        <h2 className="text-sm font-semibold text-foreground">{t.principleTitle}</h2>
        <Bullets items={t.principle()} />
      </Card>
      <div className="space-y-1">
        {s.closedAt && <p className="text-sm text-foreground">{t.closedShown(shownInstant(s.closedAt))}</p>}
        {s.deadline && !s.mine && <p className="text-sm text-foreground">{t.deadlineShown(shownDate(s.deadline))}</p>}
        {!s.isAdmin && s.groupSince && <p className="text-sm text-foreground">{t.limitShown(shownDate(s.groupSince))}</p>}
        {s.verificationRequiredFrom && !s.mine && (
          <p className="text-sm text-muted-foreground">{t.verificationShown(shownDate(s.verificationRequiredFrom))}</p>
        )}
      </div>
      {s.cancelledAt && !s.isAdmin && <Notice tone="warning">{t.cancelledShown}</Notice>}
      {s.mine ? (
        <DoneView slug={slug} groupId={group.id} state={s} onDone={after} shownDate={shownDate} arrived={arrived} />
      ) : s.cancelledAt ? null : (
        <Steps slug={slug} groupId={group.id} groupName={group.name} state={s} onDone={after} shownDate={shownDate} shownInstant={shownInstant} arrived={arrived} />
      )}
    </>,
  );
}

type Shown = { shownDate: (d: string) => string; shownInstant: (iso: string) => string };

/**
 * Everything the group's admins need, in the order they need it: what moving
 * means before they decide, how it works, the checklist for the clean cut
 * (closing message, deadline, "permanently moved"), the optional start date,
 * how far it has come, and what to do if it goes wrong.
 */
function AdminPanel(props: { slug: string; groupName: string; state: FacebookImportState; onDone: Done } & Shown) {
  const t = useT(m);
  const s = props.state;
  const verification = s.verificationRequiredFrom ? props.shownDate(s.verificationRequiredFrom) : null;
  return (
    <section aria-labelledby="fb-admin" className="space-y-4">
      <h2 id="fb-admin" className="text-base font-semibold text-foreground">{t.adminHeading}</h2>
      <Card className="space-y-2 p-4">
        <h3 className="text-sm font-semibold text-foreground">{t.beforeTitle}</h3>
        <Bullets items={t.beforeItems(verification)} />
      </Card>
      <Card className="space-y-2 p-4">
        <h3 className="text-sm font-semibold text-foreground">{t.howTitle}</h3>
        <p className="text-sm text-foreground">{t.howIntro}</p>
        <Bullets items={t.howItems()} />
      </Card>
      {!s.cancelledAt && <Checklist {...props} />}
      <Limit slug={props.slug} current={s.groupSince} onDone={props.onDone} />
      {s.progress && (
        <Card className="space-y-1 p-4">
          <h3 className="text-sm font-semibold text-foreground">{t.progressTitle}</h3>
          <p className="text-sm text-foreground">{t.progressMoved(s.progress.moved)}</p>
          {s.progress.waiting > 0 && (
            <p className="text-sm text-foreground">{t.progressWaiting(s.progress.waiting, s.progress.waitingPeople)}</p>
          )}
        </Card>
      )}
      <Trouble {...props} />
    </section>
  );
}

function Checklist(props: { slug: string; groupName: string; state: FacebookImportState; onDone: Done } & Shown) {
  const t = useT(m);
  const s = props.state;
  const { copy, status } = useCopyToClipboard();
  const pauseCopy = useCopyToClipboard();
  const copyPause = pauseCopy.copy;
  const [deadline, setDeadline] = useState(s.deadline ?? suggestedDeadline());
  const today = localDay(new Date());
  const [pausedOn, setPausedOn] = useState(today);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  // Part 1 points to the group; part 2 to this page, where each member moves their own.
  const pause = t.pauseText(`${origin}/grupper/${props.slug}`);
  const text = t.closingText(`${origin}/grupper/${props.slug}/facebook`, deadline ? props.shownDate(deadline) : null);
  const save = async (body: Parameters<typeof setGroupSettings>[1]) => {
    setBusy(true);
    try {
      props.onDone(await setGroupSettings(props.slug, body));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="space-y-4 p-4">
      <h3 className="text-sm font-semibold text-foreground">{t.checklistTitle}</h3>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.phaseMove}</p>
        <p className="text-sm text-foreground">{t.phaseMoveHint}</p>
        <ol className="list-decimal space-y-3 pl-5 text-sm text-foreground">
          <li>{t.stepSetup}</li>
          <li className="space-y-2">
            <p>{t.stepClose}</p>
            <p className="rounded-lg bg-surface-2 p-3 text-sm text-foreground">{pause}</p>
            <Button size="sm" variant="secondary" onClick={() => void copyPause(pause)}>
              {pauseCopy.status === "copied" ? t.copied : t.copy}
            </Button>
            <p className="text-sm text-foreground">{t.stepKeep}</p>
            {s.closedAt ? (
              <>
                <p className="font-medium">{t.closedDone(props.shownInstant(s.closedAt))}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void save({ closed: false })}>
                    {t.unmarkClosed}
                  </Button>
                  <span className="text-xs text-muted-foreground">{t.unmarkClosedHint}</span>
                </div>
              </>
            ) : (
              <>
                <p>{t.stepMark}</p>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="text-sm text-foreground">
                    {t.pausedOnLabel}
                    <Input className="mt-1 w-auto" type="date" value={pausedOn} max={today} disabled={busy} onChange={(e) => setPausedOn(e.target.value)} />
                  </label>
                  <Button size="sm" disabled={busy || !pausedOn || pausedOn > today} onClick={() => setConfirming(true)}>
                    {t.markClosed}
                  </Button>
                </div>
              </>
            )}
          </li>
        </ol>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.phaseHistory}</p>
        <p className="text-sm text-foreground">{t.historyIntro}</p>
        <ol className="list-decimal space-y-3 pl-5 text-sm text-foreground">
          <li>{t.stepMoveOwn}</li>
          <li className="space-y-2">
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm text-foreground">
                {t.deadlineLabel}
                <Input className="mt-1 w-auto" type="date" value={deadline} disabled={busy} onChange={(e) => setDeadline(e.target.value)} />
              </label>
              <Button size="sm" variant="secondary" disabled={busy || (deadline || null) === s.deadline} onClick={() => void save({ deadline: deadline || null })}>
                {t.save}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t.deadlineHint}</p>
            <p>{t.stepTell}</p>
            <p className="rounded-lg bg-surface-2 p-3 text-sm text-foreground">{text}</p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                // The deadline in the message is the one members see too.
                if ((deadline || null) !== s.deadline) void save({ deadline: deadline || null });
                void copy(text);
              }}
            >
              {status === "copied" ? t.copied : t.copy}
            </Button>
          </li>
        </ol>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t.markClosedTitle}
        description={t.markClosedBody(props.shownDate(pausedOn || today))}
        confirmLabel={t.markClosedConfirm}
        cancelLabel={t.cancel}
        pending={busy}
        pendingLabel={t.saving}
        onCancel={() => setConfirming(false)}
        onConfirm={async () => {
          await save({ closed: true, closedOn: pausedOn || today, ...(s.deadline || !deadline ? {} : { deadline }) });
          setConfirming(false);
        }}
      />
    </Card>
  );
}

function Trouble(props: { slug: string; state: FacebookImportState; onDone: Done } & Shown) {
  const t = useT(m);
  const s = props.state;
  const { copy, status } = useCopyToClipboard();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const save = async (cancelled: boolean) => {
    setBusy(true);
    try {
      props.onDone(await setGroupSettings(props.slug, { cancelled }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="space-y-3 p-4">
      <h3 className="text-sm font-semibold text-foreground">{t.troubleTitle}</h3>
      {s.cancelledAt ? (
        <>
          <p className="text-sm font-medium text-foreground">{t.cancelledDone(props.shownInstant(s.cancelledAt))}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy} onClick={() => void save(false)}>
              {t.reopenMove}
            </Button>
            <span className="text-xs text-muted-foreground">{t.reopenMoveHint}</span>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-foreground">{t.troubleIntro}</p>
          <p className="text-sm text-foreground">{t.troubleAbort}</p>
          <p className="rounded-lg bg-surface-2 p-3 text-sm text-foreground">{t.reopenText}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void copy(t.reopenText)}>
              {status === "copied" ? t.copied : t.copyReopen}
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirming(true)}>
              {t.cancelMove}
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={confirming}
        title={t.cancelMoveTitle}
        description={t.cancelMoveBody}
        confirmLabel={t.cancelMove}
        cancelLabel={t.cancel}
        pending={busy}
        pendingLabel={t.saving}
        onCancel={() => setConfirming(false)}
        onConfirm={async () => {
          await save(true);
          setConfirming(false);
        }}
      />
    </Card>
  );
}

/** The admins' start date for the whole group. */
function Limit({ slug, current, onDone }: { slug: string; current: string | null; onDone: Done }) {
  const t = useT(m);
  const [value, setValue] = useState(current ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const save = async (since: string | null) => {
    setBusy(true);
    setSaved(false);
    try {
      onDone(await setGroupSettings(slug, { since }));
      setSaved(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="space-y-2 p-4">
      <h2 className="text-sm font-semibold text-foreground">{t.limitTitle}</h2>
      <p className="text-sm text-muted-foreground">{t.limitIntro}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm text-foreground">
          {t.limitDate}
          <Input className="mt-1 w-auto" type="date" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <Button size="sm" disabled={busy || (value || null) === current} onClick={() => void save(value || null)}>
          {t.save}
        </Button>
        {current && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => { setValue(""); void save(null); }}>
            {t.noLimit}
          </Button>
        )}
        {saved && <span role="status" className="text-sm text-muted-foreground">{t.saved}</span>}
      </div>
    </Card>
  );
}

function DoneView(props: { slug: string; groupId: number; state: FacebookImportState; onDone: Done; shownDate: (d: string) => string; arrived: boolean }) {
  const t = useT(m);
  const heading = useFocusOnArrival(props.arrived);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const names = useMemo(() => rememberedNames(props.groupId), [props.groupId]);
  const mine = props.state.mine!;
  const statusText = {
    absent: t.statusAbsent,
    collision: t.statusCollision,
    optout: t.statusOptout,
    uncertain: t.statusUncertain,
    nofit: t.statusNofit,
    before: t.statusBefore,
    after: t.statusAfter,
  };
  const waiting = props.state.waiting;
  const waitingTotal = waiting.reduce((n, w) => n + w.waiting, 0);
  const choose = async (body: { acceptReplies?: boolean; placeUncertain?: boolean }) => {
    setBusy(true);
    try {
      props.onDone(await setPreferences(props.slug, body));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Card className="space-y-3 p-4">
        <h2 ref={heading} tabIndex={-1} className="text-sm font-semibold text-foreground focus:outline-none">
          {t.doneTitle}
        </h2>
        <p className="text-sm text-foreground">{t.doneSummary(mine.postCount, mine.commentCount, mine.mediaCount)}</p>
        {mine.waitingCount > 0 && (
          <p className="text-sm text-foreground">{t.donePlaced(mine.placedCount, mine.waitingCount, mine.guessedCount)}</p>
        )}
        <p className="text-sm text-muted-foreground">
          {t.deleteOnFacebook(props.state.deadline ? props.shownDate(props.state.deadline) : null)}
        </p>
        <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
          {t.removeAll}
        </Button>
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold text-foreground">{t.choices}</h2>
        <Checkbox
          label={t.acceptReplies}
          description={t.acceptRepliesHint}
          checked={mine.acceptReplies}
          disabled={busy}
          onChange={(e) => void choose({ acceptReplies: e.target.checked })}
        />
        <Checkbox
          label={t.placeUncertain}
          description={t.placeUncertainHint}
          checked={mine.placeUncertain}
          disabled={busy}
          onChange={(e) => void choose({ placeUncertain: e.target.checked })}
        />
      </Card>
      <FormerNames slug={props.slug} groupId={props.groupId} keyForCodes={props.state.key} serverCount={mine.formerNameCount} onDone={props.onDone} />
      {waiting.length > 0 && (
        <Card className="space-y-2 p-4">
          <h2 className="text-sm font-semibold text-foreground">{t.waitingTitle(waitingTotal)}</h2>
          <p className="text-sm text-muted-foreground">{t.waitingIntro}</p>
          <ul className="divide-y divide-border">
            {waiting.map((w) => (
              <li key={`${w.personCode}-${w.status}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm">
                <span className="font-medium text-foreground">{names[w.personCode] ?? t.someone}</span>
                <span className="font-mono text-xs text-muted-foreground">{w.personCode.slice(0, 10)}</span>
                <span className="text-muted-foreground">{statusText[w.status]}</span>
                <span className="ml-auto text-muted-foreground">{t.comments(w.waiting)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ConfirmDialog
        open={confirming}
        title={t.removeTitle}
        description={t.removeBody(mine.repliesOnTheta)}
        confirmLabel={t.removeAll}
        cancelLabel={t.cancel}
        pending={busy}
        pendingLabel={t.removing}
        onCancel={() => setConfirming(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            props.onDone(await removeAll(props.slug));
            setConfirming(false);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

/**
 * Names the member went by on Facebook before. The names stay on this device;
 * the server gets their codes, and others' comments to those names are then
 * placed like comments to the member's own.
 */
function FormerNames(props: { slug: string; groupId: number; keyForCodes: string; serverCount: number; onDone: Done }) {
  const t = useT(m);
  const [names, setNames] = useState<string[]>(() => readFormer(props.groupId));
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (next: string[]) => {
    setBusy(true);
    try {
      const codes = await Promise.all(next.map((n) => nameCode(props.keyForCodes, n)));
      props.onDone(await setPreferences(props.slug, { formerCodes: codes }));
      writeFormer(props.groupId, next);
      setNames(next);
      setValue("");
    } finally {
      setBusy(false);
    }
  };
  const name = value.trim();
  return (
    <Card className="space-y-2 p-4">
      <h2 className="text-sm font-semibold text-foreground">{t.formerTitle}</h2>
      <p className="text-sm text-muted-foreground">{t.formerHint}</p>
      {props.serverCount > names.length && <p className="text-sm text-muted-foreground">{t.formerElsewhere(props.serverCount)}</p>}
      {names.length > 0 && (
        <ul className="space-y-1">
          {names.map((n) => (
            <li key={n} className="flex items-center gap-2 text-sm text-foreground">
              <span>{n}</span>
              <Button size="sm" variant="ghost" disabled={busy} aria-label={t.formerRemove(n)} onClick={() => void save(names.filter((x) => x !== n))}>
                ✕
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name && !names.includes(name)) void save([...names, name]);
        }}
      >
        <label className="text-sm text-foreground">
          {t.formerLabel}
          <Input className="mt-1 w-64 max-w-full" value={value} disabled={busy} maxLength={120} onChange={(e) => setValue(e.target.value)} />
        </label>
        <Button size="sm" type="submit" variant="secondary" disabled={busy || !name || names.length >= 10}>
          {t.formerAdd}
        </Button>
      </form>
    </Card>
  );
}

function Steps(props: { slug: string; groupId: number; groupName: string; state: FacebookImportState; onDone: Done; arrived: boolean } & Shown) {
  const t = useT(m);
  const heading = useFocusOnArrival(props.arrived);
  const locale = useLocale();
  const limits = useUploadLimits();
  const [exp, setExp] = useState<FbExport | null>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [since, setSince] = useState("");
  const [waiting, setWaiting] = useState(true);
  const [unassigned, setUnassigned] = useState(true);
  const [acceptReplies, setAcceptReplies] = useState(true);
  const [placeUncertain, setPlaceUncertain] = useState(false);
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<{ kind: "idle" } | { kind: "uploading"; n: number; total: number } | { kind: "converting" } | { kind: "moving" }>({ kind: "idle" });
  const [mediaFailed, setMediaFailed] = useState(0);
  const [madeOn, setMadeOn] = useState<string | null>(null);

  const groupSince = props.state.groupSince;
  const effective = laterOf(since || null, groupSince);
  const groups = useMemo(() => {
    if (!exp) return [];
    return [...exp.groups.values()]
      .filter((g) => g.posts.length || g.comments.length)
      .sort((a, b) => Number(b.name === props.groupName) - Number(a.name === props.groupName) || b.posts.length + b.comments.length - (a.posts.length + a.comments.length));
  }, [exp, props.groupName]);
  const G = exp && src ? exp.groups.get(src) : undefined;
  const closedAt = props.state.closedAt;
  const until = closedAt ? Date.parse(closedAt) / 1000 : null;
  const plan = exp && src ? planMove(exp, src, { since: dayToSeconds(effective), until, waiting, unassigned }) : null;
  // A download made before the Facebook group closed misses what came after.
  const tooOld = madeOn && closedAt && madeOn < closedAt.slice(0, 10) ? madeOn : null;
  const suggested = exp && G ? suggestedUnassigned(G, exp.unassigned).size : 0;
  const busy = phase.kind !== "idle";

  const onFiles = async (files: File[]) => {
    setProblem(null);
    setReading(true);
    setMadeOn(files.map((f) => downloadDay(f.name)).find((d) => d != null) ?? null);
    try {
      const e = await readExport(files);
      const first = [...e.groups.values()]
        .filter((g) => g.posts.length || g.comments.length)
        .sort((a, b) => Number(b.name === props.groupName) - Number(a.name === props.groupName) || b.posts.length + b.comments.length - (a.posts.length + a.comments.length))[0];
      setExp(e);
      if (first) setSrc(first.name);
      else setProblem(t.noGroups);
    } catch (err) {
      const kind = err instanceof ExportProblem ? err.kind : "notZip";
      setProblem(kind === "html" ? t.htmlOnly : kind === "noGroups" ? t.noGroups : t.notZip);
    } finally {
      setReading(false);
    }
  };

  const move = async () => {
    if (!exp?.me || !plan) return;
    setProblem(null);
    try {
      setPhase({ kind: "uploading", n: 0, total: plan.media.length });
      const { ids, failed } = await uploadMedia(
        exp,
        plan.media,
        props.groupId,
        limits,
        (n, total) => setPhase(n >= total ? { kind: "converting" } : { kind: "uploading", n, total }),
        t.uploadFailed,
      );
      setMediaFailed(failed);
      setPhase({ kind: "moving" });
      const filesOf = (x: { media: { uri: string }[] }) => x.media.flatMap((f) => (ids.has(f.uri) ? [ids.get(f.uri)!] : []));
      const codes: Record<string, string> = {};
      const codeOf = async (name: string) => {
        const c = await nameCode(props.state.key, name);
        codes[c] = name;
        return c;
      };
      const iso = (ts: number) => new Date(ts * 1000).toISOString();
      type Ids = Parameters<typeof moveIn>[1]["posts"][number]["uploadIds"];
      const next = await moveIn(props.slug, {
        authorCode: await nameCode(props.state.key, exp.me),
        since: since || null,
        acceptReplies,
        placeUncertain,
        consent: true,
        posts: plan.posts.map((p) => ({ ref: p.id, createdAt: iso(p.ts), text: p.text, uploadIds: filesOf(p) as Ids })),
        comments: plan.comments.map(({ post, comment }) => ({
          parentRef: post.id,
          createdAt: iso(comment.ts),
          text: comment.text,
          uploadIds: filesOf(comment) as Ids,
        })),
        waiting: await Promise.all(
          plan.waiting.map(async ({ name, comment }) => ({
            personCode: await codeOf(name),
            on: comment.reply ? ("comment" as const) : ("post" as const),
            createdAt: iso(comment.ts),
            text: comment.text,
            uploadIds: filesOf(comment) as Ids,
          })),
        ),
      });
      rememberNames(props.groupId, codes);
      props.onDone(next);
    } catch {
      setProblem(t.failed);
    } finally {
      setPhase({ kind: "idle" });
    }
  };

  return (
    <>
      <Card className="space-y-3 p-4">
        <h2 ref={heading} tabIndex={-1} className="text-sm font-semibold text-foreground focus:outline-none">
          {t.step1}
        </h2>
        <p className="text-sm text-muted-foreground">{t.howTo}</p>
        {/* Facebook's own address for "Export your information" (Meta's data portability docs). */}
        <a
          className="inline-block text-sm font-medium text-primary underline"
          href={FACEBOOK_EXPORT}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t.openFacebook}
          <span className="sr-only"> {t.opensNewTab}</span>
        </a>
        <label className="block text-sm font-medium text-foreground">
          {t.pickFiles}
          <input
            className="mt-2 block w-full text-sm text-foreground"
            type="file"
            accept=".zip,application/zip"
            multiple
            disabled={busy}
            onChange={(e) => e.target.files?.length && void onFiles([...e.target.files])}
          />
        </label>
        {reading && <p role="status" className="text-sm text-muted-foreground">{t.reading}</p>}
        {exp?.me && <p className="text-sm text-muted-foreground">{t.exportOf(exp.me)}</p>}
        {exp && tooOld && closedAt && <Notice tone="warning" role="status">{t.oldDownload(props.shownDate(tooOld), props.shownInstant(closedAt))}</Notice>}
        {problem && !plan && <Notice tone="destructive" role="alert">{problem}</Notice>}
      </Card>

      {exp && src && plan && G && (
        <Card className="space-y-4 p-4">
          <h2 className="text-sm font-semibold text-foreground">{t.step2}</h2>
          <label className="block text-sm text-foreground">
            {t.fromGroup}
            <Select className="mt-1 w-full" value={src} disabled={busy} onChange={(e) => setSrc(e.target.value)}>
              {groups.map((g) => (
                <option key={g.name} value={g.name}>
                  {t.groupOption(g.name, g.posts.length, g.comments.length)}
                </option>
              ))}
            </Select>
          </label>
          {src !== props.groupName && <p className="text-sm text-muted-foreground">{t.renamed}</p>}
          <div className="space-y-1">
            <label className="block text-sm text-foreground">
              {t.since}
              <Input className="mt-1 w-auto" type="date" value={since} disabled={busy} onChange={(e) => setSince(e.target.value)} />
            </label>
            <p className="text-xs text-muted-foreground">{t.sinceHint}</p>
            {groupSince && effective === groupSince && (since || null) !== groupSince && (
              <p className="text-sm text-foreground">{t.groupIsLater(props.shownDate(groupSince))}</p>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              [plan.posts.length, t.countPosts],
              [plan.comments.length, t.countComments],
              [plan.waiting.length, t.countWaiting(plan.people)],
              [plan.media.length, t.countMedia],
            ].map(([n, label]) => (
              <div key={String(label)} className="rounded-lg bg-surface-2 p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold text-foreground">{n}</dd>
              </div>
            ))}
          </dl>
          <Checkbox label={t.includeWaiting} description={t.includeWaitingHint} checked={waiting} disabled={busy} onChange={(e) => setWaiting(e.target.checked)} />
          {waiting && (
            <Checkbox label={t.placeUncertain} description={t.placeUncertainHint} checked={placeUncertain} disabled={busy} onChange={(e) => setPlaceUncertain(e.target.checked)} />
          )}
          <Checkbox label={t.acceptReplies} description={t.acceptRepliesHint} checked={acceptReplies} disabled={busy} onChange={(e) => setAcceptReplies(e.target.checked)} />
          {suggested > 0 && <Checkbox label={t.includeUnassigned(suggested)} checked={unassigned} disabled={busy} onChange={(e) => setUnassigned(e.target.checked)} />}
          {plan.unplaceable > 0 && <p className="text-sm text-muted-foreground">{t.unplaceable(plan.unplaceable)}</p>}
          {plan.posts.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.sample}</h3>
              {[...plan.posts].reverse().slice(0, 3).map((p) => (
                <div key={p.id} className="rounded-lg border border-border p-3 text-sm">
                  <div className="text-xs text-muted-foreground">
                    {formatFullDate(new Date(p.ts * 1000).toISOString(), locale)}
                    {p.media.length > 0 && ` · ${t.attachments(p.media.length)}`}
                  </div>
                  {p.text && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-foreground">{p.text}</p>}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {plan && (
        <Card className="space-y-3 p-4">
          <h2 className="text-sm font-semibold text-foreground">{t.step3}</h2>
          <Checkbox label={t.consent} checked={consent} disabled={busy} onChange={(e) => setConsent(e.target.checked)} />
          {problem && <Notice tone="destructive" role="alert">{problem}</Notice>}
          {mediaFailed > 0 && <Notice tone="warning" role="status">{t.mediaFailed(mediaFailed)}</Notice>}
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={!consent || busy || plan.posts.length + plan.comments.length + plan.waiting.length === 0} onClick={() => void move()}>
              {t.move}
            </Button>
            {busy && (
              <span role="status" className="text-sm text-muted-foreground">
                {phase.kind === "uploading" ? t.uploading(phase.n, phase.total) : phase.kind === "converting" ? t.converting : t.moving}
              </span>
            )}
          </div>
        </Card>
      )}
    </>
  );
}
