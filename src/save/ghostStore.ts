import { GhostStore } from '../systems/Ghost';
import { createDefaultBackend } from './SaveBackend';

/** The game's ghost recordings (browser storage, kept apart from the main save). */
export const ghostStore = new GhostStore(createDefaultBackend());
