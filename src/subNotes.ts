import { createContext, useContext } from "react";

/** Saves a custom sub-note under an aroma family to the database, so it syncs and is backed up. */
export type SaveSubNote = (family: string, sub: string) => void;

export const SaveSubNoteContext = createContext<SaveSubNote>(() => {});
export const useSaveSubNote = () => useContext(SaveSubNoteContext);
