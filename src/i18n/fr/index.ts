import batch from "./batch";
import common from "./common";

/** Every French string, merged. Later files win, so keep shared words in common.ts only. */
export const FR: Readonly<Record<string, string>> = {
  ...batch,
  ...common,
};
