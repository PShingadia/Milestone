/* The parts of the existing app (plain scripts in js/, shared globals) that the new planner code uses. Declared here
   so the TypeScript is checked against them; they are defined in the files named. */

/* core.js */
declare function $(sel: string): HTMLElement;
declare function val(name: string): string;
declare function setRadio(name: string, value: string): void;
declare function ic(name: string): string;
declare function esc(s: unknown): string;
declare let start: {lat: number; lon: number} | null;
/* to.js */
declare let DEST: {lat: number; lon: number; name: string} | null;
/* plan.js */
declare function syncUI(): void;
declare function summary(): void;
declare function moreUi(): void;
declare function moreOpen(open: boolean): void;
/* stay.js */
declare let STAYWAY: unknown;
declare function stayFindUi(): void;
/* stops.js */
declare function wantedStops(): Array<{kind: string; where: string}>;
/* ai.js */
declare function aiApply(p: unknown): Promise<void>;
