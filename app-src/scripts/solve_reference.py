#!/usr/bin/env python3
"""Solves the example "Cart and Pendulum" without MOMDYN, to check what the engine gives for it.

Writes tests/cart-and-pendulum.reference.json, the coordinates at the times of the recording (scripts/record.mjs), from Lagrange's
equations and scipy at a tight tolerance:

    pip install sympy==1.14.0 scipy && python3 scripts/solve_reference.py

The model: a cart on a rail, held to a wall by a spring, with a rod and a bob that swing from it. The numbers are those of
src/examples/cart-and-pendulum.json.
"""
import json
import math
import pathlib

import numpy as np
import sympy as sp
from scipy.integrate import solve_ivp

LENGTH, ROD_RADIUS = 1.0, 0.03
BOX = (0.6, 0.3, 0.4)
VALUES = {"M": 25 * BOX[0] * BOX[1] * BOX[2], "m_r": 200 * math.pi * ROD_RADIUS**2 * LENGTH, "m": 1.0, "l": LENGTH, "g": 9.81, "k": 40.0}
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

folder = pathlib.Path(__file__).parent.parent
recording = json.loads((folder / "src/examples/cart-and-pendulum.recording.json").read_text(encoding="utf-8"))
times = np.array(recording["simulation"]["times"])  # those of the engine, to compare without interpolation
solution = solve_ivp(lambda _, s: [s[2], s[3], *(r(*s) for r in rates)], (0, times[-1]), INITIAL, "DOP853", times, rtol=1e-11, atol=1e-12)
drift = max(abs(energy(*s) - energy(*INITIAL)) for s in solution.y.T)
assert solution.success and drift < 1e-7, f"The energy is not constant: {drift}"

out = folder / "tests/cart-and-pendulum.reference.json"
out.write_text(json.dumps([[round(float(v), 9) for v in s[:2]] for s in solution.y.T]) + "\n", encoding="utf-8")
print(f"{out.name}: {len(times)} times, energy drift {drift:.1e} J")
