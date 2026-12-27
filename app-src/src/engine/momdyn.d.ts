/** The JSON of a model, as it is saved, or the same as an object. In a result it is always text. */
export type Definition = string | object;

export type ErrorKind =
    | 'notFound' | 'invalidName' | 'invalidArguments'
    | 'notADefinition' | 'newerThanApp' | 'noMigration' | 'migrationFailed' | 'malformed'
    /** What is wrong with a model whose mechanics were asked for */
    | 'cannotBeMade' | 'cannotBeSimulated' | 'stopped'
    /** Python raised an exception, or was not given with `usePyodide` */
    | 'python'
    /** A mistake of the caller, and not of the user */
    | 'badRequest';

/** Why something was refused, with a message for the user */
export class MomdynError extends Error {
    readonly kind: ErrorKind;
    /** The schema of a model that is newer than the app */
    readonly schema: number | null;
}

/** A model after an edit. `order` says where each component was before it, or -1 for a new one. */
export interface Edited { definition: string; order: number[] }
export interface Row { name: string; summary: string }
export interface Form { form: string; type: string }
/** `text` is the value as Python writes it (`None` for none) */
export interface Field { key: string; kind: 'none' | 'integer' | 'decimal' | 'text'; text: string; editor: FieldEditor }
export interface Section {
    kind: 'main' | 'attachment' | 'origin' | 'center' | 'degreeOfFreedom';
    /** Which degree of freedom it is */
    index?: number;
    title: string | null;
    hasValues: boolean;
    isCollapsible: boolean;
    fields: { key: string; title: string }[];
}
export type Namespace = 'symbols' | 'frames' | 'points' | 'vectors' | 'bodies' | 'loads' | 'sensors';
/** The keys are those of the forms, with the way to a value that is inside another: `origin.x`, `dof.0.rate`. An empty value takes its default. */
export type Arguments = Record<string, string | number | boolean | null>;
/** The keys of the components, from `Mechanism.keys` */
export type Keys = (string | null)[];

/** They need no Python */
export const rules: {
    create(definition: Definition, type: string, values: Arguments): Edited;
    /** Only the values that change */
    edit(definition: Definition, index: number, values: Arguments): Edited;
    delete(definition: Definition, index: number): Edited;
    /** The definition in the current schema, in the form in which it is saved */
    migrate(definition: Definition): string;
    /** Why a name cannot be used, or null if it can */
    nameProblem(definition: Definition, name: string, namespace: Namespace, renaming?: string): string | null;
    /** The names that a picker offers, or null for `equates_to`: see `Mechanism.speedChoices` */
    pickerNames(definition: Definition, component: string, options?: { skipping?: number; keys?: Keys }): string[] | null;
    rows(definition: Definition, form: string, keys?: Keys): Row[];
    forms(): Form[];
    /** The fields of the form for a new component, or null if there is no such form */
    newFormFields(component: string, rotationMethod?: string): Field[] | null;
    /** The fields of the form for a component of the model, or null if it is not there */
    formFields(definition: Definition, component: string, name: string, keys?: Keys): Field[] | null;
    /** `values` is the text of each field, in the order of the form */
    formSections(component: string, values: Record<string, string>): Section[];
    help(component: string): string | null;
    bodyColors(): { name: string; hex: string }[];
    settingChoices(): Record<string, string[]>;
    schemaVersion(): number;
    /** What is probably not meant in a model, in words for the user */
    warnings(definition: Definition): string[];
};

/** Gives the engine the Python of Pyodide. It has to be started, on this thread, and sympy 1.14.0 has to be installed in it. */
export function usePyodide(pyodide: object): void;

/** An expression as sympy prints it, and with the unit vectors as they are shown */
export type Expression = [plain: string, pretty: string];
export interface Vector { vector: Expression; components: [Expression, Expression, Expression] }
export interface Motion { key: string; name: string; position: Vector; velocity: Vector; acceleration: Vector }
export interface State { name: string; symbol: string; equals: string | null; initial: number; description: string }
/** A symbol of the equations that is a number. `isOwned` is false for a parameter of the user's, and true for a number of a component, and for gravity. */
export interface Constant { name: string; value: number; description: string; isOwned: boolean }
/** The mass or an inertia of a body with a density: what it is made of, which has other constants in it */
export interface BodyConstant { name: string; value: number; description: string; body: string; expression: Expression }
export type ReportPart = 'points' | 'frames' | 'bodies' | 'loads';

export interface Simulation {
    times: Float64Array;
    /** The states at each time, one time after the other: state `j` at time `i` is `states[i * names.length + j]`. The coordinates come first. */
    states: Float64Array;
    /** The same for the sensors, by `sensorNames.length`. A value that is not a number is NaN. */
    sensors: Float64Array;
    /** The name of each state: `θ_A(t)` */
    names: string[];
    coordinateCount: number;
    sensorNames: string[];
    /** The kind of sensor that each column is from: `Position Sensor` */
    sensorTypes: string[];
}

/** The mechanics of one model, as it was opened: open another after an edit. All but the constructor and `constants` need `usePyodide`. */
export class Mechanism {
    constructor(definition: Definition);
    /** The key of each component: its name, or the one that it gets */
    readonly keys: string[];
    /** What is wrong with names that are given twice, in words for the user */
    readonly clashes: string[];
    /** Makes the model, without its equations, and throws what is wrong if it cannot be made */
    check(): void;
    /** Derives the equations of motion, which are kept. The functions that need them do it too. */
    solve(): void;
    /** What the diagram draws and how it moves, in the format of the mechanism library's `scene_description` */
    scene(): object;
    /** The report, or only some parts of it. The frames take longest. No equations are needed. */
    report(parts?: ReportPart[]): object;
    states(): { coordinates: State[]; speeds: State[] };
    /** An entry that sympy cannot simplify is null. Simplifying, which is the default, can take a minute; without it this is quick after `solve`. */
    equations(options?: { simplified?: boolean }): { kindiffdict: [string, string][]; mass_matrix: (Expression | null)[][]; forcing: (Expression | null)[][] };
    /**
     * One entry of the simplified `equations`, the same as there. With a call for each, an app can replace the entries of the quick equations one by one.
     * The forcing takes nearly all of the time, so take it last, or share it between workers. `column` is only for the mass matrix.
     */
    simplifiedEntry(part: 'mass_matrix' | 'forcing', row: number, column?: number): Expression | null;
    simplifiedEntry(part: 'kindiffdict', row: number): [string, string];
    /** What the symbols of the equations stand for, besides coordinates and speeds (see `states`), and those of `bodyConstants`. This needs no `usePyodide`. */
    constants(): Constant[];
    /** The masses and inertias that are made of a density and a size, such as `m_{Rod}`. No equations are needed. */
    bodyConstants(): BodyConstant[];
    /** Points and mass centers. No equations are needed. Simplifying is slow, and off by default. */
    motion(options?: { simplified?: boolean }): { points: Motion[]; centers: Motion[] };
    /** What the form of a speed offers for `equates_to` */
    speedChoices(): string[];
    /** The model as a Python script that needs only sympy, scipy, and matplotlib */
    script(): string;
    /** `onProgress` is called after each step that is tried, with the part that is done, from 0 to 1. A worker can post it from there. */
    simulate(onProgress?: (part: number) => void): Simulation;
    /** Lets go of the model, and of what Python keeps for it */
    close(): void;
}

/** What an input of a form is for (kind 'names': what `rules.pickerNames` gives for `of`) */
export type FieldEditor = { kind: 'switch' } | { kind: 'choices'; choices: string[] } | { kind: 'color' } | { kind: 'names'; of: string } | { kind: 'number' } | { kind: 'text' };

/** What became of a change. `definition` is the model as it is now. */
export interface Outcome { applied: boolean; label: string; reason: string | null; change: number; definition: string; order: number[]; keys: Keys }

/** The model that is edited, with its history. It needs no Python. */
export class Editor {
    constructor(definition: Definition);
    readonly definition: string;
    readonly change: number;
    readonly keys: Keys;
    readonly isEditing: boolean;
    readonly undoLabel: string | null;
    readonly redoLabel: string | null;
    readonly settings: Record<string, string | number | boolean | null>;
    reset(definition: Definition): void;
    close(): void;
    create(type: string, values: Arguments): Outcome;
    edit(type: string, name: string, values: Arguments): Outcome;
    delete(type: string, name: string): Outcome;
    beginSession(): void;
    createInSession(type: string, values: Arguments): Outcome;
    editInSession(type: string, name: string, values: Arguments): Outcome;
    commitSession(): void;
    cancelSession(): Outcome | null;
    undo(): Outcome | null;
    redo(): Outcome | null;
    applySettings(values: Arguments): Outcome;
    refuse(change: number, reason: string): Outcome | null;
}
