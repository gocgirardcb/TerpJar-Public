import { createContext, useContext } from "react";
import type { Batch } from "./types/domain";

/** Every jar in the library, for the forms that hint at what your nose expects from a set of terpenes. */
export const NoseBatchesContext = createContext<Batch[]>([]);
export const useNoseBatches = () => useContext(NoseBatchesContext);
