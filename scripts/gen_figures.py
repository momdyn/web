#!/usr/bin/env python3
"""Draw the figures for the "Principles of dynamics" docs pages as SVG: docs-src/img/principles/*.svg

    python3 scripts/gen_figures.py        # needs numpy and scipy for the figures that plot a simulation

The figures have a transparent background and follow the reader's light or dark setting, like the site. Label markup:
"I_{xx}" is a subscript, "*v*" is an upright bold vector, anything else is italic math unless plain=True.
"""
import math
import re
from pathlib import Path

import numpy as np
from scipy.integrate import solve_ivp

OUT = Path(__file__).resolve().parent.parent / "docs-src/img/principles"
CSS = """
svg{--bg:#fff;--ink:#000;--mut:#5c5c63;--line:#c6c6cc;--soft:#f2f2f7;--r:#c2410c;--g:#15803d;--b:#2962ff;--a:#5856d6}
@media (prefers-color-scheme:dark){svg{--bg:#000;--ink:#fff;--mut:#a3a3ab;--line:#48484d;--soft:#1c1c1e;--r:#e0651f;--g:#1fa34a;--b:#4a86ff;--a:#8583ff}}
text{font:italic 20px "STIX Two Text","Times New Roman",Times,serif;paint-order:stroke;stroke:var(--bg);stroke-width:5px;stroke-linejoin:round}
.p{font:500 16px -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,Roboto,Arial,sans-serif}
.t{font:400 14px -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,Roboto,Arial,sans-serif}
.v{font-style:normal;font-weight:700}
"""


class Fig:
    def __init__(self, name, w, h, title):
        self.name, self.w, self.h, self.title, self.e = name, w, h, title, []

    def add(self, s):
        self.e.append(s)

    def line(self, a, b, c="ink", w=2, dash=None):
        self.path(f"M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}", c, w, dash)

    def path(self, d, c="ink", w=2, dash=None, fill="none", op=1):
        f = fill if fill == "none" else f"var(--{fill})"
        s = "none" if c is None else f"var(--{c})"
        self.add(f'<path d="{d}" fill="{f}" stroke="{s}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"'
                 + (f' stroke-dasharray="{dash}"' if dash else "") + (f' opacity="{op}"' if op != 1 else "") + "/>")

    def head(self, tip, ang, c, s=11):
        p = [(tip[0] - s * math.cos(ang + k), tip[1] - s * math.sin(ang + k)) for k in (0.42, -0.42)]
        self.path(f"M{tip[0]:.1f} {tip[1]:.1f}L{p[0][0]:.1f} {p[0][1]:.1f}L{p[1][0]:.1f} {p[1][1]:.1f}Z", c, 1, fill=c)

    def arrow(self, a, b, c="ink", w=2.6, dash=None):
        ang, n = math.atan2(b[1] - a[1], b[0] - a[0]), math.hypot(b[0] - a[0], b[1] - a[1])
        self.line(a, (b[0] - 8 * math.cos(ang), b[1] - 8 * math.sin(ang)) if n > 12 else a, c, w, dash)
        self.head(b, ang, c)

    def dim(self, a, b):
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        self.line(a, b, "mut", 1.3)
        self.head(b, ang, "mut", 8)
        self.head(a, ang + math.pi, "mut", 8)

    def arc(self, o, r, d0, d1, c="ink", w=2, arrow=True):
        """Arc between two angles in degrees, counterclockwise positive as in the text (y up)."""
        p = [(o[0] + r * math.cos(math.radians(d)), o[1] - r * math.sin(math.radians(d))) for d in np.linspace(d0, d1, 40)]
        self.poly(p[:-3] if arrow else p, c, w)
        if arrow:
            self.head(p[-1], math.atan2(p[-1][1] - p[-6][1], p[-1][0] - p[-6][0]), c, 9)

    def poly(self, pts, c="ink", w=2, dash=None, fill="none", close=False, op=1):
        self.path("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + ("Z" if close else ""), c, w, dash, fill, op)

    def dot(self, p, r=5, c="ink"):
        self.add(f'<circle cx="{p[0]:.1f}" cy="{p[1]:.1f}" r="{r}" fill="var(--{c})" stroke="var(--bg)" stroke-width="2"/>')

    def ring(self, p, r, c="ink", fill="bg", w=2):
        self.add(f'<circle cx="{p[0]:.1f}" cy="{p[1]:.1f}" r="{r}" fill="var(--{fill})" stroke="var(--{c})" stroke-width="{w}"/>')

    def cg(self, p, r=9):
        self.ring(p, r)
        x, y = p
        self.path(f"M{x} {y}V{y-r}A{r} {r} 0 0 1 {x+r} {y}ZM{x} {y}V{y+r}A{r} {r} 0 0 1 {x-r} {y}Z", None, 0, fill="ink")

    def rect(self, x, y, w, h, c="ink", fill="soft", r=0, sw=2):
        self.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r}" fill="var(--{fill})" stroke="var(--{c})" stroke-width="{sw}"/>')

    def text(self, p, s, c="ink", anchor="middle", plain=False, small=False):
        cls = ' class="t"' if small else ' class="p"' if plain else ""
        out, i = "", 0
        for m in re.finditer(r"_\{([^}]*)\}|\*([^*]+)\*", s):
            out += s[i:m.start()]
            out += f'<tspan dy="5" font-size="70%">{m[1]}</tspan><tspan dy="-5">&#8203;</tspan>' if m[1] else f'<tspan class="v">{m[2]}</tspan>'
            i = m.end()
        self.add(f'<text x="{p[0]:.1f}" y="{p[1]:.1f}" fill="var(--{c})" text-anchor="{anchor}"{cls}>{out + s[i:]}</text>')

    def ground(self, a, b, side=1):
        """Hatched fixed surface from a to b, hatching on one side."""
        self.line(a, b, "ink", 2.5)
        n = math.hypot(b[0] - a[0], b[1] - a[1])
        u = ((b[0] - a[0]) / n, (b[1] - a[1]) / n)
        for k in np.arange(6, n + 1, 12):
            q = (a[0] + u[0] * k, a[1] + u[1] * k)
            self.line(q, (q[0] - 9 * u[0] - 9 * side * u[1], q[1] - 9 * u[1] + 9 * side * u[0]), "mut", 1.3)

    def spring(self, a, b, n=7, amp=11):
        L = b[0] - a[0]
        x0, x1 = a[0] + 0.15 * L, b[0] - 0.15 * L
        pts = [a, (x0, a[1])] + [(x0 + (k + .5) * (x1 - x0) / (2 * n), a[1] + (amp if k % 2 else -amp)) for k in range(2 * n)] + [(x1, a[1]), b]
        self.poly(pts)

    def damper(self, a, b):
        m, y = (a[0] + b[0]) / 2, a[1]
        self.line(a, (m - 18, y)); self.poly([(m + 18, y - 13), (m - 18, y - 13), (m - 18, y + 13), (m + 18, y + 13)])
        self.line((m + 4, y - 9), (m + 4, y + 9), "ink", 3); self.line((m + 4, y), b)

    def save(self):
        t = self.title.replace("&", "&amp;")
        (OUT / f"{self.name}.svg").write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" role="img">'
            f"<title>{t}</title><style>{CSS}</style>\n" + "\n".join(self.e) + "\n</svg>\n")


def polar(o, r, deg):
    return o[0] + r * math.cos(math.radians(deg)), o[1] - r * math.sin(math.radians(deg))


# ---------- 3D helper: orthographic view with z up ----------
VIEW = (math.radians(35), math.radians(22))


def proj(p, o, s, view=VIEW):
    az, el = view
    x, y, z = p
    u = -x * math.sin(az) + y * math.cos(az)
    v = z * math.cos(el) - (x * math.cos(az) + y * math.sin(az)) * math.sin(el)
    return o[0] + s * u, o[1] - s * v


def rot(axis, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


# ---------- charts ----------
class Axes:
    def __init__(self, f, box, xlim, ylim, xticks, yticks, xlabel="", ylabel=""):
        self.f, self.box, self.xlim, self.ylim = f, box, xlim, ylim
        x, y, w, h = box
        for v in yticks:
            f.line((x, self.y(v)), (x + w, self.y(v)), "line", 1)
            f.text((x - 8, self.y(v) + 5), f"{v:g}".replace("-", "\u2212"), "mut", "end", small=True)
        for v in xticks:
            f.text((self.x(v), y + h + 20), f"{v:g}", "mut", small=True)
        if xlabel: f.text((x + w / 2, y + h + 42), xlabel, "mut", small=True)
        if ylabel: f.text((x - 8, y - 14), ylabel, "mut", "start", small=True)

    def x(self, v): return self.box[0] + (v - self.xlim[0]) / (self.xlim[1] - self.xlim[0]) * self.box[2]
    def y(self, v): return self.box[1] + (1 - (v - self.ylim[0]) / (self.ylim[1] - self.ylim[0])) * self.box[3]
    def plot(self, t, v, c, dash=None): self.f.poly([(self.x(a), self.y(b)) for a, b in zip(t, v)], c, 2, dash)

    def key(self, x, y, items):
        for c, label, dash in items:
            self.f.line((x, y - 5), (x + 22, y - 5), c, 2.5, dash)
            self.f.text((x + 29, y), label, "ink", "start", small=True)
            x += 29 + 7.6 * len(re.sub(r"[_{}*]", "", label)) + 22


# ================= figures =================
def coordinates():
    f = Fig("generalized-coordinates", 600, 330, "The same pendulum described by two dependent coordinates x and y, or by one generalized coordinate theta")
    for k, o in enumerate(((135, 60), (430, 60))):
        f.ground((o[0] + 45, o[1]), (o[0] - 45, o[1]))
        p = polar(o, 170, -58)
        f.line(o, p, "ink", 3)
        if k == 0:
            f.line((o[0], p[1]), p, "r", 1.8, "5 5"); f.line(o, (o[0], p[1]), "g", 1.8, "5 5")
            f.text(((o[0] + p[0]) / 2, p[1] + 25), "x", "r"); f.text((o[0] - 15, (o[1] + p[1]) / 2 + 5), "y", "g")
            f.text(((o[0] + p[0]) / 2 + 20, (o[1] + p[1]) / 2 - 8), "l")
        else:
            f.line(o, (o[0], p[1] + 10), "mut", 1.5, "5 5"); f.arc(o, 78, -90, -58, "a")
            f.text((o[0] + 26, o[1] + 105), "θ", "a"); f.text(((o[0] + p[0]) / 2 + 20, (o[1] + p[1]) / 2 - 8), "l")
        f.ring(o, 5); f.ring(p, 14, "ink", "soft", 2.5)
    f.text((160, 276), "2 coordinates, 1 constraint", plain=True); f.text((160, 303), "x² + y² = l²")
    f.text((455, 276), "1 generalized coordinate", plain=True); f.text((455, 303), "x = l sin θ,  y = l cos θ")
    f.save()


def frames():
    f = Fig("rotated-frame", 600, 350, "A vector r resolved in the fixed frame N and in the frame E, which is rotated by theta")
    o, th, L = (190, 290), 28, 235
    f.arrow(o, polar(o, L, 0), "mut"); f.arrow(o, polar(o, L, 90), "mut")
    f.arrow(o, polar(o, L, th), "a"); f.arrow(o, polar(o, L, th + 90), "a")
    P = polar(o, 220, 58)
    for d, c in ((0, "mut"), (th, "a")):
        n = 220 * math.cos(math.radians(58 - d))
        f.line(P, polar(o, n, d), c, 1.4, "4 5")
    f.arrow(o, P, "ink", 3.2); f.arc(o, 105, 0, th, "ink", 1.8); f.arc(o, 105, 90, 90 + th, "ink", 1.8)
    f.text(polar((o[0] + 2, o[1] + 6), 128, 13), "θ"); f.text(polar((o[0], o[1] + 4), 127, 104), "θ")
    f.text((P[0] + 14, P[1] - 8), "*r*")
    f.text((o[0] + L + 18, o[1] + 6), "*n*_{x}", "mut", "start"); f.text((o[0] + 22, o[1] - L + 2), "*n*_{y}", "mut")
    q = polar(o, L, th); f.text((q[0] + 10, q[1] + 2), "*e*_{x}", "a", "start")
    q = polar(o, L, th + 90); f.text((q[0] - 18, q[1] + 2), "*e*_{y}", "a"); f.dot(o)
    f.text((598, 44), "*e*_{x} = cos θ *n*_{x} + sin θ *n*_{y}", anchor="end"); f.text((598, 76), "*e*_{y} = −sin θ *n*_{x} + cos θ *n*_{y}", anchor="end")
    f.save()


def euler():
    f = Fig("euler-zyx", 640, 300, "The ZYX rotation sequence: psi about z, then theta about the new y, then phi about the new x")
    view = (math.radians(78), math.radians(24))
    R, names = np.eye(3), ("x", "y", "z")
    for k, (ax, deg, sym) in enumerate((("z", 40, "ψ"), ("y", 30, "θ"), ("x", 40, "φ"))):
        o, s, new = (106 + 214 * k, 158), 88, R @ rot(ax, deg)
        i = names.index(ax)
        for j in range(3):
            if j == i: continue
            f.arrow(o, proj(R[:, j], o, s, view), "line", 2)
            sweep = [proj(R @ rot(ax, deg * q) @ np.eye(3)[:, j], o, s * .72, view) for q in np.linspace(0, 1, 24)]
            f.poly(sweep[:-2], "ink", 1.6)
            f.head(sweep[-1], math.atan2(sweep[-1][1] - sweep[-4][1], sweep[-1][0] - sweep[-4][0]), "ink", 8)
        for j, c in enumerate("rgb"):
            tip = proj(new[:, j], o, s, view); f.arrow(o, tip, c, 3)
            n = math.hypot(tip[0] - o[0], tip[1] - o[1]) or 1
            f.text((tip[0] + 15 * (tip[0] - o[0]) / n, tip[1] + 13 * (tip[1] - o[1]) / n + 6), names[j] + "\u2032" * (k + 1), c)
        f.dot(o, 4)
        f.text((o[0], 278), f"{k + 1}. {sym} about {ax}" + "\u2032" * k, plain=True)
        R = new
    f.save()


def transport():
    f = Fig("relative-velocity", 600, 370, "Velocity of a slider on a rotating arm: the relative velocity along the arm plus omega cross r, and the four acceleration terms")
    o, th = (75, 285), 32
    d = lambda p, r, a: polar(p, r, a)
    f.path("M%.1f %.1fL%.1f %.1f" % (*o, *d(o, 330, th)), "line", 12)
    f.line(o, d(o, 330, th), "ink", 1.5); P = d(o, 215, th)
    f.arrow(o, (o[0] + 95, o[1]), "mut", 2); f.text((o[0] + 108, o[1] + 6), "*n*_{x}", "mut", "start")
    f.arc(o, 58, 0, th, "a", 1.8); f.text(d((o[0], o[1] + 6), 76, 16), "θ", "a")
    f.arc(o, 34, 80, 200, "a"); f.text((o[0] - 24, o[1] - 42), "ω", "a")
    f.text(((o[0] + P[0]) / 2 - 8, (o[1] + P[1]) / 2 - 16), "r")
    a, b = d(P, 78, th), d(P, 125, th + 90)
    c = (a[0] + b[0] - P[0], a[1] + b[1] - P[1])
    f.line(a, c, "mut", 1.3, "4 5"); f.line(b, c, "mut", 1.3, "4 5")
    f.arrow(P, a, "g", 3); f.arrow(P, b, "b", 3); f.arrow(P, c, "ink", 3.4); f.ring(P, 11, "ink", "soft", 2.5); f.ring(o, 7)
    f.text((a[0] + 2, a[1] + 28), "ṙ *e*_{r}", "g", "start"); f.text((b[0] - 10, b[1] - 8), "rω *e*_{θ}", "b", "end"); f.text((c[0] + 12, c[1] + 2), "*v*", "ink", "start")
    x = 372
    f.text((x, 230), "Acceleration of the slider", anchor="start", plain=True)
    for k, (m, w) in enumerate((("r̈ *e*_{r}", "relative"), ("−rω² *e*_{r}", "centripetal"), ("rα *e*_{θ}", "tangential"), ("2ṙω *e*_{θ}", "Coriolis"))):
        y = 262 + 28 * k
        f.text((x, y), m, anchor="start"); f.text((x + 105, y), w, "mut", "start", plain=True)
    f.save()


def inertia():
    f = Fig("inertia", 640, 330, "Principal axes of a box through its center of gravity, and the parallel axis theorem for a rod pivoted at its end")
    o, s = (165, 165), 100
    l, w, h = 1.7, .9, .55
    V = lambda i, j, k: proj((i * l / 2, j * w / 2, k * h / 2), o, s)
    for face in (((1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)), ((-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1)), ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1))):
        f.poly([V(*p) for p in face], "ink", 2, fill="soft", close=True)
    for j, (c, n) in enumerate((("r", 1.75), ("g", 1.15), ("b", 1.0))):
        e = np.eye(3)[j]; half = (l, w, h)[j] / 2
        f.line(o, proj(e * half, o, s), c, 1.6, "3 4"); tip = proj(e * n, o, s); f.arrow(proj(e * half, o, s), tip, c)
        f.text((tip[0] + (-14, 16, 18)[j], tip[1] + (16, 14, 4)[j]), "xyz"[j], c)
    f.cg(o, 8)
    m = lambda a, b: ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    q = m(V(1, 1, -1), V(-1, 1, -1)); f.text((q[0] + 8, q[1] + 24), "l")
    q = m(V(1, 1, -1), V(1, -1, -1)); f.text((q[0] - 4, q[1] + 24), "w"); q = m(V(1, -1, 1), V(1, -1, -1)); f.text((q[0] - 13, q[1] + 6), "h")
    f.text((165, 318), "I_{xx} = m (w² + h²) / 12")
    # rod
    y, x0, x1 = 150, 385, 605
    f.rect(x0, y - 9, x1 - x0, 18, r=9); c = ((x0 + x1) / 2, y); a = (x0 + 9, y)
    f.line((a[0], y - 62), (a[0], y + 62), "r", 1.6, "6 4"); f.line((c[0], y - 62), (c[0], y + 62), "a", 1.6, "6 4")
    f.ring(a, 5); f.cg(c); f.text((a[0], y - 72), "I_{O}", "r"); f.text((c[0], y - 72), "I_{G}", "a")
    f.dim((a[0], y + 48), (c[0], y + 48)); f.text(((a[0] + c[0]) / 2, y + 40), "d")
    f.text((495, 260), "I_{O} = I_{G} + m d²"); f.text((495, 290), "m l² / 12 + m (l/2)² = m l² / 3")
    f.save()


def spring_mass():
    f = Fig("spring-mass-damper", 600, 300, "A mass on a spring and damper, and its free body diagram")
    f.ground((40, 175), (40, 55), -1); f.ground((40, 175), (290, 175), 1)
    f.rect(190, 75, 78, 86, r=4); f.spring((40, 95), (190, 95)); f.damper((40, 141), (190, 141))
    f.text((112, 73), "k"); f.text((90, 168), "c", anchor="end"); f.text((229, 125), "m")
    for x in (209, 249): f.ring((x, 168), 6)
    f.line((229, 72), (229, 40), "mut", 1.3); f.arrow((229, 48), (280, 48), "a"); f.text((290, 53), "x", "a", "start")
    f.text((165, 225), "Model", plain=True)
    x, y = 440, 110
    f.rect(x - 39, y - 43, 78, 86, r=4)
    f.arrow((x - 39, y - 20), (x - 104, y - 20), "r", 3); f.arrow((x - 39, y + 22), (x - 104, y + 22), "r", 3)
    f.text((x - 74, y - 32), "k x", "r"); f.text((x - 74, y + 48), "c ẋ", "r")
    f.arrow((x + 39, y), (x + 106, y), "b", 3); f.text((x + 78, y - 12), "F(t)", "b")
    f.arrow((x + 12, y), (x + 12, y + 82), "g", 3); f.text((x + 24, y + 78), "m g", "g", "start"); f.arrow((x - 14, y + 100), (x - 14, y + 45), "g", 3); f.text((x - 24, y + 92), "N", "g", "end")
    f.text((x, 248), "Free body diagram", plain=True)
    f.text((300, 288), "m ẍ + c ẋ + k x = F(t)")
    f.save()


def newton_euler():
    f = Fig("free-body-kinetic", 640, 350, "A uniform rod pendulum: the free body diagram equals the kinetic diagram")
    th = -52
    for k, o in enumerate(((120, 80), (420, 80))):
        e = polar(o, 200, th); g = polar(o, 100, th)
        f.path("M%.1f %.1fL%.1f %.1f" % (*o, *e), "ink", 22); f.path("M%.1f %.1fL%.1f %.1f" % (*o, *e), "soft", 18)
        if k == 0:
            f.arrow(o, (o[0] - 72, o[1]), "r", 3); f.arrow(o, (o[0], o[1] - 58), "r", 3)
            f.text((o[0] - 62, o[1] - 12), "O_{x}", "r"); f.text((o[0] + 14, o[1] - 44), "O_{y}", "r", "start")
            f.arrow(g, (g[0], g[1] + 88), "g", 3); f.text((g[0] - 12, g[1] + 84), "m g", "g", "end")
            f.line(o, (o[0], o[1] + 118), "mut", 1.4, "5 5"); f.arc(o, 66, -90, th, "a", 1.8); f.text((o[0] + 20, o[1] + 92), "θ", "a")
        else:
            t = polar(g, 92, th + 90); n = polar(g, 62, th + 180)
            f.arrow(g, t, "b", 3); f.arrow(g, n, "b", 3)
            f.text((t[0] + 8, t[1] - 4), "m (l/2) α", "b", "start"); f.text((n[0] - 32, n[1] + 24), "m (l/2) ω²", "b", "end")
            f.arc(g, 40, -120, 20, "b", 2.4); f.text((g[0] + 46, g[1] + 32), "I_{G} α", "b", "start")
        f.ring(o, 6) if k == 0 else f.dot(o, 4, "mut"); f.cg(g)
    f.text((318, 175), "="); f.text((180, 312), "Free body diagram", plain=True); f.text((480, 312), "Kinetic diagram", plain=True)
    f.text((320, 342), "ΣM_{O}:   −m g (l/2) sin θ = (I_{G} + m l²/4) α")
    f.save()


def kane():
    f = Fig("partial-velocities", 640, 390, "Partial velocities of the second mass of a double pendulum, one for each generalized speed")
    for k, o in enumerate(((60, 60), (365, 60))):
        f.ground((o[0] + 34, o[1]), (o[0] - 34, o[1]))
        a = polar(o, 135, -62); b = polar(a, 125, -28)
        if k == 0:
            f.line(o, b, "mut", 1.4, "5 5"); rad = math.degrees(math.atan2(o[1] - b[1], b[0] - o[0]))
            v = polar(b, .44 * math.hypot(b[0] - o[0], b[1] - o[1]), rad + 90); f.arrow(b, v, "b", 3.2); f.arc(o, 40, -95, -30, "a"); f.text((o[0] + 54, o[1] + 36), "ω_{A}", "a", "start")
            f.text((v[0] - 4, v[1] - 10), "*v*_{A}", "b", "end")
        else:
            v = polar(b, .44 * 125, 62); f.arrow(b, v, "b", 3.2); f.arc(a, 38, -70, 20, "a"); f.text((a[0] + 42, a[1] - 18), "ω_{B}", "a", "start")
            f.text((v[0] - 14, v[1] + 2), "*v*_{B}", "b", "end")
        f.line(o, a, "ink", 3); f.line(a, b, "ink", 3); f.ring(o, 5); f.ring(a, 10, "ink", "soft"); f.ring(b, 10, "ink", "soft")
        f.text((b[0] + 4, b[1] + 32), "P", "ink")
        f.text((o[0] + 95, 312), ("ω_{A} = 1, ω_{B} = 0: both links turn", "ω_{A} = 0, ω_{B} = 1: only link B turns")[k], plain=True)
    f.text((320, 352), "*v*_{P} = *v*_{A} ω_{A} + *v*_{B} ω_{B}"); f.text((320, 382), "F_{r} = Σ *F* · *v*_{r},   F_{r} + F_{r}∗ = 0")
    f.save()


def pipeline():
    f = Fig("pipeline", 640, 250, "From the model to the plots: components, kinematics, Kane's method, matrix form, integration")
    B = [("Components", "joints, bodies, loads"), ("Kinematics", "r, v, ω of every body"), ("Kane’s method", "F_{r} + F_{r}∗ = 0"),
         ("Matrix form", "M(q) ṡ = F(q, s, t)"), ("Integration", "RKF45, tol 0.001"), ("Results", "diagram, plots, CSV")]
    for k, (a, b) in enumerate(B):
        col = k % 3 if k < 3 else 2 - k % 3
        x, y = 8 + 218 * col, 28 + 122 * (k // 3)
        f.rect(x, y, 188, 78, "a", "soft", 14, 1.8)
        f.add('<g style="--bg:var(--soft)">'); f.text((x + 94, y + 32), a, plain=True); f.text((x + 94, y + 59), b, "mut", small=k in (0, 1, 4, 5)); f.add("</g>")
    for x0, x1, y in ((197, 224, 67), (415, 442, 67), (443, 416, 189), (225, 198, 189)): f.arrow((x0, y), (x1, y), "ink", 2.2)
    f.arrow((538, 107), (538, 148), "ink", 2.2)
    f.save()


def damping():
    f = Fig("damping-ratio", 600, 340, "Free response of a mass-spring-damper for three damping ratios")
    ax = Axes(f, (46, 44, 440, 230), (0, 20), (-1, 1), (0, 5, 10, 15, 20), (-1, -.5, 0, .5, 1), "Natural frequency × time, ω_{n}t (rad)".replace("_{n}", "ₙ"), "x / x₀")
    t = np.linspace(0, 20, 400)
    for z, c in ((.1, "b"), (1, "g"), (3, "r")):
        if z < 1: w = math.sqrt(1 - z * z); x = np.exp(-z * t) * (np.cos(w * t) + z / w * np.sin(w * t))
        elif z == 1: x = np.exp(-t) * (1 + t)
        else: w = math.sqrt(z * z - 1); a, b = -z + w, -z - w; x = (b * np.exp(a * t) - a * np.exp(b * t)) / (b - a)
        ax.plot(t, x, c)
    for (tx, v), c, s in (((11.3, .42), "b", "ζ = 0.1, underdamped"), ((3.6, .78), "r", "ζ = 3, overdamped"), ((9.5, -.88), "g", "ζ = 1, critically damped")):
        f.dot((ax.x(tx) - 9, ax.y(v) - 5), 4.5, c); f.text((ax.x(tx), ax.y(v)), s, "ink", "start", small=True)
    f.line((ax.x(9) - 4, ax.y(-.88) - 11), (ax.x(4.2), ax.y(.07)), "mut", 1)
    f.w = 510
    f.save()


def integrators():
    f = Fig("integrator-error", 600, 350, "Simulated angle of an undamped pendulum: Euler's method with a fixed step gains energy, a tight tolerance does not")
    g = 9.81; fun = lambda t, y: np.array([y[1], -g * math.sin(y[0])]); T = 10
    def fixed(h):
        t, y = [0], [np.array([1.0, 0])]
        while t[-1] < T - 1e-9: y.append(y[-1] + h * fun(0, y[-1])); t.append(t[-1] + h)
        return np.array(t), np.array(y)[:, 0]
    ref = solve_ivp(fun, (0, T), [1, 0], rtol=1e-10, atol=1e-10, dense_output=True); tt = np.linspace(0, T, 500)
    t, y = fixed(.01)
    lim = 2
    ax = Axes(f, (46, 62, 530, 220), (0, T), (-lim, lim), (0, 2, 4, 6, 8, 10), (-2, -1, 0, 1, 2), "Time (s)", "Angle θ (rad)")
    ax.plot(t, y, "r"); ax.plot(tt, ref.sol(tt)[0], "b")
    ax.key(235, 48, (("r", "Euler, 0.01 s step", None), ("b", "Runge-Kutta 4(5)", None)))
    print("integrators: Euler peak in last 2 s", abs(y[t > 8]).max(), "exact 1.0; reference", abs(ref.sol(tt)[0]).max())
    f.save()


def tennis_racket():
    f = Fig("intermediate-axis", 640, 350, "Torque-free spin of a box about each principal axis: only the intermediate axis is unstable")
    l, w, h, m = .2, .4, 1.0, 2700 * .2 * .4 * 1.0     # the Spinning Box example
    I = m / 12 * np.array([w * w + h * h, l * l + h * h, l * l + w * w]); order = np.argsort(I)   # smallest, intermediate, largest
    fun = lambda t, o: np.array([(I[1] - I[2]) * o[1] * o[2] / I[0], (I[2] - I[0]) * o[2] * o[0] / I[1], (I[0] - I[1]) * o[0] * o[1] / I[2]])
    names = ("x", "y", "z")
    for k, (i, title) in enumerate(zip(order, ("Smallest inertia", "Intermediate inertia", "Largest inertia"))):
        o0 = np.full(3, .02); o0[i] = 2.0
        s = solve_ivp(fun, (0, 30), o0, rtol=1e-10, atol=1e-12, dense_output=True); t = np.linspace(0, 30, 500); y = s.sol(t)
        L = np.linalg.norm(I[:, None] * y, axis=0); print("intermediate axis:", names[i], "I =", I.round(2), "L drift", np.ptp(L) / L[0])
        ax = Axes(f, (34 + 206 * k, 76, 176, 190), (0, 30), (-2, 2), (0, 15, 30), (-2, 0, 2) if k == 0 else (), "Time (s)", "")
        if k:
            for v in (-2, 0, 2): f.line((ax.x(0), ax.y(v)), (ax.x(30), ax.y(v)), "line", 1)
        for j, c in enumerate("rgb"): ax.plot(t, y[j], c)
        f.text((34 + 206 * k + 88, 58), title, plain=True)
    ax.key(196, 340, (("r", "ω_{x}", None), ("g", "ω_{y}", None), ("b", "ω_{z}", None)))
    f.text((26, 28), "Angular velocity (rad/s), started 0.02 rad/s off the axis", "mut", "start", small=True)
    f.save()


def chaos():
    f = Fig("sensitivity", 600, 350, "Two double pendulum simulations whose starting angles differ by 0.1 degrees stay together, then separate")
    g = 9.81
    def fun(t, y):          # two uniform links, 1 m and 1 kg each; absolute angles from straight down
        a, b, p, q = y; c, s = math.cos(a - b), math.sin(a - b)
        M = np.array([[4 / 3, c / 2], [c / 2, 1 / 3]])
        return [p, q, *np.linalg.solve(M, [-s * q * q / 2 - 1.5 * g * math.sin(a), s * p * p / 2 - .5 * g * math.sin(b)])]
    def E(y): a, b, p, q = y; return p * p * 2 / 3 + q * q / 6 + .5 * p * q * np.cos(a - b) - 1.5 * g * np.cos(a) - .5 * g * np.cos(b)
    T = 10; t = np.linspace(0, T, 700); r = []
    for d in (90, 90.1):
        s = solve_ivp(fun, (0, T), [math.radians(d)] * 2 + [0, 0], rtol=1e-11, atol=1e-11, dense_output=True).sol(t); r.append(s)
        print("sensitivity: energy drift (J)", np.ptp(E(s)))
    gap = abs(np.degrees(r[0][0] - r[1][0])); print("  upper link: gap passes 10 deg at t =", t[np.argmax(gap > 10)], " range", np.degrees(r[0][0]).min(), np.degrees(r[0][0]).max(), np.degrees(r[1][0]).min(), np.degrees(r[1][0]).max())
    ax = Axes(f, (52, 62, 526, 220), (0, T), (-180, 180), (0, 2, 4, 6, 8, 10), (-180, -90, 0, 90, 180), "Time (s)", "Upper link angle (degrees)")
    ax.plot(t, np.degrees(r[0][0]), "b"); ax.plot(t, np.degrees(r[1][0]), "r")
    ax.key(296, 48, (("b", "starts at 90°", None), ("r", "starts at 90.1°", None)))
    f.save()


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for fn in (coordinates, frames, euler, transport, inertia, spring_mass, newton_euler, kane, pipeline, damping, integrators, tennis_racket, chaos):
        fn()
    print("wrote", len(list(OUT.glob("*.svg"))), "figures to", OUT)
