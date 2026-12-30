---
title: "Getting Started"
---

# Getting Started

This is a very barebones WIP tutorial, if you have any questions, feel free to join our [Discord](https://discord.gg/MXWb4W92ZH)!

Everything is subject to change, and sorry that it looks ugly.

<br><hr><br>

## Add things

Everything on a slide is a **node**. Pick one in the toolbar, or press **N** to see them all.

| Node       | What it is                             |
| ---------- | -------------------------------------- |
| Text       | Words. Double-click to edit.           |
| Image      | A picture from your assets.            |
| Shape      | A rectangle, ellipse, line or polygon. |
| Code Block | Code with colours.                     |
| Group      | A box that holds other nodes.          |
| 3D Canvas  | A 3D scene. See [3D](#3d).             |

## Move things

- **Click** to select. **Shift + click** to select more.
- **Drag** to move. Things snap into line.
- **Drag a corner** to resize. **Ctrl + drag** a corner to rotate.
- Select a few nodes to **align** them.

## Change how things look

Select a node and use **Properties**:

- **Transform**: position and size
- **Layout**: `free` or `grid`, plus background
- **Typography**: font, size, colour
- **Shape**: kind, fill, outline
- **Image**: picture and fit

**Animation** and **Event** are extras. Add them from Properties.

## Draw shapes

Press **P** for the Pen and click to place points. Press **Enter** to finish. Press **A** to move points later.

## Assets

Open **Assets** from the rail and drop files in. Then drag an asset onto the slide.

## 3D

1. Add a **3D Canvas**. It comes with a camera and a background.
2. Drag a 3D model from Assets onto it, or add a **3D Object** inside it.
3. Select the object and drag it around, or use its **transform** (position, rotation, scale).

On a 3D Object, **model** picks the shape: `box`, `sphere`, `icosahedron`, `triangle`, or your own model. You can also set its colour and a picture as its texture.

Models can be `.glb`, `.gltf`, `.fbx`, `.obj` or `.stl`.

Move the **camera** on the 3D Canvas to change the view.

## Variables

Save a value once, use it everywhere.

1. Click a field's name and pick **Custom**.
2. Click another field's name to use it there.

To mix one with text, pick **Syntax**: `Page {{ slides.index }}`. Number and colour fields don't need the `{{ }}`. Rename or remove variables in **Base → variables**.

Built in: `{{ slides.index }}` (from 1), `{{ slides.count }}`, `{{ deck.title }}`, `{{ deck.last_modified }}`, `{{ date }}`.

### Functions

Pick **Syntax** to see them all. Click one to add it.

| Function | Gives |
| --- | --- |
| `pick(#1A2338, #C96F4A)` | One of the list, chosen when the slide opens |
| `random(0, 255)` | A whole number, chosen when the slide opens |
| `at(slides.index, #1A2338, #C96F4A)` | The item at a position, counted from 1, then around again |
| `mix(#1A2338, #C96F4A, 0.5)` | A colour between two, from 0 to 1 |
| `rgb(26, 35, 56)` | A colour from red, green and blue, 0 to 255 |
| `hsl(220, 60, 30)` | A colour from hue, 0 to 360, then saturation and lightness, 0 to 100 |
| `round(3.14159, 2)` | 3.14 |
| `min(4, 9)`, `max(4, 9)` | The smallest, the largest |
| `clamp(300, 0, 255)` | The value, kept between two limits |

A new background each time: `{{ pick(#1A2338, #6B8A95, #C96F4A) }}`. Lists of the same length match, so a text colour with its own `pick` stays with its background.

The editor picks when you open a slide too, and keeps it while you edit.

## Linked nodes

Give nodes the same name in **Base → reference** and they stay in sync.

Same logo on every slide? Give it a reference, copy it and paste it on the other slides. To take it off one slide, delete it there.

Link a group and what is inside is linked too. Add, delete, move or reorder something in it, and every copy follows.

**Base → sync** picks what the copies share. Turn off **transform** to give each slide its own position.

## States

A state is another look for a node, like "big". It stores only what you change, so the rest follows **Default**.

1. Add one in **Base → states**.
2. Change the node. The label shows which state you're editing.
3. Click **Default** to go back.

To reset a change, open the state and click reset next to it.

To play a state, click **Place**. It becomes a bar on the timeline: drag it to move it, drag its ends to change its length, or click it to edit the state. **Start** makes the node begin in that state. You can also use an **Event**.

### Enter and Hover

Both are in the same **+** menu.

- **Fade in** and **Slide up** make a node arrive when the slide opens. You keep editing the finished slide. Drag the **Enter** bar to delay it, drag its ends to change its length, or click it to edit the look it starts from. It plays once, even if the node loops.
- **Hover** shows while the pointer is over the node and ends when it leaves. A hover **Event** on the node replaces it.

To make several nodes arrive one after another, select them, add an entrance, then set **stagger**: the time between one and the next, in slide order.

## Animation

1. Add **Animation** to a node.
2. Move the playhead.
3. Change something. Quartz saves a key.

Press play to watch. Set **loop** to repeat.

## Slide transitions

Select the slide itself, the top item in the hierarchy, and set **Transition**. It controls how the deck moves to that slide: `fade`, `push`, `magic` or `none`. Slides share one transition unless you unlink it in **Base → sync**.

`magic` carries each node over to the one with the same type and name on the next slide. A node with an **Enter** plays that instead.

## Events

Add **Event**, then pick **on** and **do**.

- **on**: click, hover, key, enter (slide opens)
- **do**: setState, toggleState, animate, seek, nextSlide, prevSlide, goToSlide

## Present

Click the **run** button at the top, then **Confirm** under **Local**.

## Keyboard shortcuts

**Mod** is **Ctrl** on Windows, **Cmd** on Mac.

### Editor

| Shortcut                  | What it does          |
| ------------------------- | --------------------- |
| Mod + K                   | Command palette       |
| Mod + Z                   | Undo                  |
| Mod + Shift + Z / Mod + Y | Redo                  |
| Mod + A                   | Select all            |
| Mod + C / X / V           | Copy / cut / paste    |
| Mod + D                   | Duplicate nodes/slide |
| Mod + M                   | Add a slide           |
| Mod + G                   | Group                 |
| Mod + Shift + G           | Ungroup               |
| Mod + Shift + L           | Lock / unlock         |
| Backspace / Delete        | Delete                |
| Esc                       | Deselect              |
| ← / →                     | Previous / next slide |
| P                         | Pen                   |
| A                         | Point                 |

### Canvas

| Shortcut            | What it does       |
| ------------------- | ------------------ |
| Arrows              | Nudge by 1         |
| Shift + arrows      | Nudge by 10        |
| Shift + click       | Add to selection   |
| Shift + drag corner | Resize, keep shape |
| Ctrl + drag corner  | Rotate             |
| Double-click text   | Edit text          |
| Mod + B / I / U     | Style edited text  |
| Esc                 | Stop editing text  |

### Pen

| Shortcut           | What it does         |
| ------------------ | -------------------- |
| Enter              | Finish shape         |
| Esc                | Finish, or leave Pen |
| Shift + drag       | Straight lines       |
| Alt + drag handle  | Bend one side        |
| Backspace / Delete | Delete points        |

### Lists and panels

| Shortcut      | What it does                          |
| ------------- | ------------------------------------- |
| ↑ / ↓         | Move up / down                        |
| ← / →         | Close / open a group (Hierarchy)      |
| Enter         | Pick                                  |
| Esc           | Leave                                 |
| Shift + click | Select a range (Hierarchy)            |
| Shift + ← / → | Move playhead 1s (0.1s without Shift) |
