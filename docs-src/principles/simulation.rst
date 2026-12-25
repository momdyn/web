.. seo::
   :title: Numerical Integration: Euler vs Runge-Kutta & Tolerance | MOMDYN
   :description: How equations of motion become a simulation: first-order form, Euler and Runge-Kutta methods, and how to choose a tolerance you can trust.
   :type: article

Simulating the Equations
========================

Very few equations of motion can be solved with a formula. Instead, a computer steps forward in time. The steps always have some error, so part of the job is knowing how much.

The principle
-------------

`Kane's method <kanes_method.html>`__ gives :math:`\mathbf{M}\,\dot{\mathbf{s}} = \mathbf{F}`. Solve that for the accelerations, add the equations that link the coordinates q to the speeds s, and everything becomes one first-order equation:

.. math::

   \mathbf{y} = \begin{bmatrix} \mathbf{q} \\ \mathbf{s} \end{bmatrix}, \qquad \dot{\mathbf{y}} = \mathbf{f}(t, \mathbf{y})

For a pendulum with y = (θ, ω), that is :math:`\dot\theta = \omega` and :math:`\dot\omega = -(g/l)\sin\theta`.

**Euler's method** follows the slope at the start of each step of length h:

.. math::

   \mathbf{y}_{n+1} = \mathbf{y}_n + h\,\mathbf{f}(t_n, \mathbf{y}_n)

It ignores how the slope changes within the step, and for a swinging pendulum this adds energy on every step.

.. image:: ../img/principles/integrator-error.svg
   :alt: Angle of an undamped pendulum over 10 seconds. The Runge-Kutta result keeps swinging to 1 radian. The Euler result grows to about 1.5 radians

**Runge-Kutta methods** sample the slope several times within a step and average the samples. The classic RK4 uses four. Halving its step cuts the error by about 16, against about 2 for Euler.

**Adaptive methods** choose the step for you. RKF45 computes a fourth-order and a fifth-order answer from the same samples. The difference between them estimates the error of the step. If it is above the **tolerance**, the step is repeated with a smaller h. If it is well below, the next step is longer.

Worked example: how good is the answer?
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

A 1 m pendulum is released at 1 rad and simulated for 10 s with MOMDYN's own solver. The error is the difference in the final angle from a much finer solution.

.. list-table::
   :header-rows: 1

   * - Method
     - Tolerance
     - Steps
     - Error in θ (rad)
   * - RKF45
     - 0.001
     - 42
     - 0.02
   * - RKF45
     - 1e-06
     - 142
     - 0.00002
   * - RKF45
     - 1e-09
     - 552
     - 0.0000001
   * - RK4
     - not used
     - 1000
     - 0.0000001

The tolerance applies to each step, not to the final answer. The errors add up, so the total is larger than the number you type.

In the app
----------

Open the editor, tap **Settings**, and scroll to **Solver**:

.. image:: ../img/principles/settings_solver.webp
   :width: 260
   :alt: The Settings screen with time_duration 2.0, simulation_rate 30.0, simplify_equations true, integration_method RKF45 and tol 0.001

* **integration_method** is ``RKF45``, which adapts its step, or ``RK4``, which divides the simulation into 1000 equal steps.
* **tol** is the RKF45 tolerance, from 0.001 down to 1e-12. The default, 0.001, is quick and good for a first look.
* **time_duration** is the length of the simulation in seconds.

**To check a result, make tol 1000 times smaller and simulate again.** If the plots do not change, you can trust them. If they do, keep going.

In Python
---------

.. pycode::
   :caption: Simulate a pendulum, then repeat it with a tighter tolerance

   from math import sin
   from scipy.integrate import solve_ivp

   def pendulum(t, y, g=9.81, l=1.0):
       theta, omega = y
       return [omega, -g / l * sin(theta)]

   for tol in (1e-3, 1e-6, 1e-9):
       sol = solve_ivp(pendulum, (0, 10), [1.0, 0.0], rtol=tol, atol=tol)
       print(tol, len(sol.t) - 1, sol.y[0, -1])

When the exported script disagrees with the app
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

The exported script passes your **tol** to SciPy as ``rtol``, but SciPy measures it differently. In MOMDYN, the tolerance is the largest error allowed in a step. In SciPy, ``rtol`` is multiplied by the size of each state, so a joint that has turned through many radians is allowed a much larger error.

The Double pendulum example shows how much this can matter. Its lower link spins many times in 10 s:

.. list-table::
   :header-rows: 1

   * - Solver
     - Tolerance
     - Largest θ\ :sub:`B` (rad)
   * - MOMDYN, RKF45
     - 0.001
     - 96.8
   * - Exported script
     - ``rtol=0.001``
     - 46.0
   * - Exported script
     - ``rtol=1e-9, atol=1e-9``
     - 97.0

The first script result is wrong, although nothing warned about it. In the last lines of an exported script, set both tolerances:

.. code-block:: python

   sol = solve_ivp(fun, tspan, initial_conditions, rtol=1e-9, atol=1e-9)

Check yourself
--------------

**1.** You halve the step of Euler's method. What happens to the error at the end of the simulation, and how does that compare with RK4?

.. answer::

   Euler's error is roughly halved. RK4's error would fall by a factor of about 16.

**2.** Your model has no dampers and no actuators, but the swings get larger with time. What is the likely cause, and what should you try?

.. answer::

   Integration error, because the total energy should stay constant. Use a smaller tolerance. If the growth remains, look for a load that adds energy, such as a damper with a negative value.

Related
-------

* `Create and Settings <../create_dialog.html>`__
* `Vibration <vibration.html>`__
* `Export <../save.html>`__
* `Kane's Method <kanes_method.html>`__
