.. seo::
   :title: Free Body Diagrams, Springs and Dampers in Dynamics | MOMDYN
   :description: Draw a free body diagram, write spring and damper forces with the right signs, and derive a mass-spring-damper equation by hand, in the app and in Python.
   :type: article

Forces, Springs and Dampers
===========================

Motion changes because of forces and moments. Before writing any equation, find every force that acts on each body, and get its direction right.

The principle
-------------

A **free body diagram** shows one body cut away from everything it touches, with an arrow for each force that its surroundings apply to it.

.. image:: ../img/principles/spring-mass-damper.svg
   :alt: A mass on a spring and damper next to its free body diagram, with forces k x, c x-dot, F(t), m g and N, and the equation m x-double-dot + c x-dot + k x = F(t)

Three kinds of force cover most mechanisms:

* **Gravity** acts at the center of gravity of every body, with magnitude m g.
* **Springs and dampers** depend on the motion. A spring resists a change in length, and a damper resists the *rate* of change in length.
* **Constraint forces**, such as N in the figure, take whatever value keeps the body on its path.

Forces between two bodies come in equal and opposite pairs. A spring between points *a* and *p* pulls on both of them.

For a spring of stiffness k and free length e, joined to a damper c, with the points a distance x apart, the force that pulls them together is:

.. math::

   F = k\,(x - e) + c\,\dot{x}

Check the signs with a thought experiment. If the spring is stretched, x > e and F is positive, so it pulls inward. If the points are moving apart, ẋ > 0 and the damper pulls inward too.

Worked example: a hanging mass
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

A 1 kg mass hangs from a fixed point *a* on a spring with k = 100 N/m, e = 1 m and c = 2 N·s/m. Let x be the distance down from *a*. Gravity acts along +x, and the spring-damper force along −x:

.. math::

   m\,\ddot{x} = m\,g - k\,(x - e) - c\,\dot{x}

At rest, ẍ = ẋ = 0, so the mass hangs at:

.. math::

   x = e + \dfrac{m\,g}{k} = 1 + \dfrac{(1)(9.81)}{100} = 1.098\ \text{m}

In the app
----------

Gravity is a single setting, in the editor under **Settings**: choose its direction and value, and MOMDYN applies m g to every body. Everything else is under **Loads**. This is a `Translational Spring <../loads/translational_spring.html>`__ between the points *a* and *p*:

.. image:: ../img/principles/form_spring.webp
   :width: 260
   :alt: The Translational Spring form: start point a, end point p, stiffness k_y, damping c_y and equilibrium position y_e

* **Stiffness**, **Damping** and **Equilibrium position** are k, c and e in the equation above. Each takes a number, or the name of a parameter such as ``k_y``, which then appears as a symbol in the report.
* You never enter the reaction. MOMDYN applies the opposite force to the other point.
* You do not enter constraint forces either. `Kane's method <kanes_method.html>`__ removes them from the equations.

.. list-table::
   :header-rows: 1

   * - Load
     - Acts on
     - Use it for
   * - `External Force <../loads/external_force.html>`__, `External Moment <../loads/external_moment.html>`__
     - one point or frame
     - thrust, wind, a push from outside the model
   * - `Actuated Force <../loads/actuated_force.html>`__, `Actuated Moment <../loads/actuated_moment.html>`__
     - two points or frames, equal and opposite
     - linear actuators, motors between links
   * - `Translational Spring <../loads/translational_spring.html>`__, `Rotational Spring <../loads/rotational_spring.html>`__
     - two points or frames, equal and opposite
     - springs, dampers, bushings, joint friction that grows with speed

In Python
---------

.. pycode::
   :caption: Derive the hanging mass and find where it rests

   from sympy import symbols, solve
   from sympy.physics.mechanics import (KanesMethod, Particle, Point, ReferenceFrame,
                                        dynamicsymbols)

   m, g, k, c, e = symbols("m g k c e")
   x, v = dynamicsymbols("x v")

   N = ReferenceFrame("N")
   a = Point("a")
   a.set_vel(N, 0)
   p = a.locatenew("p", x * N.x)       # N.x points down
   p.set_vel(N, v * N.x)

   gravity = m * g * N.x
   spring = -(k * (x - e) + c * v) * N.x
   loads = [(p, gravity + spring)]

   kane = KanesMethod(N, q_ind=[x], u_ind=[v], kd_eqs=[v - x.diff()])
   kane.kanes_equations([Particle("P", p, m)], loads)
   print(kane.mass_matrix, kane.forcing)

   # At rest, the forcing is zero
   rest = solve(kane.forcing[0].subs(v, 0), x)[0]
   print(rest.subs({m: 1, g: 9.81, k: 100, e: 1}))    # 1.0981

The point *a* is fixed, so the reaction there does no work and can be left out. If *a* could move, the loads list would also need ``(a, -spring)``.

Check yourself
--------------

**1.** In the worked example, the mass is held at x = 0.9 m and is not moving. What is the total force on it?

.. answer::

   The spring is compressed 0.1 m, so it pushes down with 10 N. Gravity adds 9.81 N. The total is 19.81 N downward.

**2.** A motor on link A drives link B. Should you use an external moment or an actuated moment?

.. answer::

   An actuated moment. The motor pushes back on link A with an equal and opposite moment, which an external moment would leave out.

Related
-------

* `Mass-Spring-Damper Tutorial <../tutorials/oscillator.html>`__
* `Translational Spring <../loads/translational_spring.html>`__
* `Actuated Moment <../loads/actuated_moment.html>`__
