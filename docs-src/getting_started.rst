.. seo::
   :title: Getting Started with MOMDYN – Multibody Dynamics on iPhone & iPad
   :description: A tour of MOMDYN on iPhone and iPad: the Welcome, Diagram and Report screens, plus where to find the tutorials, dialogs and component reference.
   :type: article

Getting Started
===============

Welcome to the help documentation for Mobile Multibody Dynamics (MOMDYN), the first multibody dynamics app for iOS and Android. The screenshots and steps in these docs show the iPhone and iPad app. This page gives an overview of the user interface in the app. Here we
will introduce tutorials that demonstrate the basics of building a dynamics model. This is followed by a discussion of
the screens in the app, and some of the details of the interface. For detail on the physical components, check out the
section on the `Mechanism Module <mechanism.html>`_.

Tutorials
---------

Below are examples of a simple pendulum and mass-spring-damper. These are standard models that are taught in
dynamics and vibration coursework, and are used to teach the fundamentals of kinematic definition with
translational and rotational motion, and equation of motion generation for specified bodies and loads. The tutorials
introduce definition kinematics using the classic interface, followed by mechanical joints.

Start with the `tutorials <tutorials.html>`_.

Welcome Screen
--------------

.. image:: img/welcomescreen.png
   :width: 200
   :align: center
   :alt: The Welcome screen: the current model ThreeLinkz, buttons to create or import a model, a list of example models and a list of saved models

The first screen you see. The Welcome screen is the sidebar of the app's split view: on iPhone it is the first screen,
and the back button (<) in the upper left of the Diagram returns to it. **Current Model** shows the model that is open.
Tap **Create a New Model** to bring up the settings dialog, where you configure a new model, or **Import a Model** to
choose a model file in the Files app. **Examples** lists the models that are packaged with MOMDYN, and **My Models** lists the
models you have saved. The help button (?) in the upper right opens the help system: the online documentation and
tutorials on this site, and help for each modeling component.

Details: `Create / Settings Dialogs <create_dialog.html>`_ and `Import and My Models <import_dialog.html>`_.


Diagram View
------------

.. image:: img/diagramview.png
   :width: 200
   :align: center
   :alt: The Diagram tab showing three linked masses with red, green and blue coordinate-frame arrows, a play button, a time slider and the Diagram and Report tabs

.. TODO (owner): the Diagram screenshot (diagramview) was taken in a debug build and shows the debug-only entity inspector button in the lower right. Retake it from a release build.

The primary screen for interacting with the model. Drag in the center of the screen to orbit the model, pinch to zoom,
and double tap to frame the model again. The help button (?) in the upper right opens the help system, and the button
next to it opens the editor menu as an inspector, with options to modify settings or export the model, and panels for
each of the dynamics modeling components. The play button in the lower left is used to derive equations of motion
(EOM), simulate, and start animations. Drag the slider next to it to reposition the animation in time; the number below
it is the current time in seconds. The tabs at the bottom switch between the Diagram and the Report.

Details: `On-Screen Controls <on_screen_controls.html>`_, `Editor Menu <menu_dialog.html>`_ and `Export <save.html>`_.


Report View
-----------

Provides text and mathematical equations important to the dynamicist. The report is one scrolling page with a section
for each part of the model. Start with the symbolic variables, including the constants and the time-varying generalized
coordinates and speeds. Next are the kinematics, including rotating reference frames, vectors, and points. This is
followed by the bodies and loads. Finally, once the model has been defined, you may derive EOM, which appear in the
Equations of Motion section, and with these EOM run a simulation, with plotted data shown in the Plots section. The
list button in the lower right expands a column of buttons that scroll straight to each section.

.. image:: img/report1.png
   :width: 200
   :alt: The Symbols section of the report for the ThreeLinkz model, listing constants, generalized coordinates and generalized speeds

.. image:: img/report2.png
   :width: 200
   :alt: The Equations of Motion section of the report, showing the kinematic equations and the mass matrix

.. image:: img/report3.png
   :width: 200
   :alt: The Plots section of the report, showing generalized coordinates and generalized speeds against time
