.. seo::
   :title: Reference Frames, Rotation Matrices & Euler Angles | MOMDYN
   :description: How reference frames, direction cosine matrices and ZYX Euler angles describe orientation, why gimbal lock happens, and how to do it all in Python.
   :type: article

Reference Frames and Rotation
=============================

A vector does not depend on how you look at it, but its components do. Multibody dynamics attaches a reference frame to every body, then keeps track of how each frame is turned relative to the others.

The principle
-------------

A reference frame is three perpendicular unit vectors. Turn the frame E by an angle θ about the z axis of a fixed frame N, and its unit vectors are:

.. image:: ../img/principles/rotated-frame.svg
   :alt: A vector r with frame N and frame E, which is rotated by theta. e_x = cos theta n_x + sin theta n_y and e_y = minus sin theta n_x + cos theta n_y

Written as a matrix, this is the **direction cosine matrix** (DCM), which converts components in N to components in E:

.. math::

   \begin{bmatrix} r_x \\ r_y \\ r_z \end{bmatrix}_E = \begin{bmatrix} \cos\theta & \sin\theta & 0 \\ -\sin\theta & \cos\theta & 0 \\ 0 & 0 & 1 \end{bmatrix} \begin{bmatrix} r_x \\ r_y \\ r_z \end{bmatrix}_N

A DCM is orthogonal: its inverse is its transpose. To convert from E back to N, transpose it.

Three angles in a sequence
~~~~~~~~~~~~~~~~~~~~~~~~~~

Any orientation in space can be reached with three rotations in a row. In the ZYX sequence, first turn ψ about z, then θ about the *new* y axis, then φ about the *newest* x axis. Aircraft yaw, pitch and roll follow this sequence.

.. image:: ../img/principles/euler-zyx.svg
   :alt: Three panels of a coordinate frame: first psi about z, then theta about the new y axis, then phi about the newest x axis

The order matters. Turn a book 90° about one axis and then another, and repeat in the opposite order: it ends up facing a different way.

Gimbal lock
~~~~~~~~~~~

The angular velocity of the ZYX frame, in its own axes, is:

.. math::

   \begin{aligned} \omega_x &= \dot\phi - \dot\psi\,\sin\theta \\ \omega_y &= \dot\theta\,\cos\phi + \dot\psi\,\cos\theta\,\sin\phi \\ \omega_z &= -\dot\theta\,\sin\phi + \dot\psi\,\cos\theta\,\cos\phi \end{aligned}

Solving these for the angle rates means dividing by cos θ. When θ reaches ±90°, the first and third axes line up, two of the angles do the same job, and the equations have no solution. This is **gimbal lock**. It is a fault of the angles, not of the body. Every three-angle sequence has it somewhere: for ZYX it is at θ = ±90°, and for ZXZ it is at θ = 0.

In the app
----------

A `Rigid Rotation <../joints/rigid_rotation.html>`__ turns one frame by three fixed angles. This one comes from the Double pendulum example: it turns frame N by 1.57 rad, about 90°, about the inertial z axis.

.. image:: ../img/principles/form_rigid_rotation.webp
   :width: 260
   :alt: The Edit N form for a rigid rotation: reference point x0, reference frame inertial, angles 1.57, 0 and 0, and rotation sequence ZYX

* **First, second and third angle** follow the order of the letters in **Rotation sequence**. All angles are in radians.
* For angles that change with time, use a `Revolute <../joints/revolute.html>`__ joint for one axis, a `Universal <../joints/universal.html>`__ joint for two, or a `Spherical <../joints/spherical.html>`__ joint for three.
* If a simulation stops because the mass matrix is singular, look for gimbal lock at the starting angles. Choose a sequence whose singular angle is far from the motion you expect.
* A `DCM sensor <../sensors/dcm_sensor.html>`__ plots the nine entries of the matrix between any two frames.

In Python
---------

.. pycode::
   :caption: Build a DCM and a ZYX frame, and find where the sequence fails

   from sympy import simplify
   from sympy.physics.mechanics import ReferenceFrame, dynamicsymbols

   psi, theta, phi = dynamicsymbols("psi theta phi")
   N = ReferenceFrame("N")

   # One rotation about z: dcm(N) converts components in N to components in E
   E = N.orientnew("E", "Axis", [theta, N.z])
   print(E.dcm(N))

   # Three rotations, as in a Rigid Rotation with the ZYX sequence
   B = N.orientnew("B", "Body", (psi, theta, phi), "ZYX")
   omega = B.ang_vel_in(N).to_matrix(B)

   # The angle rates cannot be found where this determinant is zero
   rates = [q.diff() for q in (psi, theta, phi)]
   print(simplify(omega.jacobian(rates).det()))    # -cos(theta(t))

Check yourself
--------------

**1.** Frame E is turned 30° about z from N. A vector is 2 **n**\ :sub:`x`. What are its components in E?

.. answer::

   Multiply by the DCM: r\ :sub:`x` = 2 cos 30° = 1.732 and r\ :sub:`y` = −2 sin 30° = −1. The length is still 2.

**2.** A body will spin through full turns about its y axis. Why is ZYX a poor choice of angles?

.. answer::

   The turn about y is the middle angle θ, so it passes through 90°, where ZYX is in gimbal lock.

Related
-------

* `Frame <../classic/frame.html>`__
* `Spherical Joint <../joints/spherical.html>`__
* `Rate Gyro <../sensors/rate_gyro.html>`__
