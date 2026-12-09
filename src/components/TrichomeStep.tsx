import type { CSSProperties } from "react";
import type { TrichomeCheck, TrichomeRatio } from "../types/domain";
import { TRICHOME_COVERAGE, TRICHOME_HEADS, TRICHOME_HEAD_SIZES } from "../types/domain";
import { t } from "../i18n";

export const EMPTY_TRICHOMES: TrichomeCheck = { ratio: null, heads: "", coverage: "", head_size: "" };

/** Clear and amber are what you estimate; cloudy is whatever they leave. */
function ratioOf(clear: number, amber: number): TrichomeRatio {
  return { clear, cloudy: 100 - clear - amber, amber };
}

const PRESETS: [string, TrichomeRatio][] = [
  [t("Mostly clear"), ratioOf(70, 0)],
  [t("All cloudy"), ratioOf(0, 0)],
  [t("Some amber"), ratioOf(0, 20)],
  [t("Heavy amber"), ratioOf(0, 50)],
];

function sameRatio(a: TrichomeRatio | null, b: TrichomeRatio) {
  return a != null && a.clear === b.clear && a.amber === b.amber;
}

function ShareRow({
  tone,
  label,
  hint,
  value,
  onChange,
}: {
  tone: "clear" | "cloudy" | "amber";
  label: string;
  hint: string;
  value: number | null;
  /** Left out for the share that is worked out from the others. */
  onChange?: (v: number) => void;
}) {
  const shown = value ?? 0;
  return (
    <div className={`score-row tri-row ${value == null ? "is-unrated" : ""}`}>
      <span className="score-label">
        <span className="tri-name">
          <i className={`tri-dot tri-${tone}`} aria-hidden="true" />
          {label}
        </span>
        <small>{hint}</small>
      </span>
      {onChange ? (
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={shown}
          onChange={(e) => onChange(parseInt(e.target.value, 10))}
          className="score-range"
          style={{ "--fill": `${shown}%` } as CSSProperties}
          aria-label={label}
          aria-valuetext={`${shown}%`}
        />
      ) : (
        <span className="tri-rest" aria-hidden="true">
          <i style={{ width: `${shown}%` }} />
        </span>
      )}
      <span className={`score-val num ${value == null ? "is-unset" : "is-set"}`}>
        {value == null ? "—" : `${value}%`}
      </span>
    </div>
  );
}

function ChoiceRow<K extends string>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  options: readonly [K, string][];
  value: K | "";
  onChange: (v: K | "") => void;
}) {
  return (
    <div className="tri-choice">
      <span className="fld-label">
        {label} <small className="muted">{hint}</small>
      </span>
      <div className="segmented seg-fill" role="group" aria-label={label}>
        {options.map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            className={`segmented-btn ${value === key ? "active" : ""}`}
            onClick={() => onChange(value === key ? "" : key)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The trichome step of a batch review: the maturity split, then what shape the heads are in. */
export function TrichomeStep({
  value,
  onChange,
}: {
  value: TrichomeCheck;
  onChange: (next: TrichomeCheck) => void;
}) {
  const ratio = value.ratio;
  const setRatio = (next: TrichomeRatio | null) => onChange({ ...value, ratio: next });

  return (
    <div className="rv-tab-pane">
      <p className="fld-hint tri-intro">
        {t("A loupe or a macro photo helps. Skip anything you didn't look at.")}
      </p>

      <div className="tri-ratio">
        <div className="fld-head-row">
          <span className="fld-label">{t("Maturity · clear, cloudy, amber")}</span>
          {ratio && (
            <button type="button" className="linkish fld-act" onClick={() => setRatio(null)}>
              {t("Clear")}
            </button>
          )}
        </div>

        <div
          className={`tri-bar ${ratio ? "" : "is-empty"}`}
          role="img"
          aria-label={
            ratio
              ? [
                  t("{n}% clear", { n: ratio.clear }),
                  t("{n}% cloudy", { n: ratio.cloudy }),
                  t("{n}% amber", { n: ratio.amber }),
                ].join(", ")
              : t("Not checked")
          }
        >
          {ratio ? (
            (["clear", "cloudy", "amber"] as const).map(
              (k) => ratio[k] > 0 && <i key={k} className={`tri-${k}`} style={{ width: `${ratio[k]}%` }} />,
            )
          ) : (
            <span>{t("Not checked")}</span>
          )}
        </div>

        <div className="scorecard">
          <ShareRow
            tone="clear"
            label={t("Clear heads")}
            hint={t("glassy, not ripe yet")}
            value={ratio ? ratio.clear : null}
            onChange={(v) => setRatio(ratioOf(v, Math.min(ratio?.amber ?? 0, 100 - v)))}
          />
          <ShareRow
            tone="cloudy"
            label={t("Cloudy heads")}
            hint={t("milky · whatever is left")}
            value={ratio ? ratio.cloudy : null}
          />
          <ShareRow
            tone="amber"
            label={t("Amber heads")}
            hint={t("golden, past peak")}
            value={ratio ? ratio.amber : null}
            onChange={(v) => setRatio(ratioOf(Math.min(ratio?.clear ?? 0, 100 - v), v))}
          />
        </div>

        <div className="tri-presets">
          <span className="fld-hint">{t("Start from")}</span>
          <div className="chips">
            {PRESETS.map(([name, preset]) => (
              <button
                key={name}
                type="button"
                aria-pressed={sameRatio(ratio, preset)}
                className={`chip chip-xs ${sameRatio(ratio, preset) ? "selected" : ""}`}
                onClick={() => setRatio(sameRatio(ratio, preset) ? null : preset)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ChoiceRow
        label={t("Heads")}
        hint={t("still on their stalks?")}
        options={TRICHOME_HEADS}
        value={value.heads}
        onChange={(heads) => onChange({ ...value, heads })}
      />
      <ChoiceRow
        label={t("Coverage")}
        hint={t("how frosted the bud is")}
        options={TRICHOME_COVERAGE}
        value={value.coverage}
        onChange={(coverage) => onChange({ ...value, coverage })}
      />
      <ChoiceRow
        label={t("Head size")}
        hint={t("the resin gland on top of the stalk")}
        options={TRICHOME_HEAD_SIZES}
        value={value.head_size}
        onChange={(head_size) => onChange({ ...value, head_size })}
      />
    </div>
  );
}
