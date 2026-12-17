.. seo::
   :title: Editor Menu – Add, Edit and Delete MOMDYN Components
   :description: How to use the MOMDYN editor on iPhone and iPad: settings, export, simulate automatically, and adding, editing and deleting model components with undo.
   :type: article

Editor Menu
===========

The editor is where you build and change a model. Tap the editor button in the upper right of the Diagram to open it. On
an iPad it opens as an inspector beside the diagram, and on an iPhone it opens as a sheet. Tap **Done** when you are
finished.

.. image:: img/menu_drawer.png
   :width: 200
   :alt: The Editor with Undo and Redo buttons, a Done button, and the Controls, Simulation and Components sections

.. image:: img/editor_components.png
   :width: 200
   :alt: The Joints page of the editor, listing each joint type with a plus button for a new one and an information button, and the one Free Motion joint A

.. image:: img/editor_edit.png
   :width: 200
   :alt: The Edit A form for a Free Motion joint, with its name, reference point, reference frame, rotation sequence and initial translation fields and a Confirm button

The first page
--------------

At the top, the **Undo** and **Redo** buttons step back and forward through your changes. The page then has three sections.

**Controls**

  - **Settings** opens the settings for the model, described in `Create / Settings Dialogs <create_dialog.html>`_.
  - **Export** shares the model and what it produced: see `Import/Export <save.html>`_.

**Simulation**

  - **Simulate automatically** keeps the equations and the simulation up to date as you change the model. Turn it off
    while building or editing a large model to make changes faster, then tap the play button below the diagram to
    simulate.

**Components**

  - `Classic <classic.html>`_, `Joints <joints.html>`_, `Bodies <bodies.html>`_, `Loads <loads.html>`_ and `Sensors <sensors.html>`_
    open the lists of components you can add to the model.

Adding and editing components
-----------------------------

Each of those pages lists the types of component. A type that the model already uses shows how many, for example
**Free Motion (1)**. Beside each type are two buttons:

  - the **plus** button adds a new component of that type;
  - the **information** button opens help for that type, the same text as the `reference <mechanism.html>`_ pages.

Under a type are the components of the model. Tap one to edit it. The form is titled **Edit** with the component's name,
with the type under the title. Change the fields, then tap **Confirm** to apply the change, or the back button to return
to the list. Use the chevron at the right of a type to collapse or expand its list.

Deleting a component
--------------------

Swipe a component to delete it, or touch and hold it to use the menu. MOMDYN asks you to confirm. Anything that refers
to the deleted component falls back to a default. You can undo a deletion with the **Undo** button at the top of the
editor.
