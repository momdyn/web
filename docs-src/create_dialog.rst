.. seo::
   :title: Create and Settings Dialogs – MOMDYN Model Setup
   :description: Settings for a new MOMDYN model: name, gravity, simulation time, output rate, integration method and tolerance, with each option's form and default value.
   :type: article

Create / Settings Dialogs
=========================

The Create dialog sets up a new model, and the Settings dialog changes the settings of the model that is open. Both are
the same form, grouped into Metadata, Gravity, Timing, Solver and Visualization.

.. image:: img/create_dialog.png
   :width: 200
   :alt: The Create dialog with Cancel and Confirm buttons, and the Metadata and Gravity sections at their defaults

.. image:: img/create_dialog_2.png
   :width: 200
   :alt: The Create dialog scrolled down to the Timing and Solver sections at their defaults and the start of Visualization

.. image:: img/settings_dialog.png
   :width: 200
   :alt: The Settings dialog for the ThreeLinkz model, with a back button, a Confirm button and the model's own values

Create
------

From the Welcome screen, tap **Create a New Model**. The Create dialog opens with default settings. Enter the values for
your intended model, then tap **Confirm**, which opens the Diagram with an empty model, only the inertial frame and the
origin point. Tap **Cancel** to close the dialog without creating a model.

Settings
--------

From the Diagram, open the editor menu with the button in the upper right, and tap **Settings**. The Settings dialog
opens with the values of your current model. After editing, tap **Confirm** to apply the changes. The back button (<)
returns to the editor menu.

Available settings
------------------

Each setting is a text field, a number field or a picker. The defaults are what the Create dialog starts with.

Metadata
++++++++

.. params::

   model_name | str | New Model | — | Name of the model, used for saving
   model_description | str | (empty) | — | Description of the model, for display purposes

Gravity
+++++++

.. params::

   gravity_method | picker | None | — | Choose None, or Uniform, where the gravitational force on each body is m * g * Vector
   gravity_constant | numeric | 0.0 | m/s² | Value for the gravitational acceleration g
   gravity_direction | picker | None Selected | — | Direction of the gravity vector in the inertial frame: +X, -X, +Y, -Y, +Z or -Z

Timing
++++++

.. params::

   time_duration | numeric | 1.0 | s | Duration of the simulation
   simulation_rate | numeric | 100.0 | Hz | Output interval for the simulation. The simulation itself is a continuous time approximation, not a fixed time interval

Solver
++++++

.. params::

   simplify_equations | picker | false | — | Whether to simplify the displayed equations of motion: true or false. Gives a prettier output and may speed up the simulation step, but often needs significant computation time up front
   integration_method | picker | RKF45 | — | Algorithm used to integrate the equations of motion in the simulation step: RK4 or RKF45
   tol | picker | 0.001 | — | Tolerance for adaptive step size solvers, from 0.001 down to 1e-12

Visualization
+++++++++++++

.. params::

   approximate_size | numeric | 1.0 | model length | Used to set the size of fonts, line widths and similar
   playback_speed | numeric | 1.0 | × real time | Speed of the animation: 1 is real time, below 1 is slower and above 1 is faster
