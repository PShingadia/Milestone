/* The parts of the app's plain scripts (js/, shared globals) that the TypeScript in src/ uses. Declared here so the
   TypeScript is checked against them; each is defined in the file named. */

/* core.js */
declare function $(sel: string): HTMLElement;
declare function val(name: string): string;
declare function setRadio(name: string, value: string): void;
declare function ic(name: string): string;
declare function esc(s: unknown): string;
declare function statusMsg(t: string, kind?: string, undo?: () => void): void;
declare function hav(a: {lat: number; lon: number}, b: {lat: number; lon: number}): number;
declare let start: {lat: number; lon: number; name?: string} | null;
/* stops.js */
declare function wantedStops(): Array<{kind: string; where: string}>;
declare function leaveDate(): Date;
/* to.js */
declare let DEST: {lat: number; lon: number; name: string} | null;
/* plan.js (PLANNING is declared in core.js, syncUI in form.js) */
declare let PLANNING: number | false;
declare function optSig(): string;
declare function render(d: unknown, fresh?: boolean, keep?: boolean): void;
declare function STAYWAYON(): boolean;
declare function syncUI(): void;
/* stay.js */
declare let STAYWAY: unknown;
