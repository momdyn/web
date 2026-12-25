.. seo::
   :title: Kane's Method Explained with a Pendulum and Python | MOMDYN
   :description: Kane's method step by step: generalized speeds, partial velocities and generalized forces, worked for a pendulum by hand, in the MOMDYN app and in SymPy.
   :type: article

Kane's Method
=============

Kane's method turns a description of a mechanism into its equations of motion. MOMDYN uses it for every model, because it needs no constraint forces and no energy derivatives, and its steps are easy for a computer to repeat.

The principle
-------------

Start with the velocity of any point P. For a mechanism with moving joints, it can always be written as a sum with one term for each **generalized speed**, such as a joint rate:

.. math::

   \mathbf{v}_P = \mathbf{v}_A\,\omega_A + \mathbf{v}_B\,\omega_B

The vectors that multiply the speeds are the **partial velocities**. Each one answers a simple question: if only this joint turned, at a rate of 1, how would P move?

.. image:: ../img/principles/partial-velocities.svg
   :alt: A double pendulum drawn twice. With only joint A turning, P moves perpendicular to the line from the pivot. With only joint B turning, P moves perpendicular to link B

Partial velocities pick out the directions in which the mechanism can move. A force that acts at right angles to all of them, such as the pull in a pendulum's rod, cannot change the motion. Taking the dot product removes it.

For each generalized speed r, form two sums over the bodies:

.. math::

   F_r = \sum \left( \mathbf{F} \cdot \mathbf{v}_r + \mathbf{M} \cdot \boldsymbol{\omega}_r \right)

.. math::

   F_r^* = -\sum \left( m\,\mathbf{a}_G \cdot \mathbf{v}_r + \left( \mathbf{I}\cdot\boldsymbol{\alpha} + \boldsymbol{\omega} \times \mathbf{I}\cdot\boldsymbol{\omega} \right) \cdot \boldsymbol{\omega}_r \right)

F\ :sub:`r` is the **generalized active force**, from the loads. F\ :sub:`r`\ * is the **generalized inertia force**, from mass times acceleration. The equations of motion are:

.. math::

   F_r + F_r^* = 0

There is one equation for each generalized speed, and so one for each degree of freedom.

Worked example: a pendulum
~~~~~~~~~~~~~~~~~~~~~~~~~~

A mass m swings on a massless rod of length l, at an angle θ from straight down. The generalized speed is :math:`\omega = \dot\theta`.

**1. Velocity and partial velocity.** The velocity is l ω at right angles to the rod. Dividing out ω leaves the partial velocity, a vector of length l:

.. math::

   \mathbf{v} = l\,\omega\,(\cos\theta\,\mathbf{n}_x + \sin\theta\,\mathbf{n}_y)

.. math::

   \mathbf{v}_\omega = l\,(\cos\theta\,\mathbf{n}_x + \sin\theta\,\mathbf{n}_y)

**2. Active force.** Gravity is −m g in the y direction. The rod's tension is perpendicular to the partial velocity, so it drops out:

.. math::

   F_\omega = -m\,g\,\mathbf{n}_y \cdot \mathbf{v}_\omega = -m\,g\,l\,\sin\theta

**3. Inertia force.** Only the tangential acceleration :math:`l\,\dot\omega` lies along the partial velocity:

.. math::

   F_\omega^* = -m\,\mathbf{a} \cdot \mathbf{v}_\omega = -m\,l^2\,\dot{\omega}

**4. Add them.**

.. math::

   m\,l^2\,\dot{\omega} = -m\,g\,l\,\sin\theta

How it relates to Lagrange's equation
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Many courses reach the same result with Lagrange's equation, where L is the kinetic energy minus the potential energy:

.. math::

   \dfrac{d}{dt}\left(\dfrac{\partial L}{\partial \dot{q}_i}\right) - \dfrac{\partial L}{\partial q_i} = Q_i

For the pendulum, :math:`L = \tfrac{1}{2} m l^2 \dot\theta^2 + m g l \cos\theta`, which gives :math:`m l^2 \ddot\theta + m g l \sin\theta = 0`, the same equation. When the generalized speeds are the rates of the coordinates, the two methods agree term by term. Kane's method skips the energy functions and their derivatives, which grow quickly as links are added.

In the app
----------

MOMDYN collects the terms that multiply the accelerations into a **mass matrix** M and moves the rest into a **forcing** vector F:

.. math::

   \mathbf{M}\,\dot{\mathbf{s}} = \mathbf{F}

Here **s** is the list of generalized speeds. Open the **Report** tab and go to **Equations of Motion** to read both for your model. These are for the Double pendulum example:

.. image:: ../img/principles/report_eom.webp
   :width: 260
   :alt: The Equations of Motion report for the double pendulum: the kinematic equations, the mass matrix M, the speeds omega A and omega B, and the start of the forcing vector F

* In the pendulum above, M is the single term m l² and F is −m g l sin θ.
* Joints create the generalized speeds for you. With the Classic interface you can define your own `Generalized Speed <../classic/generalized_speed.html>`__, which often makes the equations shorter.
* MOMDYN handles open chains, where each body hangs from one parent. It has no component that closes a loop, so model a linkage such as a four-bar by joining the last two points with a stiff spring.

In Python
---------

.. pycode::
   :caption: The pendulum, with SymPy's KanesMethod

   from sympy import cos, simplify, sin, symbols
   from sympy.physics.mechanics import (KanesMethod, LagrangesMethod, Lagrangian, Particle,
                                        Point, ReferenceFrame, dynamicsymbols)

   m, g, l = symbols("m g l")
   theta, omega = dynamicsymbols("theta omega")

   N = ReferenceFrame("N")
   O = Point("O")
   O.set_vel(N, 0)
   P = O.locatenew("P", l * (sin(theta) * N.x - cos(theta) * N.y))
   P.set_vel(N, l * omega * (cos(theta) * N.x + sin(theta) * N.y))
   bob = Particle("bob", P, m)

   # The partial velocity is the derivative of the velocity with respect to the speed
   print(P.vel(N).diff(omega, N))

   kane = KanesMethod(N, q_ind=[theta], u_ind=[omega], kd_eqs=[omega - theta.diff()])
   kane.kanes_equations([bob], [(P, -m * g * N.y)])
   print(simplify(kane.mass_matrix))    # Matrix([[l**2*m]])
   print(simplify(kane.forcing))        # Matrix([[-g*l*m*sin(theta(t))]])

.. pycode::
   :caption: The same pendulum with Lagrange's equation

   P.set_vel(N, P.pos_from(O).dt(N))
   bob.potential_energy = m * g * P.pos_from(O).dot(N.y)
   lagrange = LagrangesMethod(Lagrangian(N, bob), [theta])
   print(simplify(lagrange.form_lagranges_equations()))

The script that MOMDYN exports has the same shape: it builds the frames, points and bodies of your model, then calls ``KanesMethod``. See `Export <../save.html>`__.

Check yourself
--------------

**1.** A bead of mass m slides on a straight, frictionless wire at an angle β above the horizontal. Its generalized speed is u, along the wire and upward. Find its equation of motion.

.. answer::

   The partial velocity is the unit vector along the wire. Gravity gives F\ :sub:`u` = −m g sin β, and the normal force drops out. The inertia force is :math:`-m\,\dot{u}`. So :math:`m\,\dot{u} = -m g \sin\beta`.

**2.** The rod of the pendulum is a uniform bar of mass m instead of a massless rod with a bob. What replaces m l² in the mass matrix, and what is the forcing?

.. answer::

   The inertia about the pivot is m l²/12 + m (l/2)² = m l²/3. Gravity acts at the middle of the bar, so the forcing is −m g (l/2) sin θ.

Related
-------

* `Forces, Springs and Dampers <forces.html>`__
* `Simulating the Equations <simulation.html>`__
* `Generalized Speed <../classic/generalized_speed.html>`__
