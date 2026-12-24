# Plan: "Principles of dynamics" docs section (not published: docs-src is the source folder)

Figures: `python3 scripts/gen_figures.py` writes `docs-src/img/principles/*.svg`. Every page has the same parts:
the principle, a worked example, In the app, In Python, Check yourself (2-3 problems), Related.

| # | Page (`/docs/principles/...`) | Course topics | In the app | In Python (SymPy) | Figures (done) | Needed from the app |
|---|---|---|---|---|---|---|
| 1 | Degrees of freedom and coordinates | particles, bodies, constraints, counting | Joints add coordinates; no closed loops | `dynamicsymbols` | generalized-coordinates, pipeline | none |
| 2 | Reference frames and rotation | direction cosines, Euler angles, gimbal lock | Rigid Rotation, Spherical, Frame, DCM sensor | `ReferenceFrame.orientnew`, `dcm` | rotated-frame, euler-zyx | done, page written |
| 3 | Velocity and acceleration in moving frames | transport theorem, centripetal, Coriolis | Point, Vector, Prismatic, velocity sensor, accelerometer | `Point.set_pos`, `v1pt_theory` | relative-velocity | B |
| 4 | Mass and inertia | center of mass, inertia tensor, parallel axis | Box, Cylinder, Cone, General Rigid Body | `inertia`, `RigidBody` | inertia | have it (Bodies report) |
| 5 | Forces, springs and dampers | free body diagrams, moments, action/reaction | Loads, gravity setting | loads list | spring-mass-damper | done, page written |
| 6 | Newton-Euler equations | sum of forces, sum of moments, the compound pendulum | compare with the report | hand derivation, checked in SymPy | free-body-kinetic | none |
| 7 | Kane's method | partial velocities, generalized forces, link to Lagrange | Equations of Motion report | `KanesMethod`, `mass_matrix`, `forcing` | partial-velocities | done, page written |
| 8 | Simulating the equations | first-order form, Euler, Runge-Kutta, tolerance | Settings, playback | `solve_ivp` | integrator-error | done, page written |
| 9 | Vibration | natural frequency, damping ratio | Translational Spring, plots | exported script | damping-ratio | done, page written |
| 10 | Rotation in three dimensions | Euler's equations, intermediate axis | Spinning Box example | exported script | intermediate-axis | F |
| 11 | Sensitivity and checking a simulation | chaos, energy conservation | Double pendulum example | energy from the exported script | sensitivity | G |

Dark mode: save a screenshot taken in dark mode as `<name>_dark.webp` beside `<name>.webp`, same crop and size. The build
switches between them by the reader's setting. Done: plots_msd. Wanted: report_eom, settings_solver, form_rigid_rotation, form_spring.
