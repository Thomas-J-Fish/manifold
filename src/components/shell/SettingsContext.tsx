import { createContext, useContext } from 'react';

/* Whether the mode's settings are on show.
 *
 * In the app they always are, or are one keystroke away. A lesson hides them
 * until they are asked for, and the two benches keep half of theirs, the
 * palettes of parts, on the canvas side of the window where hiding the panel
 * does not reach. They ask here. */
const SettingsShown = createContext(true);

export const SettingsShownProvider = SettingsShown.Provider;

export const useSettingsShown = (): boolean => useContext(SettingsShown);
