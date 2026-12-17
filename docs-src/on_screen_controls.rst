.. seo::
   :title: On-Screen Controls – MOMDYN Diagram View Guide
   :description: A guide to the MOMDYN diagram controls on iPhone and iPad: play and pause, the time slider, tapping a part for its card, warnings and the editor button.
   :type: article

On-Screen Controls
==================

The Diagram is the main screen for working with a model. Scroll through the controls below: the screenshot stays in view and
highlights each one. You can also tap a number, or the control itself, to jump to it.

.. annotated:: img/diagramview_cropped.png
   :alt: The Diagram tab for the ThreeLinkz model, with numbered markers on the back button, the model name, the help and editor buttons, the 3D diagram, the play button, the time slider, the time readout and the tabs

   top | 9.5 | 9.5 | 3.3 | 12.5 | 6.0 | Back | Returns to the Welcome sidebar, where your models are listed.
   top | 73.6 | 73.6 | 3.3 | 11 | 6.0 | Help | Opens the help system: the online documentation and tutorials, and help for each modeling component.
   top | 88.9 | 88.9 | 3.3 | 11 | 6.0 | Editor | Opens the editor menu as an inspector, to change settings, export the model and add, edit or delete components. See the [Editor Menu](/docs/menu_dialog/).
   right | 42.2 | 50 | 42.2 | 94 | 55.6 | Diagram | Drag to orbit the model, pinch to zoom, and double tap to frame the model again. Tap a part to see its card.
   bottom | 8.4 | 8.4 | 86.1 | 11.5 | 6.0 | Play | Plays and pauses the animation. See below for the other states of this button.
   bottom | 18 | 45 | 86.6 | 62 | 9.1 | Slider and time | Drag the slider to move to a time in the simulation. The number under it is the time in seconds, or what MOMDYN is busy with.
   bottom | 62 | 50 | 93.8 | 47 | 7.7 | Tabs | Switch between the Diagram and the Report.

The play button
---------------

MOMDYN builds the diagram, derives the equations of motion and runs the simulation for you as you make changes, so once
the model is ready the play button plays the animation, and pauses it while it is playing. Its other states are:

  - **Hourglass or spinner:** MOMDYN is working. If the work takes longer than a moment, a **Stop** button appears. After
    you stop, the play button becomes a **retry** arrow that starts the work again.
  - **Circled play:** shown when **Simulate automatically** is turned off in the editor. Tap it to derive the equations
    and simulate.
  - **Exclamation mark:** deriving the equations (in a circle) or the simulation (in a triangle) failed. Tap the button
    to read why.

Tap a part to see it
--------------------

.. image:: img/component_card.png
   :width: 200
   :alt: The Diagram with the frame E1 selected: its axes are outlined in yellow, the rest of the model is faded, and a card at the bottom shows its type and fields

On an iPhone, tap a part of the model, such as a mass, a rod or a frame, to select it. The rest of the model fades, and a
card slides up from the bottom with:

  - the name and type of the part (here, the frame **E1**), and its fields that are not at their defaults;
  - a close button (**x**) at the left, which also deselects the part. Tapping an empty area of the diagram does the same;
  - a **pencil** button at the right, which opens that component for editing;
  - when more than one part is drawn where you tapped, a **stack** button that steps through them. It reads, for example,
    "1 of 3" to VoiceOver.

On a wide screen, such as an iPad, tapping a part opens it in the editor beside the diagram instead of in a card.

Model warnings
--------------

If a model is valid but has something suspect in it, such as a parameter that nothing uses, a yellow **warning**
triangle appears beside the slider. Tap it to read the list. The model still works.
