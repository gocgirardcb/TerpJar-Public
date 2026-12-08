import batch from "./batch";
import common from "./common";
import views from "./views";
import parts from "./parts";
import domain from "./domain";
import server from "./server";
import app from "./app";
import review from "./review";
import strains from "./strains";
import settings from "./settings";
import dashboard from "./dashboard";

/** Every French string, merged. Later files win, so keep shared words in common.ts only. */
export const FR: Readonly<Record<string, string>> = {
  ...domain,
  ...batch,
  ...dashboard,
  ...settings,
  ...strains,
  ...review,
  ...app,
  ...server,
  ...parts,
  ...views,
  ...common,
};
