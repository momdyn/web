.. seo::
   :title: Principles of Dynamics – Multibody Dynamics Explained | MOMDYN
   :description: Multibody dynamics as a college course teaches it: rotation, forces, Kane's method and simulation, each tied to the MOMDYN app and to Python code.
   :type: article

Principles of Dynamics
======================

These pages cover the theory behind MOMDYN in the order a college dynamics course would. Each one states a principle, works an example by hand, shows where it appears in the app, and repeats it in Python with SymPy, the library that MOMDYN itself uses.

.. image:: img/principles/pipeline.svg
   :alt: Flowchart from components to kinematics, Kane's method, the matrix form M s-dot = F, numerical integration, and results

You need calculus, vectors and a first course in statics. The Python examples are complete: with SymPy and SciPy installed, you can paste each one into a file and run it.

.. toctree::
   :maxdepth: 1

   principles/rotation
   principles/forces
   principles/kanes_method
   principles/simulation
   principles/vibration
