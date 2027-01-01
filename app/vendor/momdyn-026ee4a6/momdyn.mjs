// The rules and the mechanics of a MOMDYN mechanism, for JavaScript. The types are in momdyn.d.mts. Use it in a web worker: every call is
// synchronous, and deriving the equations of a large model takes seconds. To cancel something, end the worker.
import * as kotlin from './momdyn-kotlin.mjs';

export class MomdynError extends Error {
    constructor({ kind, message, schema }) {
        super(message);
        this.name = 'MomdynError';
        this.kind = kind;
        this.schema = schema ?? null;
    }
}

function answered(text) {
    const answer = JSON.parse(text);
    if (answer.error) throw new MomdynError(answer.error);
    return answer;
}
const ask = (name, values = {}) => answered(kotlin.call(name, JSON.stringify(values)));
const text = (definition) => (typeof definition === 'string' ? definition : JSON.stringify(definition));

export const rules = {
    create: (definition, type, values) => ask('create', { definition: text(definition), type, arguments: values }),
    edit: (definition, index, values) => ask('edit', { definition: text(definition), index, arguments: values }),
    delete: (definition, index) => ask('delete', { definition: text(definition), index }),
    migrate: (definition) => ask('migrate', { definition: text(definition) }).definition,
    nameProblem: (definition, name, namespace, renaming) => ask('nameProblem', { definition: text(definition), name, namespace, renaming }).problem,
    pickerNames: (definition, component, { skipping, keys } = {}) => ask('pickerNames', { definition: text(definition), component, skipping, keys }).names,
    allPickerNames: (definition, pickers, { keys } = {}) => ask('allPickerNames', { definition: text(definition), pickers, keys }).names,
    rows: (definition, form, keys) => ask('rows', { definition: text(definition), form, keys }).rows,
    forms: () => ask('forms').forms,
    newFormFields: (component, rotationMethod, meshFile) => ask('formFields', { component, rotationMethod, meshFile }).fields,
    hasOwnMaterials: (asset, filename) => ask('hasOwnMaterials', { asset, filename }).hasOwnMaterials,
    formFields: (definition, component, name, keys) => ask('formFields', { definition: text(definition), component, name, keys }).fields,
    formSections: (component, values) => ask('formSections', { component, values }).sections,
    help: (component) => ask('help', { component }).text,
    optionTitle: (component, key, value) => ask('optionTitle', { component, key, value }).title,
    bodyColors: () => ask('bodyColors').colors,
    settingChoices: () => ask('settingChoices').choices,
    csv: ({ times, states, names, sensors = [], sensorNames = [] }) => {
        if (states.length !== times.length * names.length || sensors.length !== times.length * sensorNames.length) {
            throw new MomdynError({ kind: 'badRequest', message: 'The simulation has not a value for each name at each time' });
        }
        return kotlin.csv(JSON.stringify([...names, ...sensorNames]), names.length, times, states, sensors);
    },
    schemaVersion: () => ask('schemaVersion').schemaVersion,
    keepsEquations: (from, to) => ask('keepsEquations', { from: text(from), to: text(to) }).keepsEquations,
    warnings: (definition) => ask('warnings', { definition: text(definition) }).warnings,
};

export class Editor {
    #editor;
    #now;
    constructor(definition) {
        const { editor, ...now } = ask('editorOpen', { definition: text(definition) });
        this.#editor = editor;
        this.#now = now;
    }
    #ask(name, values = {}) {
        const { outcome, order, ...now } = ask(name, { editor: this.#editor, ...values });
        this.#now = now;
        const { definition, change, keys } = now;
        return { ...(outcome ?? { applied: false, label: null, reason: null }), change, definition, order, keys: [...keys] };
    }
    #orNull(result) { return result.label === null && result.reason === null ? null : result; }
    get definition() { return this.#now.definition; }
    get change() { return this.#now.change; }
    get keys() { return [...this.#now.keys]; }
    get isEditing() { return this.#now.isEditing; }
    get undoLabel() { return this.#now.undoLabel; }
    get redoLabel() { return this.#now.redoLabel; }
    get settings() { return { ...this.#now.settings }; }
    reset(definition) { this.#ask('editorReset', { definition: text(definition) }); }
    create(type, values) { return this.#ask('editorApply', { verb: 'create', type, arguments: values }); }
    edit(type, name, values) { return this.#ask('editorApply', { verb: 'edit', type, name, arguments: values }); }
    delete(type, name) { return this.#ask('editorApply', { verb: 'delete', type, name }); }
    beginSession() { this.#ask('editorBegin'); }
    createInSession(type, values) { return this.#ask('editorApplyInSession', { verb: 'create', type, arguments: values }); }
    editInSession(type, name, values) { return this.#ask('editorApplyInSession', { verb: 'edit', type, name, arguments: values }); }
    commitSession() { this.#ask('editorCommit'); }
    cancelSession() { return this.#orNull(this.#ask('editorCancel')); }
    undo() { return this.#orNull(this.#ask('editorUndo')); }
    redo() { return this.#orNull(this.#ask('editorRedo')); }
    applySettings(values) { return this.#ask('editorSettings', { arguments: values }); }
    refuse(change, reason) { return this.#orNull(this.#ask('editorRefuse', { change, reason })); }
    close() { ask('editorClose', { editor: this.#editor }); }
}

export function usePyodide(pyodide) { kotlin.usePyodide(pyodide); }

export class Mechanism {
    #model;
    constructor(definition) {
        const { model, keys, clashes } = ask('open', { definition: text(definition) });
        this.#model = model;
        this.keys = keys;
        this.clashes = clashes;
    }
    #ask(name, values = {}) { return ask(name, { model: this.#model, ...values }); }
    check() { this.#ask('check'); }
    update(definition) { return this.#ask('update', { definition: text(definition) }).isUpdated; }
    solve() { this.#ask('solve'); }
    scene() { return JSON.parse(this.#ask('scene').scene); }
    report(parts) { return JSON.parse(this.#ask('report', { parts }).report); }
    states() { return JSON.parse(this.#ask('states').states); }
    equations({ simplified = true } = {}) { return JSON.parse(this.#ask('equations', { simplified }).equations); }
    simplifiedEntry(part, row, column = 0) { return this.#ask('simplifiedEntry', { part, row, column }).entry; }
    constants() { return this.#ask('constants').constants; }
    bodyConstants() { return this.#ask('bodyConstants').constants; }
    motion({ simplified = false } = {}) { return JSON.parse(this.#ask('motion', { simplified }).motion); }
    simplifiedMotion(part, row) { return JSON.parse(this.#ask('simplifiedMotion', { part, row }).entry); }
    speedChoices() { return this.#ask('speedChoices').names; }
    script() { return this.#ask('script').script; }
    simulate(onProgress) {
        const { info, times, states, sensors } = kotlin.simulate(this.#model, (part) => { onProgress?.(part); });
        return { times, states, sensors, ...answered(info) };
    }
    close() { this.#ask('close'); }
}
