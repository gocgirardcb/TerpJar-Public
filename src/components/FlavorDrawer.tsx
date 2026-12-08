import { useMemo, useState, type CSSProperties } from "react";
import type { TerpeneEntry } from "../types/domain";
import {
  CUSTOM_SUB_NOTES,
  aromaFamilyColorVar,
  flavorFamilies,
  groupTags,
  parseTagSelection,
  serializeTagSelection,
} from "../types/domain";
import { hintFamilies, terpeneSmells } from "../nose";
import { useNoseBatches, useTerpeneSmells } from "../noseContext";
import { useSaveSubNote } from "../subNotes";
import { t } from "../i18n";

interface FlavorDrawerProps {
  selected: string[];
  onChange: (next: string[]) => void;
  /** Lab terpenes on this jar, used to place subtle personal hint dots on matching families. */
  terpenes?: TerpeneEntry[];
  /** Starts pre-selected families folded as compact pills until clicked (for Quick Check-in). */
  smartFoldInitial?: boolean;
  emptyHint?: string;
}

/**
 * Option B · Stacked Family Drawer (All Active Open).
 * Every selected parent family opens its own sub-note row directly underneath,
 * with inline custom sub-notes and optional pre-filled folding for quick check-ins.
 */
export function FlavorDrawer({
  selected,
  onChange,
  terpenes = [],
  smartFoldInitial = false,
  emptyHint = t("Pick any family above to open its specific sub-notes (leaving sub-notes blank keeps the broad tag)."),
}: FlavorDrawerProps) {
  const noseBatches = useNoseBatches();
  const ctxSmells = useTerpeneSmells();
  const saveSubNote = useSaveSubNote();
  const sel = useMemo(() => parseTagSelection(selected), [selected]);
  const smells = useMemo(() => ctxSmells ?? terpeneSmells(noseBatches), [ctxSmells, noseBatches]);
  const hints = useMemo(() => hintFamilies(smells, terpenes), [smells, terpenes]);
  const baseFamilies = flavorFamilies();
  const families = useMemo(() => {
    const knownNames = new Set(baseFamilies.map((f) => f.name));
    const legacy = Object.keys(sel)
      .filter((k) => !knownNames.has(k))
      .map((name) => ({
        name,
        short: name,
        colorVar: "var(--terp-other)",
        subs: [] as readonly string[],
      }));
    return legacy.length > 0 ? [...baseFamilies, ...legacy] : baseFamilies;
  }, [baseFamilies, sel]);

  // Custom sub-notes live in the database; ones added in this dialog show at once while the save lands
  const [addedSubs, setAddedSubs] = useState<Record<string, string[]>>({});
  const [draftInputs, setDraftInputs] = useState<Record<string, string>>({});
  const [folded, setFolded] = useState<Set<string>>(() =>
    smartFoldInitial ? new Set(Object.keys(parseTagSelection(selected))) : new Set(),
  );

  function commit(nextSel: Record<string, string[]>) {
    onChange(serializeTagSelection(nextSel));
  }

  function toggleFamily(fam: string) {
    const next = { ...sel };
    if (fam in next) {
      delete next[fam];
      if (folded.has(fam)) {
        const nf = new Set(folded);
        nf.delete(fam);
        setFolded(nf);
      }
    } else {
      next[fam] = [];
      if (folded.has(fam)) {
        const nf = new Set(folded);
        nf.delete(fam);
        setFolded(nf);
      }
    }
    commit(next);
  }

  function removeFamily(fam: string) {
    const next = { ...sel };
    delete next[fam];
    if (folded.has(fam)) {
      const nf = new Set(folded);
      nf.delete(fam);
      setFolded(nf);
    }
    commit(next);
  }

  function unfoldFamily(fam: string) {
    const nf = new Set(folded);
    nf.delete(fam);
    setFolded(nf);
  }

  function toggleSub(fam: string, sub: string) {
    const current = sel[fam] ?? [];
    const nextSubs = current.includes(sub) ? current.filter((s) => s !== sub) : [...current, sub];
    commit({ ...sel, [fam]: nextSubs });
  }

  function addCustom(fam: string) {
    const raw = (draftInputs[fam] ?? "").replace(/:/g, "").trim();
    if (!raw) {
      if (draftInputs[fam]) setDraftInputs((prev) => ({ ...prev, [fam]: "" }));
      return;
    }
    const nice = raw.charAt(0).toUpperCase() + raw.slice(1);
    const known = [...(families.find((f) => f.name === fam)?.subs ?? []), ...(CUSTOM_SUB_NOTES[fam] ?? [])];
    const canonical = known.find((s) => s.toLowerCase() === nice.toLowerCase()) ?? nice;
    if (!known.some((s) => s.toLowerCase() === canonical.toLowerCase())) {
      setAddedSubs((prev) => ({ ...prev, [fam]: [...(prev[fam] ?? []), canonical] }));
      saveSubNote(fam, canonical);
    }
    const current = sel[fam] ?? [];
    const nextSubs = current.some((s) => s.toLowerCase() === canonical.toLowerCase()) ? current : [...current, canonical];
    setDraftInputs((prev) => ({ ...prev, [fam]: "" }));
    commit({ ...sel, [fam]: nextSubs });
  }

  const openFamilies = families.filter((f) => f.name in sel && (!smartFoldInitial || !folded.has(f.name)));
  const hasAnySelected = Object.keys(sel).length > 0;

  return (
    <div className="flavor-picker">
      <div className="chips">
        {families.map((f) => {
          const on = f.name in sel;
          const isFolded = on && smartFoldInitial && folded.has(f.name);
          const subs = sel[f.name] ?? [];
          const showDot = hints.has(f.name);

          if (isFolded) {
            const subPreview = subs.length > 0 ? ` · ${subs.map((s) => t(s)).join(", ")}` : "";
            return (
              <span key={f.name} className="chip selected-amber chip-folded">
                <button
                  type="button"
                  className="chip-folded-main"
                  title={t("Click to edit {family} sub-notes", { family: t(f.name) })}
                  onClick={() => unfoldFamily(f.name)}
                >
                  {showDot && (
                    <i
                      className="terp-dot"
                      aria-hidden="true"
                      style={{ "--terp": f.colorVar } as CSSProperties}
                    />
                  )}
                  <span>{t(f.name)}</span>
                  <span className="chip-sub-preview">{subPreview} ▾</span>
                </button>
                <button
                  type="button"
                  className="chip-inline-x"
                  aria-label={t("Remove {name}", { name: t(f.name) })}
                  onClick={() => removeFamily(f.name)}
                >
                  ×
                </button>
              </span>
            );
          }

          return (
            <button
              key={f.name}
              type="button"
              aria-pressed={on}
              className={`chip ${on ? "selected-amber" : ""}`}
              onClick={() => toggleFamily(f.name)}
            >
              {showDot && (
                <i
                  className="terp-dot"
                  aria-hidden="true"
                  title={t("Your nose ties this to the terpenes on this jar")}
                  style={{ "--terp": f.colorVar } as CSSProperties}
                />
              )}
              <span>{t(f.name)}</span>
              {on && subs.length > 0 && <span className="chip-cnt num">{subs.length}</span>}
            </button>
          );
        })}
      </div>

      {openFamilies.length > 0 ? (
        <div className="flavor-drawer">
          {openFamilies.map((f) => {
            const picked = sel[f.name] ?? [];
            const savedCustom = [
              ...new Set([...(CUSTOM_SUB_NOTES[f.name] ?? []), ...(addedSubs[f.name] ?? [])]),
            ].filter((c) => !f.subs.includes(c));
            const extraPicked = picked.filter(
              (p) => !f.subs.includes(p) && !savedCustom.includes(p),
            );
            const allSubs = [...f.subs, ...savedCustom, ...extraPicked];
            return (
              <div
                key={f.name}
                className="flavor-row"
                style={{ "--terp": f.colorVar } as CSSProperties}
              >
                <div className="flavor-row-fam">
                  <i className="terp-dot" aria-hidden="true" />
                  <span>{t(f.name)}</span>
                  <small className="num">{picked.length > 0 ? picked.length : t("broad")}</small>
                </div>
                <div className="flavor-row-subs">
                  {allSubs.map((sub) => {
                    const subOn = picked.includes(sub);
                    return (
                      <button
                        key={sub}
                        type="button"
                        aria-pressed={subOn}
                        className={`chip chip-sub ${subOn ? "selected" : ""}`}
                        onClick={() => toggleSub(f.name, sub)}
                      >
                        {t(sub)}
                      </button>
                    );
                  })}
                  <input
                    type="text"
                    className="sub-custom-in"
                    maxLength={26}
                    placeholder={t("+ custom…")}
                    aria-label={t("Add custom note under {family}", { family: t(f.name) })}
                    value={draftInputs[f.name] ?? ""}
                    onChange={(e) =>
                      setDraftInputs((prev) => ({ ...prev, [f.name]: e.target.value }))
                    }
                    onBlur={() => {
                      if ((draftInputs[f.name] ?? "").trim()) addCustom(f.name);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
                        e.preventDefault();
                        e.stopPropagation();
                        addCustom(f.name);
                      }
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="flavor-rm"
                  aria-label={t("Remove {name}", { name: t(f.name) })}
                  title={t("Remove {name}", { name: t(f.name) })}
                  onClick={() => removeFamily(f.name)}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        !hasAnySelected && emptyHint && <div className="flavor-empty">{emptyHint}</div>
      )}
    </div>
  );
}

/** Renders Option B tags grouped by parent family with a coloured left border: "Sweet · Pastry, Candy". */
export function GroupedTagPills({ tags }: { tags: readonly string[] }) {
  const groups = useMemo(() => groupTags(tags), [tags]);
  if (groups.length === 0) return null;
  return (
    <span className="tn-tags">
      {groups.map((g) => (
        <span
          key={g.family}
          className="tn-grp"
          style={{ "--terp": aromaFamilyColorVar(g.family) } as CSSProperties}
        >
          <b>{t(g.family)}</b>
          {g.subs.length > 0 && <span>· {g.subs.map((s) => t(s)).join(", ")}</span>}
        </span>
      ))}
    </span>
  );
}
