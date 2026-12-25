.. seo::
   :title: Vibration: Natural Frequency and Damping Ratio | MOMDYN
   :description: Find the natural frequency and damping ratio of a mass-spring-damper, measure them from a plot with the logarithmic decrement, and check them in Python.
   :type: article

Vibration
=========

Anything with mass and stiffness vibrates when it is disturbed. Two numbers describe the motion: how fast it oscillates, and how quickly it dies out.

The principle
-------------

Start from the mass-spring-damper of `Forces, Springs and Dampers <forces.html>`__, and measure x from the position where the mass rests. Gravity then cancels against the steady pull of the spring:

.. math::

   m\,\ddot{x} + c\,\dot{x} + k\,x = 0

Divide by m, and only two groups of constants are left, the **natural frequency** and the **damping ratio**:

.. math::

   \ddot{x} + 2\,\zeta\,\omega_n\,\dot{x} + \omega_n^2\,x = 0

.. math::

   \omega_n = \sqrt{\dfrac{k}{m}}, \qquad \zeta = \dfrac{c}{2\sqrt{k\,m}}

The natural frequency is in rad/s. Divide it by 2π for cycles per second (Hz). The damping ratio has no units, and it decides the kind of motion:

.. image:: ../img/principles/damping-ratio.svg
   :alt: Three free responses. Damping ratio 0.1 oscillates and decays, damping ratio 1 returns fastest without overshoot, and damping ratio 3 creeps back slowly

* **ζ < 1, underdamped:** the mass oscillates while the motion decays.
* **ζ = 1, critically damped:** the fastest return without overshoot.
* **ζ > 1, overdamped:** no oscillation, but a slower return.

An underdamped mass oscillates slightly slower than its natural frequency, at the damped frequency:

.. math::

   \omega_d = \omega_n\sqrt{1 - \zeta^2}

Measuring damping from a plot
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Each peak is smaller than the one before by the same ratio. The natural logarithm of that ratio is the **logarithmic decrement**, δ:

.. math::

   \delta = \ln\dfrac{x_1}{x_2} = \dfrac{2\pi\,\zeta}{\sqrt{1 - \zeta^2}}

.. math::

   \zeta = \dfrac{\delta}{\sqrt{4\pi^2 + \delta^2}}

Measure the peaks from the rest position, not from zero. This is how damping is found in real tests, where c cannot be measured directly.

In the app
----------

This model is a 1 kg mass with k = 100 N/m and c = 2 N·s/m, released from h = 1 m. The spring's equilibrium length is 0.5 m, and gravity pulls the mass down:

.. image:: ../img/principles/plots_msd.webp
   :width: 420
   :alt: Plot of the coordinate h of a mass-spring-damper over 5 seconds: it starts at 1, swings down to about 0, and settles at about 0.4 after several decaying oscillations

**Predict it first.** The formulas give:

.. math::

   \omega_n = \sqrt{\dfrac{100}{1}} = 10\ \text{rad/s}

.. math::

   \zeta = \dfrac{2}{2\sqrt{(100)(1)}} = 0.1

The time between peaks should be 2π / ω\ :sub:`d` = 0.63 s. The mass should rest where the spring holds up its weight:

.. math::

   h = 0.5 - \dfrac{(1)(9.81)}{100} = 0.402\ \text{m}

**Then compare it with the plot.** The motion settles at about 0.40 m. The start is a peak at 1.0 m and the next peak is at about 0.72 m, so measured from rest:

.. math::

   \delta = \ln\dfrac{1.0 - 0.402}{0.72 - 0.402} = 0.63

.. math::

   \zeta = \dfrac{0.63}{\sqrt{4\pi^2 + 0.63^2}} = 0.10

To build the model yourself, add a `Prismatic <../joints/prismatic.html>`__ joint with its own stiffness, damping and equilibrium, and a `Particle <../bodies/particle.html>`__ at its end. The `Mass-Spring-Damper tutorial <../tutorials/oscillator.html>`__ goes through each step. Try c = 20 for critical damping, and c = 60 for ζ = 3.

In Python
---------

.. pycode::
   :caption: Simulate the same model, then measure the damping ratio from its first two peaks

   from math import log, pi, sqrt
   from scipy.integrate import solve_ivp

   m, k, c, e, g = 1.0, 100.0, 2.0, 0.5, 9.81

   def rhs(t, y):
       h, v = y
       return [v, (-k * (h - e) - c * v) / m - g]

   def peak(t, y):          # a peak is where the speed crosses zero going down
       return y[1]
   peak.direction = -1

   sol = solve_ivp(rhs, (0, 5), [1.0, 0.0], events=peak, rtol=1e-9, atol=1e-9)

   rest = e - m * g / k
   times = [t for t in sol.t_events[0] if t > 0.01]
   peaks = [y[0] - rest for t, y in zip(sol.t_events[0], sol.y_events[0]) if t > 0.01]
   delta = log(peaks[0] / peaks[1])

   print("rest position", rest)                                   # 0.4019
   print("time between peaks", times[1] - times[0])               # 0.6315
   print("damping ratio", delta / sqrt(4 * pi**2 + delta**2))     # 0.1

Check yourself
--------------

**1.** You replace the spring with one that is four times stiffer. What happens to the natural frequency and the damping ratio?

.. answer::

   The natural frequency doubles, because it depends on the square root of k. The damping ratio halves, from 0.1 to 0.05.

**2.** In a test, successive peaks measured from rest are 8.0 mm and 6.0 mm. What is the damping ratio?

.. answer::

   δ = ln(8/6) = 0.288, so ζ = 0.288 / √(4π² + 0.288²) = 0.046.

Related
-------

* `Mass-Spring-Damper Tutorial <../tutorials/oscillator.html>`__
* `Translational Spring <../loads/translational_spring.html>`__
* `Simulating the Equations <simulation.html>`__
