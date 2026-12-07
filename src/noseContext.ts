import { createContext, useContext } from "react";
import type { Batch } from "./types/domain";
import type { TerpeneSmellHint } from "./nose";

/** Every jar in the library, for the forms that hint at what your nose expects from a set of terpenes. */
export const NoseBatchesContext = createContext<Batch[]>([]);
export const useNoseBatches = () => useContext(NoseBatchesContext);

export const TerpeneSmellsContext = createContext<Map<string, TerpeneSmellHint[]> | null>(null);
export const useTerpeneSmells = () => useContext(TerpeneSmellsContext);
