#!/usr/bin/env python3
"""Records src/examples/cart-and-pendulum.json: a small model of our own, solved with Lagrange's equations.

The page shows it before the engine has started. It is made without the engine, so it can also check the engine's results.

    pip install sympy==1.14.0 scipy && python3 scripts/record_example.py

The model: a cart on a rail, held to a wall by a spring, with a rod and a bob that swing from it.
"""
import json
import pathlib

import numpy as np
import sympy as sp
from scipy.integrate import solve_ivp

DURATION = 10.0
RATE = 60
WALL, LENGTH, ROD_RADIUS = -1.5, 1.0, 0.03
BOX = (0.6, 0.3, 0.4)
VALUES = {"M": 2.0, "m_r": 0.5, "m": 1.0, "l": LENGTH, "g": 9.81, "k": 40.0}
INITIAL = [0.4, 0.2, 0.0, 0.0]  # x, theta, and their rates; theta is zero when the rod is level

t = sp.Symbol("t")
M, m_r, m, l, g, k = sp.symbols("M m_r m l g k", positive=True)
x, theta = sp.Function("x")(t), sp.Function("theta")(t)


def height_and_speed(distance):
    px, py = x + distance * sp.cos(theta), distance * sp.sin(theta)
    return py, px.diff(t) ** 2 + py.diff(t) ** 2


y_rod, v_rod = height_and_speed(l / 2)
y_bob, v_bob = height_and_speed(l)
inertia = m_r * (3 * ROD_RADIUS**2 + l**2) / 12  # a solid cylinder, about its center
kinetic = (M * x.diff(t) ** 2 + m_r * v_rod + m * v_bob + inertia * theta.diff(t) ** 2) / 2
potential = g * (m_r * y_rod + m * y_bob) + k * x**2 / 2
L = kinetic - potential
q = [x, theta]
equations = [L.diff(c.diff(t)).diff(t) - L.diff(c) for c in q]
accelerations = sp.solve(equations, [c.diff(t, 2) for c in q], simplify=True)

states = sp.symbols("q0 q1 u0 u1")
in_states = {c.diff(t): u for c, u in zip(q, states[2:])}
constants = {sp.Symbol(name, positive=True): value for name, value in VALUES.items()}
numeric = lambda e: sp.lambdify(states, e.subs(in_states).subs(dict(zip(q, states))).subs(constants))
rates = [numeric(accelerations[c.diff(t, 2)]) for c in q]
energy = numeric(kinetic + potential)

times = np.linspace(0, DURATION, int(DURATION * RATE) + 1)
solution = solve_ivp(lambda _, s: [s[2], s[3], *(r(*s) for r in rates)], (0, DURATION), INITIAL, "DOP853", times, rtol=1e-11, atol=1e-12)
drift = max(abs(energy(*s) - energy(*INITIAL)) for s in solution.y.T)
assert solution.success and drift < 1e-7, f"The energy is not constant: {drift}"

first, second = {"c": 0, "q": [[0, 1]]}, {"c": 0, "q": [[1, 1]]}
term = lambda frame, *components: {"frame": frame, "components": list(components)}
scene = {
    "schema": 1,
    "coordinates": ["x(t)", "θ(t)"],
    "initial": INITIAL[:2],
    "frames": [{"key": "R", "parent": "inertial", "method": "Axis", "angle": second, "axis": [term("inertial", 0, 0, 1)]}],
    "points": [
        {"key": "wall", "parent": "origin", "offset": [term("inertial", WALL, 0, 0)]},
        {"key": "cart", "parent": "origin", "offset": [term("inertial", first, 0, 0)]},
        {"key": "bob", "parent": "cart", "offset": [term("R", LENGTH, 0, 0)]},
        {"key": "body:Rod", "parent": "cart", "offset": [term("R", LENGTH / 2, 0, 0)]},
    ],
    "vectors": [],
    "objects": [
        {"kind": "frame", "key": "Frame.inertial", "frame": "inertial", "point": None},
        {"kind": "frame", "key": "Frame.R", "frame": "R", "point": "bob"},
        {"kind": "point", "key": "Point.origin", "point": None},
        {"kind": "point", "key": "Point.wall", "point": "wall"},
        {"kind": "box", "key": "Rigid Body Box.Cart", "point": "cart", "frame": "inertial", "color": "Indigo",
         "length": BOX[0], "width": BOX[1], "height": BOX[2]},
        {"kind": "cylinder", "key": "Rigid Body Cylinder.Rod", "point": "body:Rod", "frame": "R", "color": "Blue Gray",
         "length": LENGTH, "radius": ROD_RADIUS},
        {"kind": "particle", "key": "Particle.Bob", "point": "bob", "color": "Pink"},
        {"kind": "spring", "key": "spring.Spring", "from": "wall", "to": "cart", "spring": True, "damper": False},
    ],
    "warnings": [],
}
recording = {
    "name": "Cart and Pendulum",
    "description": "A cart on a spring, with a pendulum that swings from it",
    "settings": {"approximate_size": 1.2, "gravity_direction": "-Y", "time_duration": DURATION},
    "scene": scene,
    "simulation": {
        "names": ["x(t)", "θ(t)", "x'(t)", "θ'(t)"],
        "coordinateCount": 2,
        "times": [round(float(v), 6) for v in times],
        "states": [[round(float(v), 6) for v in s] for s in solution.y.T],
    },
}
out = pathlib.Path(__file__).parent.parent / "src/examples/cart-and-pendulum.json"
out.write_text(json.dumps(recording, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"{out.name}: {len(times)} times, {out.stat().st_size} bytes, energy drift {drift:.1e} J")
