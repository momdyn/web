
import * as d2FzbTpqcy1zdHJpbmc from './momdyn-kotlin.js-builtins.mjs';

const wasmJsTag = WebAssembly.JSTag;
const wasmTag = wasmJsTag ?? new WebAssembly.Tag({ parameters: ['externref'] });

// Placed here to give access to it from externals (js_code)
let wasmExports;

if (typeof process !== 'undefined' && process.release.name === 'node') {
    function doNotUseRequire() {
        throw new Error("Do not use top-level require. Prefer to use JS import or define your own require instead. Read more: https://kotl.in/r9txlt")
    }

    var require = new Proxy((function() {}), {
        apply(target, thisArg, argumentsList) {
            if (globalThis.require != null) {
                return globalThis.require.apply(thisArg, argumentsList);
            } else {
                doNotUseRequire();
            }
        },
        get(target, prop, receiver) {
            if (globalThis.require != null) {
                return Reflect.get(globalThis.require, prop);
            } else {
                doNotUseRequire();
            }
        },
    });
}

export function setWasmExports(exports) {
    wasmExports = exports;
}

const cachedJsObjects = new WeakMap();
function getCachedJsObject(ref, ifNotCached) {
    if (typeof ref !== 'object' && typeof ref !== 'function') return ifNotCached;
    const cached = cachedJsObjects.get(ref);
    if (cached !== void 0) return cached;
    cachedJsObjects.set(ref, ifNotCached);
    return ifNotCached;
}

const js_code = {
    'kotlin.createJsError' : (message, cause) => new Error(message, { cause }),
    'kotlin.wasm.internal.jsThrow' : wasmTag === wasmJsTag ? (e) => { throw e; } : () => {},
    'kotlin.wasm.internal.getJsEmptyString' : () => '',
    'kotlin.wasm.internal.externrefToString' : (ref) => String(ref),
    'kotlin.wasm.internal.externrefEquals' : (lhs, rhs) => lhs === rhs,
    'kotlin.wasm.internal.externrefHashCode' : 
    (() => {
    const dataView = new DataView(new ArrayBuffer(8));
    function numberHashCode(obj) {
        if ((obj | 0) === obj) {
            return obj | 0;
        } else {
            dataView.setFloat64(0, obj, true);
            return (dataView.getInt32(0, true) * 31 | 0) + dataView.getInt32(4, true) | 0;
        }
    }

    const hashCodes = new WeakMap();
    function getObjectHashCode(obj) {
        const res = hashCodes.get(obj);
        if (res === undefined) {
            const POW_2_32 = 4294967296;
            const hash = (Math.random() * POW_2_32) | 0;
            hashCodes.set(obj, hash);
            return hash;
        }
        return res;
    }

    function getStringHashCode(str) {
        var hash = 0;
        for (var i = 0; i < str.length; i++) {
            var code  = str.charCodeAt(i);
            hash  = (hash * 31 + code) | 0;
        }
        return hash;
    }

    return (obj) => {
        if (obj == null) {
            return 0;
        }
        switch (typeof obj) {
            case "object":
            case "function":
                return getObjectHashCode(obj);
            case "number":
                return numberHashCode(obj);
            case "boolean":
                return obj ? 1231 : 1237;
            default:
                return getStringHashCode(String(obj)); 
        }
    }
    })(),
    'kotlin.wasm.internal.isNullish' : (ref) => ref == null,
    'kotlin.wasm.internal.kotlinUIntToJsNumberUnsafe' : (x) => x >>> 0,
    'kotlin.wasm.internal.kotlinULongToJsBigIntUnsafe' : (x) => x & 0xFFFFFFFFFFFFFFFFn,
    'kotlin.wasm.internal.getCachedJsObject_$external_fun' : (p0, p1) => getCachedJsObject(p0, p1),
    'kotlin.wasm.internal.utoa32_$external_fun' : (p0) => String(p0),
    'kotlin.wasm.internal.utoa64_$external_fun' : (p0) => String(p0),
    'kotlin.wasm.internal.itoa32_$external_fun' : (p0) => String(p0),
    'kotlin.wasm.internal.itoa64_$external_fun' : (p0) => String(p0),
    'kotlin.js.stackPlaceHolder_js_code' : () => (''),
    'kotlin.js.message_$external_prop_getter' : (_this) => _this.message,
    'kotlin.js.name_$external_prop_setter' : (_this, v) => _this.name = v,
    'kotlin.js.kotlinException_$external_prop_getter' : (_this) => _this.kotlinException,
    'kotlin.js.kotlinException_$external_prop_setter' : (_this, v) => _this.kotlinException = v,
    'kotlin.js.JsError_$external_class_instanceof' : (x) => x instanceof Error,
    'kotlin.random.initialSeed' : () => ((Math.random() * Math.pow(2, 32)) | 0),
    'kotlin.wasm.internal.getJsClassName' : (jsKlass) => jsKlass.name,
    'kotlin.wasm.internal.instanceOf' : (ref, jsKlass) => ref instanceof jsKlass,
    'kotlin.wasm.internal.getConstructor' : (obj) => obj.constructor,
    'kotlin.time.tryGetPerformance' : () => typeof globalThis !== 'undefined' && typeof globalThis.performance !== 'undefined' ? globalThis.performance : null,
    'kotlin.time.getPerformanceNow' : (performance) => performance.now(),
    'kotlin.time.dateNow' : () => Date.now(),
    'com.badeyedea.momdyn.model.number' : (text) => Number(text),
    'com.badeyedea.momdyn.engine.connect' : (pyodide, source) => {
        const names = pyodide.globals.get('dict')();
        pyodide.runPython(source, { globals: names, filename: 'momdyn' });
        const f = {};
        for (const name of ['module', 'attribute', 'call', 'text', 'items', 'room', 'run', 'buffer', 'release', 'error']) f[name] = names.get(name);
        // The arrays of Python as JavaScript sees them. They are looked up again after Python has got more memory, which moves it, or has made a larger one.
        const views = {};
        const view = (name) => {
            if (views[name]) views[name].release();
            const proxy = f.buffer(name);
            views[name] = proxy.getBuffer('f64');
            proxy.destroy();
            return views[name].data;
        };
        let given = view('given'), made = view('made');
        return {
            module: (name) => f.module(name),
            attribute: (target, name) => f.attribute(target, name),
            call: (target, values, named) => f.call(target, values, named),
            text: (target) => f.text(target) ?? null,
            items: (target) => f.items(target) ?? null,
            makeRoom: (count) => {
                if (count > given.length && given.length > 0) { f.room(count); given = view('given'); }
                else if (given.length === 0) { given = view('given'); if (count > given.length) { f.room(count); given = view('given'); } }
            },
            give: (index, value) => { given[index] = value; },
            run: (target, count) => {
                const answer = f.run(target, count);
                if (answer > made.length || made.length === 0) made = view('made');
                return answer;
            },
            take: (index) => made[index],
            release: (numbers) => { f.release(numbers); },
            error: () => f.error(),
        };
    },
    'com.badeyedea.momdyn.engine.module_$external_fun' : (_this, p0) => _this.module(p0),
    'com.badeyedea.momdyn.engine.attribute_$external_fun' : (_this, p0, p1) => _this.attribute(p0, p1),
    'com.badeyedea.momdyn.engine.call_$external_fun' : (_this, p0, p1, p2) => _this.call(p0, p1, p2),
    'com.badeyedea.momdyn.engine.text_$external_fun' : (_this, p0) => _this.text(p0),
    'com.badeyedea.momdyn.engine.items_$external_fun' : (_this, p0) => _this.items(p0),
    'com.badeyedea.momdyn.engine.makeRoom_$external_fun' : (_this, p0) => _this.makeRoom(p0),
    'com.badeyedea.momdyn.engine.give_$external_fun' : (_this, p0, p1) => _this.give(p0, p1),
    'com.badeyedea.momdyn.engine.run_$external_fun' : (_this, p0, p1) => _this.run(p0, p1),
    'com.badeyedea.momdyn.engine.take_$external_fun' : (_this, p0) => _this.take(p0),
    'com.badeyedea.momdyn.engine.release_$external_fun' : (_this, p0) => _this.release(p0),
    'com.badeyedea.momdyn.engine.error_$external_fun' : (_this, ) => _this.error(),
    'com.badeyedea.momdyn.rules.__callJsClosure_((Double)->Unit)' : (f, p0) => f(p0),
    'com.badeyedea.momdyn.rules.length' : (array) => array.length,
    'com.badeyedea.momdyn.rules.at' : (array, index) => array[index],
    'com.badeyedea.momdyn.rules.array' : (size) => new Float64Array(size),
    'com.badeyedea.momdyn.rules.put' : (array, index, value) => { array[index] = value; },
    'com.badeyedea.momdyn.rules.result' : (info, times, states, sensors) => ({ info, times, states, sensors })
}

const StringConstantsProxy = new Proxy({}, {
  get(_, prop) { return prop; }
});

export { wasmTag as __TAG };

export const importObject = {
    js_code,
    intrinsics: {
        memory: new WebAssembly.Memory({ initial: 0 }),
        tag: wasmTag
    },
    "'": StringConstantsProxy,
    'wasm:js-string': d2FzbTpqcy1zdHJpbmc,
};
    