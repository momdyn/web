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
/** What a field is edited with */
export type FieldEditor =
    /** On or off: `True` or `False` */
    | { kind: 'switch' }
    /** A model can hold another value than those offered here, so show what it has too */
    | { kind: 'choices'; choices: string[] }
    /** One of `rules.bodyColors`. With `offersNone`, `None` comes before them, for the materials that the file of a mesh has: see `rules.hasOwnMaterials` */
    | { kind: 'color'; offersNone?: true }
    /**
     * One of the names that `rules.pickerNames(definition, of)` gives, or none. For `Symbol` a number can be typed as well. For `equates_to` it is
     * `Mechanism.speedChoices`, or an expression that is typed.
     */
    | { kind: 'names'; of: string }
    /** A number, or the name of a parameter or coordinate */
    | { kind: 'number' }
    | { kind: 'text' };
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
export type Arguments = Record<string, string | number | boolean | object | null>;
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
    /** What `pickerNames` gives for each of several pickers. The model is read only once, so this is much faster than one call for each. */
    allPickerNames(definition: Definition, pickers: { component: string; skipping?: number }[], options?: { keys?: Keys }): (string[] | null)[];
    rows(definition: Definition, form: string, keys?: Keys): Row[];
    forms(): Form[];
    /** The fields of the form for a new component, or null if there is no such form */
    newFormFields(component: string, rotationMethod?: string, meshFile?: string): Field[] | null;
    /**
     * Whether the file of a mesh (`mesh.asset`, or `mesh.filename` if there is none) has materials of its own, by its extension. They are shown if the body
     * has no color, or the color `None`. Any other body without a color is green.
     */
    hasOwnMaterials(asset?: string | null, filename?: string | null): boolean;
    /** The fields of the form for a component of the model, or null if it is not there */
    formFields(definition: Definition, component: string, name: string, keys?: Keys): Field[] | null;
    /** `values` is the text of each field, in the order of the form */
    formSections(component: string, values: Record<string, string>): Section[];
    help(component: string): string | null;
    /** What a person reads for an option of a field (`cg` is "Center of gravity"), also for an empty `point`; the option itself if it says enough */
    optionTitle(component: string, key: string, value: string): string;
    /** The colors that the form of a body offers. `hex` is as CSS has it: `#f44336` */
    bodyColors(): { name: string; hex: string }[];
    /** What the form of the settings offers. Any tolerance can be used, and these are the usual ones. */
    settingChoices(): { gravity_method: string[]; gravity_direction: string[]; integration_method: string[]; tol: number[] };
    /**
     * The numbers of a simulation as a CSV file, the same as in the other apps: `Time [sec],q(t),...`, the states, then the sensors. A value that is not
     * finite is `nan`, `inf`, or `-inf`. It needs no Python, so it can be called on the page with what a worker gave.
     */
    csv(simulation: Pick<Simulation, 'times' | 'states' | 'names'> & Partial<Pick<Simulation, 'sensors' | 'sensorNames'>>): string;
    schemaVersion(): number;
    /** Whether `Mechanism.update` can take a model from one definition to the other, without new equations. It needs no `usePyodide`. */
    keepsEquations(from: Definition, to: Definition): boolean;
    /** What is probably not meant in a model, in words for the user */
    warnings(definition: Definition): string[];
};

/** All the settings. `None` is no gravity, or no direction. */
export interface Settings {
    model_name: string; model_description: string;
    gravity_method: string; gravity_constant: number; gravity_direction: string;
    time_duration: number; simulation_rate: number; simplify_equations: boolean;
    integration_method: string; tol: number; approximate_size: number; playback_speed: number;
}

/** What became of a change, and the model after it. If it was refused, the model is as it was. */
export interface Change {
    applied: boolean;
    /** What was done: `Created revolute joint A`. Null if it was refused. */
    label: string | null;
    /** Why it was refused, in words for the user, or null */
    reason: string | null;
    /** The number of the change that made the model what it is now, for `Editor.refuse` */
    change: number;
    definition: string;
    /** Where each component was before this call, or -1 for a new one, also after an undo, a redo, a cancelled form, and `refuse` */
    order: number[];
    keys: Keys;
}

/**
 * A model that is being edited, with undo and redo. It needs no Python, and runs on the page. What the user does wrong is refused with a reason, and
 * only a mistake of the caller throws (`badRequest`), or a `definition` that cannot be read.
 *
 * `values` are those of `rules.create` and `rules.edit`, or the texts of the fields as they were typed: a number where a quantity goes becomes a
 * number, and `q(t)` becomes `q`, but `sin(t)` stays. For an edit, send only the fields that differ from what the form opened with, so that the others stay as they are
 * stored. When `parent` changes, send `point` too, also if it is empty, or it is left out. A name is the key of the component (`rules.rows` with `keys`).
 *
 * A mesh body (`body_mesh`) has its file and its measurements in `mesh` and `properties`, as objects or as the text that `rules.formFields` gives. They are
 * never shown: `rules.formSections` leaves them out, and of the ways to give the mass the one that `mass_source` does not choose. What an edit does not
 * say about them stays exactly as it was. Send `mass_source` with the fields of the mass, and the editor empties those of the other way.
 *
 * A form that changes the model as it is typed in is a session. Each call in it has the whole form, with the name that the component had when the
 * form opened, and is made to the model as it was then: what an earlier call did, and the later one does not say, is gone. When the form closes, all
 * of it is one change to undo. During a session undo and redo do nothing, and their labels are null.
 *
 * Nearly all that is wrong with a model is found here and refused at once, such as an expression that names something that is not there, and a point
 * without a vector: a new form can be refused until enough is filled in. A model that cannot be made can still be opened, and a change to it is made
 * if the model can be made after it.
 *
 * What only Python refuses is not known here. Make the change, and ask `Mechanism.check` in a worker, with the `definition` and `change`
 * that the call gave. If it throws, call `refuse` with that `change` and the message. Nothing needs to be called if it does not throw.
 * - If nothing was changed since, the model goes back to the one before, with its undo and redo as they were, so that the change is not in the
 *   history. An open session stays open, and what the form says is then not what the model is: show the reason, as for any change that is refused.
 *   The result has the `change` of the model that it went back to. If that one was never checked, because it was one of many while the user typed,
 *   check it now.
 * - If there were other changes since, the model stays as it is until the answer about the last one, and no undo leads to the refused one any more.
 *   Check the last one: earlier ones can be skipped.
 * - A form can be closed before the answer: `refuse` then keeps what was last good in it as the one change to undo, or nothing.
 * - A change that was cancelled, or taken back before, is no longer there, and the result is null.
 * The last 50 changes can be taken back, and the last 50 undone.
 */
export class Editor {
    constructor(definition: Definition);
    /** The model as it is now, as it is saved */
    readonly definition: string;
    /** The number of the change that made it, or that of the model that was opened */
    readonly change: number;
    /** The key of each component. The editor finds them itself, and they are always those of `definition`. */
    readonly keys: Keys;
    /** Whether a session is open */
    readonly isEditing: boolean;
    /** What undo would take back, or null if it can do nothing */
    readonly undoLabel: string | null;
    readonly redoLabel: string | null;
    /** The settings with the defaults of the library filled in */
    readonly settings: Settings;
    /** Opens another model, with nothing to undo */
    reset(definition: Definition): void;
    create(type: string, values: Arguments): Change;
    edit(type: string, name: string, values: Arguments): Change;
    delete(type: string, name: string): Change;
    /** A form opens. One that is open already goes on. */
    beginSession(): void;
    /** Without an open session these are `create` and `edit` */
    createInSession(type: string, values: Arguments): Change;
    editInSession(type: string, name: string, values: Arguments): Change;
    /** The form is done. The model stays as it is, and what the form did to it is one change to undo. */
    commitSession(): void;
    /** The form is cancelled, and the model goes back to what it was when it opened. Null if that is what it is. */
    cancelSession(): Change | null;
    /** Null if there is nothing to undo */
    undo(): Change | null;
    redo(): Change | null;
    /** Changes the settings that are given. Null or an empty text is the default. Only what differs from the defaults is written. */
    applySettings(values: Partial<Record<keyof Settings, string | number | boolean | null>>): Change;
    /** Takes back a change that Python cannot build: see above. `applied` is false, and `reason` starts with what could not be done. */
    refuse(change: number, reason: string): Change | null;
    /** Lets go of the model and its history. The editor cannot be used after it, but its properties can still be read. */
    close(): void;
}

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
    /** Makes the model, without its equations, and throws what is wrong if it cannot be made, or if an expression makes a simulation impossible */
    check(): void;
    /**
     * Goes on with this definition, with the equations as they are, if only its name, its description, or settings of the simulation and the display are
     * others, or whether equations are simplified. `simulate` and `script` then have the new ones. False if the equations are others: nothing has changed then, and it needs another `Mechanism`.
     */
    update(definition: Definition): boolean;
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
    /** One entry of the simplified `motion`, by its place in the list there. With a call for each, a worker can show each when it is there. */
    simplifiedMotion(part: 'points' | 'centers', row: number): Motion;
    /** What the form of a speed offers for `equates_to` */
    speedChoices(): string[];
    /** The model as a Python script that needs only sympy, scipy, and matplotlib */
    script(): string;
    /** `onProgress` is called after each block of steps, about ten times a second, with the part that is done, from 0 to 1. A worker can post it from there. */
    simulate(onProgress?: (part: number) => void): Simulation;
    /** Lets go of the model, and of what Python keeps for it */
    close(): void;
}
