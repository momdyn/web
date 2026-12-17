.. seo::
   :title: Export Models, Python, CSV and Plots – MOMDYN Export Guide
   :description: Share a MOMDYN model as one .mbdz file, and export the Python script, simulation data as CSV and plots as PDF from the editor on iPhone and iPad.
   :type: techarticle

Export
======

Export is in the `editor menu <menu_dialog.html>`_: open the editor from the Diagram, then tap **Export**. It uses the iOS share
sheet, so you choose where each file goes: Files, AirDrop, Mail, Messages and so on. A file is made at the moment you send
it, so it always matches the model as it is then.

.. image:: img/export_page.png
   :width: 200
   :alt: The Export page of the editor, with Share Model under Model, and Python Script, Simulation Data (CSV) and Plots (PDF) under Results

.. image:: img/export_share.png
   :width: 200
   :alt: The iOS share sheet after tapping Share Model, listing suggested people, apps such as AirDrop, Messages and Mail, and actions such as Save to Files

Model
-----

**Share Model** sends the model as one file with the extension ``.mbdz``. It holds everything the model needs, so you can
keep it as a backup, move it to another device, or send it to a colleague. When someone opens it in MOMDYN, or when you
choose it with **Import a Model**, the model is added to **My Models**. See `Import and My Models <import_dialog.html>`_.
You can also share a model from My Models: swipe it to the right.

An ``.mbdz`` file is a zip archive with two files in it:

  - ``manifest.json`` says what the file is: the format and its version, the app version, the model's name, and a checksum
    for each file.
  - ``model.json`` is the model's definition, the components and settings that you built.

A file from a newer version of the format is refused with a message to update the app, instead of being half read.

Results
-------

The three items under **Results** are what the model produced.

  - **Python Script** (``<model name>.py``) is code that runs the model on its own, outside the app. It contains the
    equations of motion and the simulation, and uses SymPy, SciPy and Matplotlib, so you can extend it on a desktop,
    for example to run many cases or to plot other quantities. It is available whenever the model can be built.
  - **Simulation Data (CSV)** (``<model name> simulation.csv``) is the time series that drives the animation. The first
    line is a header: ``Time``, then the generalized coordinates, then the generalized speeds. Each following line is one
    output time.
  - **Plots (PDF)** (``<model name> plots.pdf``) has one page for the generalized coordinates and one for the generalized
    speeds, the same plots as in the `Report <getting_started.html#report-view>`_.

The simulation data and the plots are available after the model has been simulated. Until then those two items are greyed
out.
