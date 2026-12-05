import { createContext, useContext } from "react";
import { type AnkiPlatform, phoneAnki } from "./phone.ts";

const AnkiContext = createContext<AnkiPlatform>(phoneAnki);

/// What reads and keeps an Anki package: the phone's own, or a test's.
export const AnkiProvider = AnkiContext.Provider;
export const useAnki = () => useContext(AnkiContext);
