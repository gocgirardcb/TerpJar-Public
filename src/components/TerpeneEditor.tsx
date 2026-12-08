import { useState, type CSSProperties, type FormEvent } from "react";
import type { ClockFamilyRun, SaveTerpeneInput, TerpeneFamily, TerpeneLayout } from "../types/domain";
import {
  BUILTIN_TERPENE_INFO,
  CLOCK_TERPENES,
  COMMON_TERPENES,
  FLAVOR_TAGS,
  TERPENE_FAMILIES,
  TERPENE_INFO,
  arrangeClock,
  canonicalTerpeneName,
  clockHour,
  clockRuns,
  familyColor,
  familyLabel,
  isDefaultLayout,
  terpeneState,
} from "../types/domain";
import { t, tn, tx } from "../i18n";
import { Dialog, Field } from "./Dialog";
import { arcPath, hasOwnTerpColor, polar, terpColorVar } from "./TerpFingerprint";

interface TerpeneEditorProps {
  /** The terpene to edit, or null to add a new one. */
  name: string | null;
  /** How many of the user's strains list it. */
  strainCount: number;
  onClose: () => void;
  onSave: (input: SaveTerpeneInput) => Promise<void>;
  /** Resets a built-in to its original notes, or deletes one of the user's own. */
  onRemove: (name: string, custom: boolean) => Promise<void>;
  /** Saves the smell families and clock spokes; null puts the defaults back. */
  onSaveLayout: (layout: TerpeneLayout | null) => Promise<void>;
}

interface Draft {
  family: TerpeneFamily;
  aroma: string;
  taste: string;
  alsoIn: string;
  notes: string;
  aromaTags: string[];
  tasteTags: string[];
}

const TEXT_FIELDS = ["aroma", "taste", "alsoIn", "notes"] as const;
type TextField = (typeof TEXT_FIELDS)[number];
const TAG_FIELDS = ["aromaTags", "tasteTags"] as const;
type TagField = (typeof TAG_FIELDS)[number];

const FIELD_COPY: Record<TextField, { label: string; placeholder: string; max: number }> = {
  aroma: { label: t("Aroma"), placeholder: t("How it smells, in a phrase"), max: 160 },
  taste: { label: t("Taste"), placeholder: t("How it tends to taste"), max: 160 },
  alsoIn: { label: t("Also in"), placeholder: t("Other plants that have it"), max: 160 },
  notes: { label: t("About"), placeholder: t("Anything else worth remembering"), max: 400 },
};

const sameTags = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const same = (a: Draft, b: Draft) =>
  a.family === b.family &&
  TEXT_FIELDS.every((f) => a[f].trim() === b[f].trim()) &&
  TAG_FIELDS.every((f) => sameTags(a[f], b[f]));

/** Edit a terpene's reference notes and its place on the clock, or add a terpene the app doesn't know. */
export function TerpeneEditor({ name, strainCount, onClose, onSave, onRemove, onSaveLayout }: TerpeneEditorProps) {
  const state = name ? terpeneState(name) : "unknown";
  const builtin = state === "builtin" || state === "edited";
  // A terpene printed on a label that has no notes yet: its name is already in use, so it stays
  const fromLabel = Boolean(name) && state === "unknown";
  const base = name && builtin ? BUILTIN_TERPENE_INFO[name] : undefined;
  const original: Draft | undefined = base && { ...base, aromaTags: [...base.aromaTags], tasteTags: [...base.tasteTags] };
  const current = name ? TERPENE_INFO[name] : undefined;
  const onClock = Boolean(name) && CLOCK_TERPENES.includes(name!);

  const [start] = useState<Draft>(() => ({
    family: current?.family ?? TERPENE_FAMILIES[0].id,
    aroma: current?.aroma ?? "",
    taste: current?.taste ?? "",
    alsoIn: current?.alsoIn ?? "",
    notes: current?.notes ?? "",
    aromaTags: [...(current?.aromaTags ?? [])],
    tasteTags: [...(current?.tasteTags ?? [])],
  }));
  const [draft, setDraft] = useState<Draft>(start);
  const [newName, setNewName] = useState(name ?? "");
  // "": keeps its place · otherwise the terpene it trades places with
  const [swapWith, setSwapWith] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const typed = newName.trim();
  const finalName = builtin || fromLabel ? name! : typed ? typed[0].toUpperCase() + typed.slice(1) : "";
  // "beta-Pinene" is a spelling of Pinene, so it counts as a clash too
  const match = finalName ? canonicalTerpeneName(finalName) : "";
  const clash =
    !builtin && !fromLabel && match && COMMON_TERPENES.includes(match) && match !== name ? match : null;
  const changedFromOriginal = original ? !same(draft, original) : false;
  const renamed = Boolean(name) && !builtin && !fromLabel && finalName !== name;
  const dirty = !same(draft, start) || swapWith !== "" || (!builtin && !fromLabel && typed !== (name ?? ""));

  // The clock as it will be once this is saved
  const shownName = finalName || t("New terpene");
  const familyOf = (n: string) => (n === shownName ? draft.family : TERPENE_INFO[n]?.family);
  let nextClock = CLOCK_TERPENES.map((n) => (n === name ? shownName : n));
  if (swapWith) nextClock = nextClock.map((n) => (n === (onClock ? shownName : swapWith) ? (onClock ? swapWith : shownName) : n));
  nextClock = arrangeClock(nextClock, familyOf);
  const nextSpoke = nextClock.indexOf(shownName);
  const layoutChanged = Boolean(swapWith) || (renamed && onClock);

  const ownColour = hasOwnTerpColor(shownName);
  const colour = ownColour ? terpColorVar(shownName) : familyColor(draft.family);
  const swatch = { "--terp": colour } as CSSProperties;
  const offClock = COMMON_TERPENES.filter((n) => !CLOCK_TERPENES.includes(n) && n !== name).sort((a, b) =>
    a.localeCompare(b),
  );
  const tagWords = [...new Set([...FLAVOR_TAGS, ...draft.aromaTags, ...draft.tasteTags])];

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const toggleTag = (field: TagField, tag: string) =>
    setDraft((d) => ({ ...d, [field]: d[field].includes(tag) ? d[field].filter((x) => x !== tag) : [...d[field], tag] }));

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !finalName || clash) return;
    void run(async () => {
      // A built-in put back to its original wording needs no saved edit at all
      if (original && !changedFromOriginal) {
        if (state === "edited") await onRemove(name!, false);
      } else {
        const baseAroma = base?.aromaTags ?? [];
        const baseTaste = base?.tasteTags ?? [];
        await onSave({
          name: finalName,
          original_name: name && !fromLabel ? name : undefined,
          family: draft.family,
          aroma: draft.aroma.trim(),
          taste: draft.taste.trim(),
          also_in: draft.alsoIn.trim(),
          notes: draft.notes.trim(),
          aroma_tags: sameTags(draft.aromaTags, baseAroma) ? undefined : draft.aromaTags,
          taste_tags: sameTags(draft.tasteTags, baseTaste) ? undefined : draft.tasteTags,
        });
      }
      if (layoutChanged) {
        const layout = { families: TERPENE_FAMILIES.map((f) => ({ ...f })), clock: nextClock };
        await onSaveLayout(isDefaultLayout(layout) ? null : layout);
      }
    }, t("Couldn't save the terpene."));
  }

  function remove() {
    if (!name) return;
    const warning =
      strainCount > 0
        ? tn(
            strainCount,
            "Delete {name}? {n} of your strains list it. They keep it on their labels, but its notes here are gone.##one",
            "Delete {name}? {n} of your strains list it. They keep it on their labels, but its notes here are gone.",
            { name: t(name) },
          )
        : t("Delete {name}?", { name: t(name) });
    if (!window.confirm(warning)) return;
    void run(() => onRemove(name, true), t("Couldn't delete the terpene."));
  }

  const preview = (
    <div className="tedit-preview" style={swatch}>
      <span className="dlg-kicker">{t("Card preview")}</span>
      <div className="tcard-top">
        <i className="terp-dot" aria-hidden="true" />
        <b>{t(shownName)}</b>
      </div>
      <dl>
        <dt>{t("Aroma")}</dt>
        <dd>{t(draft.aroma.trim()) || "—"}</dd>
        <dt>{t("Taste")}</dt>
        <dd>{t(draft.taste.trim()) || "—"}</dd>
        <dt>{t("Also in")}</dt>
        <dd>{t(draft.alsoIn.trim()) || "—"}</dd>
      </dl>
      {draft.notes.trim() && <p className="tcard-about">{t(draft.notes.trim())}</p>}
      {(draft.aromaTags.length > 0 || draft.tasteTags.length > 0) && (
        <div className="tcard-chips">
          {draft.aromaTags.map((tag) => (
            <span key={`a-${tag}`}>{t(tag)}</span>
          ))}
          {draft.tasteTags.map((tag) => (
            <span key={`t-${tag}`} className="taste">
              {t(tag)}
            </span>
          ))}
        </div>
      )}
      <div className="tedit-clock">
        <span className="dlg-kicker">{t("On the clock")}</span>
        <MiniClock clock={nextClock} runs={clockRuns(nextClock, familyOf)} spoke={nextSpoke} family={draft.family} colour={colour} />
        <div className="tedit-where">
          <b>{t(familyLabel(draft.family))}</b> · {nextSpoke >= 0 ? clockHour(nextSpoke) : t("off the clock")}
        </div>
      </div>
      <p className="tedit-colour">
        {nextSpoke >= 0
          ? ownColour
            ? t("A clock spoke with its own colour. Its smell family decides which arc it sits in.")
            : t("A clock spoke drawn in {family}'s colour, in that family's arc.", { family: t(familyLabel(draft.family)) })
          : ownColour
            ? t("Off the clock. It keeps its own colour and is listed under {family}.", {
                family: t(familyLabel(draft.family)),
              })
            : t("Off the clock. It is drawn in {family}'s colour and listed under that family.", {
                family: t(familyLabel(draft.family)),
              })}
      </p>
    </div>
  );

  return (
    <Dialog
      size="lg"
      kicker={name && !fromLabel ? (builtin ? t("Built-in terpene") : t("Your terpene")) : t("New terpene")}
      title={
        name
          ? fromLabel
            ? t("Add notes for {name}", { name: t(name) })
            : t("Edit {name}", { name: t(name) })
          : t("Add a terpene")
      }
      subtitle={
        builtin
          ? t("Your wording replaces the app's everywhere this terpene is shown. You can put the original back at any time.")
          : t("Its notes show on the Terpenes page and wherever a jar lists it.")
      }
      aside={preview}
      onSubmit={submit}
      isDirty={() => dirty}
      onClose={onClose}
      footer={
        <>
          {error ? (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="dlg-foot-note">
              {state === "custom" && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={busy || onClock}
                  title={onClock ? t("It is a clock spoke: give its spoke to another terpene first.") : undefined}
                  onClick={remove}
                >
                  {t("Delete")}
                </button>
              )}
              {changedFromOriginal && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => set({ ...original! })}>
                  {t("Reset to original")}
                </button>
              )}
            </span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !finalName || Boolean(clash)}>
            {busy ? t("Saving…") : name && !fromLabel ? t("Save") : t("Add terpene")}
          </button>
        </>
      }
    >
      <div className="fgrid tedit-grid">
        <Field
          label={t("Name")}
          htmlFor="te-name"
          hint={builtin ? t("fixed, so lab labels keep matching") : fromLabel ? t("as printed on your labels") : undefined}
        >
          <input
            id="te-name"
            className="input"
            value={builtin || fromLabel ? t(name!) : newName}
            disabled={builtin || fromLabel}
            maxLength={40}
            autoComplete="off"
            placeholder={t("e.g. Sabinene")}
            onChange={(e) => setNewName(e.target.value)}
          />
          {clash && (
            <span className="tedit-was tedit-clash" role="alert">
              {clash.toLowerCase() === finalName.toLowerCase()
                ? t("{name} already exists: edit that one instead.", { name: t(clash) })
                : t("That is a spelling of {name}: edit that one instead.", { name: t(clash) })}
            </span>
          )}
        </Field>
        <Field
          label={t("Smell family")}
          htmlFor="te-family"
          hint={nextSpoke >= 0 ? t("its arc on the clock") : t("where it is listed")}
        >
          <select id="te-family" className="input" value={draft.family} onChange={(e) => set({ family: e.target.value })}>
            {TERPENE_FAMILIES.map((f) => (
              <option key={f.id} value={f.id}>
                {t(f.label)}
              </option>
            ))}
            {!TERPENE_FAMILIES.some((f) => f.id === draft.family) && <option value={draft.family}>{t("Other")}</option>}
          </select>
          {original && draft.family !== original.family && (
            <span className="tedit-was">
              {tx("Original: {value} · {undo}", {
                value: t(familyLabel(original.family)),
                undo: (
                  <button type="button" className="linkish" onClick={() => set({ family: original.family })}>
                    {t("put back")}
                  </button>
                ),
              })}
            </span>
          )}
        </Field>
        <Field wide label={t("Clock spoke")} htmlFor="te-spoke" hint={t("the clock always has twelve")}>
          <select id="te-spoke" className="input" value={swapWith} onChange={(e) => setSwapWith(e.target.value)}>
            <option value="">{onClock ? t("Keeps its spoke") : t("Off the clock")}</option>
            {(onClock ? offClock : CLOCK_TERPENES).map((n) => (
              <option key={n} value={n}>
                {onClock ? t("Give its spoke to {name}", { name: t(n) }) : t("Take {name}'s spoke", { name: t(n) })}
              </option>
            ))}
          </select>
          {swapWith && (
            <span className="tedit-was">
              {t("Every fingerprint in the app is redrawn with {on} on the clock and {off} off it.", {
                on: t(onClock ? swapWith : shownName),
                off: t(onClock ? shownName : swapWith),
              })}
            </span>
          )}
        </Field>
        {TEXT_FIELDS.map((f) => {
          const copy = FIELD_COPY[f];
          const props = {
            id: `te-${f}`,
            className: "input",
            value: draft[f],
            maxLength: copy.max,
            placeholder: copy.placeholder,
          };
          const tagField: TagField | null = f === "aroma" ? "aromaTags" : f === "taste" ? "tasteTags" : null;
          return (
            <Field key={f} wide label={copy.label} htmlFor={props.id} hint={f === "notes" ? t("optional") : undefined}>
              {f === "notes" ? (
                <textarea {...props} rows={3} onChange={(e) => set({ notes: e.target.value })} />
              ) : (
                <input {...props} autoComplete="off" onChange={(e) => set({ [f]: e.target.value })} />
              )}
              {original && draft[f].trim() !== original[f] && (
                <span className="tedit-was">
                  {tx("Original: {value} · {undo}", {
                    value: original[f] ? t(original[f]) : t("empty"),
                    undo: (
                      <button type="button" className="linkish" onClick={() => set({ [f]: original[f] })}>
                        {t("put back")}
                      </button>
                    ),
                  })}
                </span>
              )}
              {tagField && (
                <div className="tedit-tags" role="group" aria-label={f === "aroma" ? t("Aroma tags") : t("Taste tags")}>
                  {tagWords.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`chip ${draft[tagField].includes(tag) ? "selected" : ""}`}
                      aria-pressed={draft[tagField].includes(tag)}
                      onClick={() => toggleTag(tagField, tag)}
                    >
                      {t(tag)}
                    </button>
                  ))}
                  <span className="tedit-was">
                    {f === "aroma"
                      ? t("Tags are compared with the aroma notes on your jars.")
                      : t("Tags are compared with your tasting notes.")}
                    {original && !sameTags(draft[tagField], original[tagField]) && (
                      <>
                        {" "}
                        {tx("Original: {value} · {undo}", {
                          value: original[tagField].map((x) => t(x)).join(", ") || t("none##tags"),
                          undo: (
                            <button
                              type="button"
                              className="linkish"
                              onClick={() => set({ [tagField]: [...original[tagField]] })}
                            >
                              {t("put back")}
                            </button>
                          ),
                        })}
                      </>
                    )}
                  </span>
                </div>
              )}
            </Field>
          );
        })}
      </div>
    </Dialog>
  );
}

/** A small dial showing one terpene's spoke, or its family's arc when it is off the clock. */
function MiniClock({
  clock,
  runs,
  spoke,
  family,
  colour,
}: {
  clock: string[];
  runs: ClockFamilyRun[];
  /** The terpene's spoke, or -1 when it is off the clock. */
  spoke: number;
  family: TerpeneFamily;
  colour: string;
}) {
  const C = 85;
  const R1 = 62;
  const R0 = 14;
  return (
    <svg className="tedit-mini" viewBox="0 0 170 170" aria-hidden="true">
      <circle cx={C} cy={C} r={R1} fill="none" stroke="var(--line)" />
      {runs.map((r) => {
        const mine = spoke < 0 && r.id === family;
        return (
          <path
            key={r.from}
            d={arcPath(C, C, R1 + 6, r.from * 30 - 10, r.to * 30 + 10)}
            fill="none"
            stroke={r.color}
            strokeWidth={mine ? 7 : 3}
            opacity={spoke < 0 && !mine ? 0.35 : 1}
          />
        );
      })}
      {clock.map((n, i) => {
        const [x0, y0] = polar(C, C, i * 30, R0);
        const [x1, y1] = polar(C, C, i * 30, R1);
        const me = i === spoke;
        return (
          <line key={n} x1={x0} y1={y0} x2={x1} y2={y1} stroke={me ? colour : "var(--line)"} strokeWidth={me ? 6 : 1} />
        );
      })}
      <circle cx={C} cy={C} r={8} fill={colour} />
    </svg>
  );
}
