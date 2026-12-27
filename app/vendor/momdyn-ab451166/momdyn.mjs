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
    rows: (definition, form, keys) => ask('rows', { definition: text(definition), form, keys }).rows,
    forms: () => ask('forms').forms,
    newFormFields: (component, rotationMethod) => ask('formFields', { component, rotationMethod }).fields,
    formFields: (definition, component, name, keys) => ask('formFields', { definition: text(definition), component, name, keys }).fields,
    formSections: (component, values) => ask('formSections', { component, values }).sections,
    help: (component) => ask('help', { component }).text,
    schemaVersion: () => ask('schemaVersion').schemaVersion,
    warnings: (definition) => ask('warnings', { definition: text(definition) }).warnings,
};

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
    solve() { this.#ask('solve'); }
    scene() { return JSON.parse(this.#ask('scene').scene); }
    report(parts) { return JSON.parse(this.#ask('report', { parts }).report); }
    states() { return JSON.parse(this.#ask('states').states); }
    equations({ simplified = true } = {}) { return JSON.parse(this.#ask('equations', { simplified }).equations); }
    simplifiedEntry(part, row, column = 0) { return this.#ask('simplifiedEntry', { part, row, column }).entry; }
    constants() { return this.#ask('constants').constants; }
    bodyConstants() { return this.#ask('bodyConstants').constants; }
    motion({ simplified = false } = {}) { return JSON.parse(this.#ask('motion', { simplified }).motion); }
    speedChoices() { return this.#ask('speedChoices').names; }
    script() { return this.#ask('script').script; }
    simulate(onProgress) {
        const { info, times, states, sensors } = kotlin.simulate(this.#model, (part) => { onProgress?.(part); });
        return { times, states, sensors, ...answered(info) };
    }
    close() { this.#ask('close'); }
}
