// Print the component help and the new-component form fields of the published web app as JSON, for gen_reference.py.
import { readdirSync } from 'node:fs';

const vendor = new URL('../app/vendor/', import.meta.url);
const folder = readdirSync(vendor).find((name) => name.startsWith('momdyn-'));
const { rules } = await import(new URL(`${folder}/momdyn.mjs`, vendor));
const out = { folder, components: {} };
for (const { form } of rules.forms()) {
  const fields = rules.newFormFields(form, form === 'Frame' ? 'Body' : undefined) ?? [];
  out.components[form] = { help: rules.help(form), fields: Object.fromEntries(fields.map((f) => [f.key, f.text])) };
}
console.log(JSON.stringify(out));
