#!/usr/bin/env python3
"""Generate the docs reference pages (docs-src/<group>/<component>.rst) from the help text of the apps.

The text is the in-app component help of the shared MOMDYN library, and the names and defaults are those of its forms.
Both are read from the published web app (app/vendor/momdyn-<hash>) with Node, by scripts/reference_help.mjs.

Usage:
    python3 scripts/gen_reference.py

The component list and grouping mirror the app.
Output pages are committed, so building the site does not need Node for this step. Do not edit them by hand;
change scripts/reference_meta.py, or the help text in the library, and run this script again.
"""
import json
import pathlib
import re
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from reference_meta import M, NOUN, UNITS_NOTE, generic_desc, generic_unit  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "docs-src"

# group -> [(page title, create_* method)]   (same order as the app's menus)
GROUPS = {
    "classic": [
        ("Parameter", "create_param"), ("Generalized Coordinate", "create_coord"),
        ("Generalized Speed", "create_speed"), ("Frame", "create_frame"),
        ("Vector", "create_vector"), ("Point", "create_point"),
    ],
    "joints": [
        ("Rigid Translation", "create_rigid_translation"), ("Rigid Rotation", "create_rigid_rotation"),
        ("Prismatic", "create_prismatic_joint"), ("Revolute", "create_revolute_joint"),
        ("Universal", "create_universal_joint"), ("Spherical", "create_spherical_joint"),
        ("Planar", "create_planar_joint"), ("Free Motion", "create_free_motion_joint"),
        ("Cylindrical", "create_cylindrical_joint"), ("Fixed", "create_fixed_joint"),
    ],
    "bodies": [
        ("Particle", "create_particle"), ("Rigid Body Box", "create_body_box"),
        ("Rigid Body Cylinder", "create_body_cylinder"), ("Rigid Body Cone", "create_body_cone"),
        ("General Rigid Body", "create_general_rigid_body"), ("Rigid Body Mesh", "create_body_mesh"),
    ],
    "loads": [
        ("External Force", "create_external_force"), ("Actuated Force", "create_actuated_force"),
        ("External Moment", "create_external_moment"), ("Actuated Moment", "create_actuated_moment"),
        ("Translational Spring", "create_translational_spring_damper"),
        ("Rotational Spring", "create_rotational_spring_damper"),
    ],
    "sensors": [
        ("Position Sensor", "create_position_sensor"), ("Velocity Sensor", "create_velocity_sensor"),
        ("Accelerometer", "create_accelerometer"), ("DCM Sensor", "create_dcm_sensor"),
        ("Rate Gyro", "create_rate_gyro"),
    ],
}


def slug(title):
    return re.sub(r"[^a-z0-9]+", "_", title.lower()).strip("_")


def parse_help(doc):
    """Split a help text into rows {name: [type, text]}. Fields look like ':param str name: text' or ':param name: text'.
    The bullets under the degrees of freedom ('- initial, rate: text') become rows of their own, and a paragraph after
    them is added to the last one."""
    params, cur = {}, None
    for line in doc.split("\n"):
        m = re.match(r"^:(param|type|return|returns)\b([^:]*):\s*(.*)$", line)
        bullet = re.match(r"^- ([a-z, ]+): (.*)$", line)
        if m:
            cur = None
            if m.group(1) == "param":
                parts = m.group(2).split()
                cur = params[parts[-1]] = [" ".join(parts[:-1]), m.group(3).strip()]
            elif m.group(1) == "type" and m.group(2).strip() in params:
                params[m.group(2).strip()][0] = m.group(3).strip()
        elif bullet:
            cur = params[f"dof: {bullet.group(1)}"] = ["numeric", bullet.group(2).strip()]
        elif line.startswith("**"):
            cur = None
        elif cur is not None and line.strip():
            cur[1] += " " + line.strip()
    return params


def inline(text):
    """The notes are written with `code` and [text](page.html) markers; convert them to reStructuredText."""
    out, pos = [], 0
    for m in re.finditer(r"`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)", text):
        out.append(text[pos:m.start()].replace("_", "\\_").replace("*", "\\*"))
        out.append(f"``{m.group(1)}``" if m.group(1) else f"`{m.group(2)} <{m.group(3)}>`__")
        pos = m.end()
    out.append(text[pos:].replace("_", "\\_").replace("*", "\\*"))
    res = "".join(out)
    return re.sub(r"^TODO:", "**TODO:**", res)


def default_of(name, fields):
    if name in fields:
        return fields[name] or "''"
    for prefix in ("origin.", "center.", "dof."):
        if name.split(":")[0] + "." == prefix:
            return "0"
    return "—"


def param_rows(title, doc_params, fields, meta):
    for extra in ("color",):   # in the forms, but not in the help text
        if extra in fields and extra not in doc_params:
            doc_params[extra] = ["str", meta.get("color_text") or generic_desc(extra)]
    rows, todo = [], []
    for name, (typ, text) in doc_params.items():
        default = default_of(name, fields)
        if not typ:
            typ = "numeric" if re.fullmatch(r"-?[\d.]+", default) else "str"
        if not text:
            todo.append(f"{title}.{name}: description")
            text = "TODO"
        unit = meta["units"].get(name) or generic_unit(name) or "—"
        rows.append(f"   {name} | {typ} | {default} | {unit} | {text}")
    return rows, todo


def title_tag(group, title):
    noun = NOUN[group]
    if group == "joints" and noun.lower() not in title.lower():
        title = f"{title} {noun}"
    if title == "Rate Gyro":
        title = "Rate Gyro Sensor"
    return f"{title} \u2013 Multibody Dynamics Reference | MOMDYN"


def render(group, title, method, component):
    meta = M[method]
    rows, todo = param_rows(title, parse_help(component["help"]), component["fields"], meta)
    if len(meta["desc"]) < 120 or len(meta["desc"]) > 155:
        print(f"WARNING: {method} description is {len(meta['desc'])} characters")
    out = [".. GENERATED by scripts/gen_reference.py from the help text of the app and scripts/reference_meta.py. Do not edit by hand.", "",
           ".. seo::", f"   :title: {title_tag(group, title)}", f"   :description: {meta['desc']}", "   :type: techarticle", "",
           title, "=" * len(title), "", meta["definition"], ""]
    if meta["figure"]:
        out += [f".. image:: ../{meta['figure']}", "   :width: 400", f"   :alt: {meta['figure_alt']}", ""]
    else:
        out += [f".. diagram:: {meta['figure_alt']}", ""]
    out += ["Parameters", "----------", "", UNITS_NOTE, "", ".. params::", ""] + rows + [""]
    if meta["equations"]:
        out += ["Equations", "---------", ""]
        for caption, tex in meta["equations"]:
            out += [inline(caption), "", ".. math::", "", f"   {tex}", ""]
    out += ["Sign conventions & notes", "------------------------", ""]
    out += [f"* {inline(n)}" for n in meta["notes"]] + [""]
    out += ["Related", "-------", ""]
    for target, label in meta["related"]:
        same = target.split("/")[0] == group
        href = f"{target.split('/')[1]}.html" if same else f"../{target}.html"
        out.append(f"* `{label} <{href}>`__")
    return "\n".join(out).rstrip() + "\n", todo


def main():
    run = subprocess.run(["node", str(ROOT / "scripts" / "reference_help.mjs")], capture_output=True, text=True, check=True)
    data = json.loads(run.stdout.strip().splitlines()[-1])
    n, todos = 0, []
    for group, items in GROUPS.items():
        (OUT / group).mkdir(parents=True, exist_ok=True)
        index = (OUT / f"{group}.rst").read_text() if (OUT / f"{group}.rst").exists() else ""
        for title, method in items:
            component = data["components"].get(title)
            if component is None or method not in M:
                print(f"WARNING: {title} missing in the app or in reference_meta.py, page skipped"); continue
            text, todo = render(group, title, method, component)
            (OUT / group / f"{slug(title)}.rst").write_text(text)
            todos += todo
            n += 1
            if f"{group}/{slug(title)}" not in index:
                print(f"WARNING: docs-src/{group}.rst does not list {group}/{slug(title)} in its toctree")
    (OUT / "_todo_report.txt").write_text("\n".join(todos) + "\n")
    print(f"Generated {n} reference pages from app/vendor/{data['folder']}; {len(todos)} table cells marked TODO")


if __name__ == "__main__":
    main()
