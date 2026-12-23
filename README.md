# Manifold

**[Open it in your browser →](https://thomas-j-fish.github.io/manifold/)** — nothing
to install, no account, works on a Chromebook.

A graphing calculator, mathematics workbench and simulation studio, as a
desktop app **and** as a web page. Everything runs on your own machine —
offline, with no account, no telemetry and no subscription. A project file is
plain JSON you can read, diff and keep in git.

![Manifold](docs/screenshots/graphing.png)

---

## Getting started on a Mac

Double-click **`Build Manifold app.command`**.

It installs the dependencies, builds the app, wraps it as `Manifold.app`, and
launches it once to check that it works. When it finishes, drag
`dist-app/Manifold.app` into your Applications folder. After that it opens by
double-clicking, like any other app, with no Terminal window.

The first build takes a few minutes, mostly downloading the Electron runtime.
Later builds take a few seconds.

If you would rather run it from the source while editing, double-click
**`Run Manifold from source.command`** instead, or use `npm start`.

`electron-builder` also works, if you would rather have a `.dmg`:

```bash
npm install && npm run build     # both halves matter — see below
npx electron-builder --mac
```

Note the layout that makes this work. The renderer builds to **`out/renderer`**
and the main process to **`out/main`**, *not* to `dist/` — because `dist/` is
electron-builder's own default output directory, and electron-builder excludes
its output directory from the package it is building. Putting the renderer
there means it is silently dropped, and the app launches into a black window
reading "Not found": the protocol handler's 404, rendered as text. `dist/` is
left free for the installer artefacts, and `package.json`'s `build.files`
lists exactly what belongs in the bundle.

> Manifold is not code-signed with an Apple developer certificate, so the first
> time you open it macOS may say it is from an unidentified developer.
> Right-click the app and choose **Open**, then confirm. You only have to do
> that once. The build script does apply an ad-hoc signature, which is what
> Apple Silicon requires in order to run the app at all.

## On Windows or Linux

```bash
npm install
npm start
```

Everything except the `.app` packaging is cross-platform.

---

## In a browser, with nothing to install

```bash
npm install
npm run build:web       # a static site in out/web
npm run preview:web     # or serve it locally on :4173
```

`out/web` is plain static files — no server, no database, no accounts — so it
can be dropped on any static host. A GitHub Actions workflow
(`.github/workflows/deploy-web.yml`) publishes it to GitHub Pages on every push
to `main`, running the type check and the tests first so a broken build is
never the live one. Turn it on once under **Settings → Pages → Source → GitHub
Actions**; nothing else needs configuring.

Assets are emitted with relative paths, so the same build works from
`example.com/`, from `user.github.io/manifold/`, or from a folder on a memory
stick.

**What changes in a browser.** The application is the same code; only the shell
differs. A web page has no native menu, so File/Edit/View/Tab/Run/Help are drawn
in the window and send the same commands the Electron menu sends. Saving uses
the File System Access API where the browser has one — in Chrome and Edge, Save
writes back to the file you opened, exactly as on the desktop — and falls back
to a download and a file picker in Firefox and Safari.

**Two things the desktop version does not have:**

- **It remembers.** The project is kept in the browser's own storage and comes
  back after a refresh or a closed tab. It is a safety net rather than a save:
  work restored this way is marked unsaved on purpose, because it lives in
  exactly one place nobody chose, and clearing site data deletes it.
- **File → Share as a link.** The entire project is compressed into the link
  itself, so anyone who opens it gets your exact scene — every tab, every
  slider, every component value — with nothing hosted anywhere. The project
  travels in the URL *fragment*, which browsers never send to the server, so
  even a hosted copy of Manifold never receives what anyone built. A recipient
  gets their own copy; their changes do not come back to you. It opens in new
  tabs beside whatever they were already working on, and opening the same link
  twice goes back to the copy they have.

**Putting a scene in another page.** Add `?embed=1` before the `#` of a shared
link and the page shows that scene with no menus or panels round it:

```html
<iframe src="https://thomas-j-fish.github.io/manifold/?embed=1#p=…"
        title="Series circuits" loading="lazy"
        style="width:100%;height:520px;border:0"></iframe>
```

- **Controls** opens the scene's settings, **Reset** puts the scene back, and
  **Open in Manifold** takes it to the full app as it stands, beside the
  reader's own work. Every scene on a page opens into the same window.
- Nothing in this view is saved, and it never reads or changes the work a
  reader has saved in Manifold. Refreshing the page starts it again.
- A scene with several tabs gets a button for each. The clock appears only if
  something in the scene moves.
- `&controls=1` starts with the settings open.
- The wheel scrolls the page; hold ⌘ or Ctrl, or pinch, to zoom the plot.
- About 520 px high and at least 640 px wide suits most scenes. It works on a
  phone, but there is little room left for the plot.
- If the page puts a `sandbox` attribute on the frame, it needs
  `allow-scripts allow-same-origin allow-popups`.
- `public/_headers` forbids framing. GitHub Pages ignores that file; to host
  the app on Netlify or Cloudflare Pages and still embed it, change
  `frame-ancestors 'none'` there to the address of the site with the lessons.

One limit, which was there before any of this: all of a browser's Manifold
windows share one remembered session. If two are open at once with different
work in them, the one changed last is what comes back.

There is no sign-in, and that is a design decision rather than a missing
feature. Accounts would mean a server, a database, personal data, and — since
this is aimed at students — the whole of the ICO's Children's Code. Local
storage plus a shareable link covers what accounts would have been used for,
for nobody's data and nobody's money.

---

## What is in it

The workspace is a set of tabs. Each tab is an independent canvas with its own
mode, viewport, expressions, parameter sliders and clock, and the whole
workspace saves to a single `.manifold` file.

### Starting a tab

The **+** at the right-hand end of the tab strip — or **⌘T**, or **Tab → New
Tab** — opens a picker grouping all twenty-eight modes under six subjects, with a line of description each.
Pick one and that tab opens configured for it: a Monte Carlo tab arrives with
GBM already set up and a seed, a Statistics tab with a standard normal framed
and its tail controls ready, a Linear Algebra tab with the identity matrix and
the transformation slider at zero. From there you change what you want. That is
the whole of "creating a project from scratch" — the examples under **Help →
Load an Example** are the same tabs with their fields filled in, so opening one
next to a blank tab of the same mode shows exactly which fields carry the idea.

The **+** in the toolbar does the same thing. **New Project** (**⌘N**, or
**File → New Project**) is the different one: it clears the workspace and starts
over, and it asks before discarding anything unsaved.

### Universal to every tab

**Expressions.** Type ordinary notation — `a*sin(b*x)`, `2x + 1`, `sqrt(x^2+1)`
— and see it typeset underneath as you go. Pasted LaTeX is converted
automatically, so `\frac{x}{2}` and `\sin\left(x\right)` both work. Around 90
functions are available; the `ƒ` button in the toolbar lists them all.

**Parameter sliders.** Use any letter you have not defined and Manifold offers
to make a slider for it. Drag it and every dependent plot redraws immediately.
Each slider can also be handed to the timeline, with its own sweep period and
direction, so several parameters can animate against one clock at different
rates.

**A shared clock.** Play, pause, scrub, loop or ping-pong. It drives parameter
sweeps, the matrix interpolation, particle advection, PDE playback, the Riemann
subdivision count and the Taylor order — everything animatable in the tab moves
against the same timeline.

### The twenty-eight modes, in six subjects

Modes are filed under **Mathematics**, **Physics**, **Chemistry**, **Computer
Science**, **Data & Computation** and **Finance** — the two levels the new-tab picker and the examples dialog both
use. The boundaries are conventions rather than facts: thermodynamics is taught
in both physics and chemistry departments and is filed under Chemistry here,
and Monte Carlo is as much a computational method as a mathematical one. Where a
mode could sit in two places it is filed under the subject you would look in
first.

| | |
|---|---|
| **Graphing** | Functions, parametric curves, polar curves, implicit relations, shaded inequality regions, lists of points and sequences, from a rule in n or from the term before, with their running totals. Optional overlays for the derivative, a shaded definite integral, and automatically located roots and turning points. Axes can be given names and units, or left without numbers for a sketch; a curve can start and stop where a slider says; and labels can be put anywhere, with values in them that keep up with the sliders. |
| **Statistics & Probability** | Twenty distributions with exact densities, cumulative functions and quantiles. Shade a tail from a probability to get the critical value, or from a value to get the p-value — and drag the shaded edge directly on the plot. Paste sample data for a histogram, a kernel density estimate and t-, z-, correlation and normality tests. |
| **Linear Algebra** | A transformation sandbox that interpolates from the identity while the grid, unit square, basis vectors and eigenvectors deform with it. A 3D version of the same. Planes plotted in space with their exact line or point of intersection computed and classified. A matrix calculator with determinant, inverse, rank, RREF with steps, and eigenvalues. |
| **Monte Carlo & Simulation** | Geometric Brownian motion, Ornstein–Uhlenbeck, Merton jump diffusion, Heston stochastic volatility, a random walk, and any SDE you write yourself. Percentile fan charts, terminal distributions, convergence plots, VaR and expected shortfall, barrier probabilities, antithetic variates — all from an explicit seed saved with the project, so every run is reproducible. |
| **Calculus & ODEs** | Derivatives, second derivatives, adaptive-quadrature integrals, Riemann sums under five rules with the error against the exact value, Taylor series to order 20, slope fields with integral curves, and phase portraits with nullclines and classified equilibria. |
| **Dynamical Systems** | Cobweb diagrams for five iterated maps with fixed points marked stable or unstable, orbit diagrams with a Lyapunov exponent strip underneath, and smooth-coloured Mandelbrot, Julia, Burning Ship, Tricorn and Multibrot sets. Double-click the Mandelbrot to get the Julia set for that point. |
| **Vector Fields & PDEs** | Arrow grids, streamlines and animated particle advection over any field you type, with divergence, curl and magnitude available as a background. The heat and wave equations on a line, solved by finite differences with automatic CFL substepping and played back over time. |
| **Data & Regression** | Import or paste a CSV. Fit a line, a polynomial to degree 10, or one of six nonlinear families by Levenberg–Marquardt. Standard errors, p-values, R², adjusted R², RMSE, AIC, BIC, a delta-method confidence band and a residual panel. Several columns can share the plot, each with its own fit. Readings can have error bars, and the steepest and shallowest lines through them give the uncertainty in a gradient. |
| **Mechanics Sandbox** | Build an experiment from masses, anchors, rigid rods, ropes, springs, ramps, pulleys and pushes, then run it. Constraints are solved with Lagrange multipliers, so the tension in a rod and the normal force under a block are exact readouts rather than estimates. Every force has an arrow with its size, on one scale for the whole run, laid out apart, split into parts, or tip to tail, with the resultant and the other half of each pair. Masses collide, with momentum before and after set out as a table; springs can be stretched past their limit; and bars show how the energy is shared between the stores, the thermal one included. Record any quantity live, against time or against another, and read the governing equation beside the chart. |
| **Electronics Sandbox** | Wire up cells, power supplies, resistors, lamps, switches, capacitors, inductors, diodes, LEDs, fuses, thermistors, LDRs and meters on a grid, drawn with the symbols school courses use. A lamp's filament heats up and its resistance with it. Solved by modified nodal analysis with companion models for the reactive parts and Newton–Raphson for the junctions — the same method SPICE uses. Watch the charge flow round the loop — wires included, in either the conventional or the electron direction — colour the wires by potential, and plot any voltage, current, power, charge or energy against time, or one reading against another. Or do it by hand: put a dial beside the meters, press Take a reading, and build the table and the graph a point at a time. |
| **Magnets & Charges** | Put bar magnets, solenoids, wires and iron on a board and drag them about. The field lines are contours of the vector potential, so they crowd exactly as much as the field is strong; iron is magnetised by whatever is near it; and the push on each piece is summed from the field that is drawn. Let the pieces go and they slide together or apart. Plot a line with a compass and a pencil. Charges and plates on a board of their own, with lines of equal voltage, and static electricity: electrons rubbed from one thing to another, charged balls on threads, and a dome that charges until the air gives way. |
| **Motors, Generators & Transformers** | A wire pushed out of a magnet, with the left hand's three fingers marked. A coil that is a motor when it is fed and a generator when it is turned, through a split ring or slip rings. A magnet and a coil, with the current always pushing back. A loudspeaker that is a microphone the other way round. A transformer, solved as a circuit with one iron core, so that it needs ac without being told to. And the National Grid, where only the current heats the cables. |
| **Rays, Lenses & Colour** | A bench seen from above, with a ray box, mirrors smooth and rough, blocks, prisms and thick lenses to shine it at. Every ray is followed exactly about the normal where it lands, white light comes apart by itself, the angles are marked and can be written down as readings, and the wavefronts can be drawn to show why light bends. Lens ray diagrams with the usual symbols and the three usual rays. What filters and surfaces do to colour, worked out wavelength by wavelength. And earthquake waves bent through the real Earth, with a seismometer to put anywhere on it. |
| **Heating & States of Matter** | Particles that attract one another, so that they pack into a solid, melt, boil, condense and freeze without being told to, with a heater to turn up and down as they go. A block or a beaker with a heater, a joulemeter and a thermometer, for ten real substances, through melting and boiling, with the particles alongside. Heat through two walls to compare. And bodies warmed and cooled by radiation alone, the Earth among them. |
| **Atoms & Nuclei** | Build an atom from protons, neutrons and electrons, and see it named as an isotope or an ion. An electron lifted between the levels of hydrogen and falling back. Alpha particles followed past one gold nucleus, and two thousand a second at a sheet of gold leaf. A source, an absorber and a detector whose counts wander as real ones do. Nuclei that decay at random and halve all the same. Decay equations, the fourteen steps from uranium to lead, and chain reactions neutron by neutron, with control rods to move as they run. |
| **Ripples & Particle Waves** | A ripple tank from above and from the side: straight waves or round ones, bent by shallow water, turned back by a barrier, spreading out of a gap, with a ruler along the edge to measure them by. And the particles of the air, a rope and a pond, shaken as a wave goes through and left where they were. |
| **Moments, Pressure & Orbits** | A beam to balance with weights and distances, let go of to see. Crowbars, wheelbarrows and fishing rods, and trains of gears that really mesh. A tank whose pressure grows with depth, with a gauge to lower into it and holes to prove it. Blocks of anything in anything, floating or sinking as the liquid's own push decides. And satellites and planets at their real distances and speeds, or at the wrong speed, to see what happens. |
| **Quantum Mechanics** | Build a potential from wells, barriers, steps, parabolas and fields, or type V(x) yourself, and then solve it four ways. The energy ladder and its wavefunctions, by exact diagonalisation of the tridiagonal Hamiltonian. A Gaussian wavepacket propagated by Crank–Nicolson, which is unitary, so probability is conserved to rounding rather than leaking. Transmission against energy by transfer matrix, drawn against the closed form where one exists. And the two-dimensional problem — a box, a circular well, a trap — where degeneracy comes from. |
| **Periodic Table** | All 118 elements, shaded by any property: radius, electronegativity, ionisation energy, melting point, density, year of discovery. Click one to open it up — the nucleus and its shells, or the actual hydrogen-like orbital the outermost electrons are filling, with its nodes. Full electron configurations, generated from the Aufbau order and the twenty elements that break it. |
| **Waves & Optics** | Waves on a string, a mass–spring chain, air, water or light, each with its own honest dispersion relation, run by leapfrog finite differences with fixed, free or absorbing ends and a change of medium anywhere along it — so the reflected and transmitted amplitudes come out of the integration rather than out of a formula. Diffraction from any arrangement of slits by summing the Rayleigh–Sommerfeld integral over the aperture, which gives the near field as well as the far one and a diffraction grating as readily as Young's two slits, with the pattern shown as a photograph of the screen. And ray tracing through lenses, prisms and mirrors by exact vector Snell refraction, with the lens equations printed beside it for comparison — where the rays disagree with them, the rays are right. |
| **Signal Processing** | The spectrum of a signal you type or paste, with five window functions and the leakage each one trades for resolution. A spectrogram, where the window length is the uncertainty principle made adjustable. Butterworth and Chebyshev filters designed through the analogue prototype and the bilinear transform with tangent pre-warping, shown as poles and zeros on the z-plane beside their Bode response — build an RC low-pass in the electronics sandbox, put 1/2πRC in here, and it is the same curve. And aliasing, by undersampling a tone on purpose and reconstructing what the samples actually contain. |
| **Geometry & Constructions** | Compass and straightedge, with the figure held together as you move it. A construction is a dependency graph, not a drawing: a free point carries coordinates and everything else — a midpoint, a circle through a point, the crossing of two circles — is a rule, so dragging a vertex takes the whole figure with it and a construction that holds in one position holds in all of them. Conic sections sampled straight from the focus-directrix definition, with the ellipse's string property and the hyperbola's difference property printed beside them as *results* rather than as the definition used to draw them. Reflections, rotations, translations and dilations applied to whole objects, so a reflected circle is a circle. And loci: drive one point along its path and watch where another one goes, found by re-evaluating the figure at every step rather than by algebra, so it works for constructions nobody anticipated. |
| **Number Theory & Cryptography** | Integer arithmetic, done exactly — `bigint` throughout, no tolerance anywhere, every number on screen checkable with a pencil. The multiplication table of ℤ/n with the units lit and the zero divisors dimmed, the order of any element and whether it generates the whole group. Euclid as the sequence of divisions it actually is, with the rectangle tiled by squares that makes it geometry, and the same divisions read backwards for Bézout — which is where a modular inverse comes from, and therefore where RSA's private exponent comes from. The sieve animating one prime's pass at a time, with π(x) against x/ln x. Fermat's test and Miller–Rabin side by side on the same number, with the sequence of squarings shown and a count of how many bases each is fooled by — run it on 561 and watch Fermat fail to notice a composite whatever base it is given. RSA end to end on numbers small enough to follow, then broken by factoring the modulus in front of you. And the patterns: the Ulam spiral with its unexplained diagonal streaks, the quadratic residues mod p, and the divisor landscape where τ, σ and φ turn out to lie on rays. |
| **Algorithms** | Sorting, searching and pathfinding, animated one operation at a time. Each family is a single goal with interchangeable ways of reaching it — nine ways to order an array, four to find a value in one, six to cross a map — so swapping the algorithm and watching the same goal met differently is the comparison the mode is built around. The code is on screen in Python, C, C++, Java and JavaScript, line-aligned so the executing line stays highlighted whichever you are reading; the Python is editable and is what actually runs, on a small interpreter written for the purpose because the renderer forbids `eval` outright and would not be a script host if it did. Every comparison, read, write and exchange the program makes is counted as it runs, which is what drives the animation *and* the analysis: the quoted complexity sits beside a curve fitted to measurements of that very program at eight sizes, so a bound is checked rather than asserted — and code you wrote yourself, which has no textbook analysis to quote, still gets the fit. Run quicksort on an already-sorted array and watch the exponent go from 1.1 to 2. |
| **Loan Interest** | A debt marched month by month: the remaining capital, the interest charged each month, and what it all adds up to. Rates are piecewise, so a fixed period ending partway through is the normal case rather than an awkward one — and because the schedule is computed rather than looked up, the annuity formula's assumption of a single rate never has to hold. Interest can be paid each month, in which case the balance falls by exactly the capital payment and the rate decides the cost rather than the term; or added to the debt, in which case it compounds and a payment below the monthly interest never clears it at all — which the mode says outright rather than drawing as a slow decline. Either the payment or the term is the input and the other is the answer: fix the payment and read the term off the chart, or say fourteen years and ten months and the mode solves for the capital that needs — by bisection on the schedule itself, so a piecewise rate and a one-off overpayment are handled where no closed form inverts. Sliders for the balance, the payment and each rate, each with a typed box beside it, since fifteen percentage points across a few hundred pixels cannot be dragged to 1.09% on purpose. The term, the total interest and the jump at a rate change all update live. |
| **Optimisation** | A linear program with its feasible region drawn and the simplex path traced across it one pivot at a time, with the shadow prices read off the final tableau and checked against the dual. Gradient descent, momentum, Nesterov, Adam and Newton on any surface you type, with the path drawn over the contours — the fastest way to understand why anyone bothered inventing momentum. And constrained optimisation, where the multiplier condition is drawn as two arrows lying on the same line rather than asserted, because the extremum is found by searching along the constraint curve and ∇f = λ∇g is then *checked*. |
| **Chemical Reactions** | Type a reaction network and it becomes a system of ODEs by mass action, integrated with rate constants on sliders. Nothing in it knows what an equilibrium is: the flat line at the end is where the forward and reverse rates happened to balance, and K = kf/kr is measured off the result. Disturb a settled system and watch Le Chatelier's principle happen. Titration curves solved from the exact charge balance at every volume, so the buffer plateau and the jump at equivalence are consequences of Ka rather than a drawn shape — and equivalence lands at pH 8.7 for a weak acid, not at 7. Arrhenius temperature dependence, plotted as ln k against 1/T where the slope is −Ea/R. |
| **Thermodynamics & Kinetic Theory** | A box of hard discs that collide elastically with each other and with the walls, and nothing else. Temperature is read from the speeds, pressure from the momentum the walls receive, and PA/NkT comes out at one because it has to. Start every particle at exactly the same speed and watch the histogram find Maxwell–Boltzmann on its own. Move the piston and the gas heats — a wall coming towards a disc sends it back faster — with no adiabatic formula anywhere in the calculation. PV cycles you define, accounted for leg by leg by the first law, so a Carnot loop's efficiency comes out at 1 − Tc/Th from work over heat. And the ideal gas law as a straight-line fit to pressures measured at six box sizes, with the small excess above NkT that real discs of finite size actually have. |

**Help → Load an Example** opens a hundred and nineteen worked examples, grouped by subject and then by mode,
with at least three for every mode — from Lissajous
figures to the Heston model to the logistic map's route to chaos to a double
pendulum that never repeats itself to a wavepacket tunnelling through a barrier
it does not have the energy to cross to a prism that cannot let light out.

#### The two sandboxes

Both work the same way. The left half is a bench you build on; the right half is
the instruments watching it. Pick a piece from the toolbar, click to place it,
select it to set what it is made of, then press play.

Everything you build is the state at **t = 0**, so moving a mass or changing a
resistor rewinds the clock and recomputes the run from the beginning. That is
what makes the timeline scrubbable: the trajectory is a deterministic function
of the scene, so dragging back to two seconds shows exactly what it showed the
first time. A live stepper could not promise that, and a measurement you cannot
return to is not a measurement.

The **governing equations** panel underneath the chart names the arrangement if
it is one of the standard ones — a simple pendulum, an Atwood machine, a series
RLC — and prints the equation, the derived quantities and, where a closed form
exists, a dashed curve over the simulated trace. Watching those two part company
is the point: release the pendulum past twenty degrees and the small-angle
prediction visibly drifts out of step, which is the sin θ ≈ θ approximation
failing in front of you. Where no standard form applies, the panel says so and
gives the general statement instead of a formula that nearly fits.

What the mechanics engine deliberately does not do: bodies are point masses
rather than rigid bodies, so a rod is a massless constraint between two masses
and a compound pendulum is built as a chain; a body rests on one surface at a
time, not wedged into a corner between two; masses meet each other as smooth
discs, so nothing spins, and an impact takes no time, so it has an impulse but
no force to plot; and past its limit of proportionality a spring follows one
typical curve, not any particular spring's. The limits are stated because
knowing where a model stops is part of using it.

Nor does the electronics bench do everything. A lamp's filament is warmed by the
current and cooled by radiation, with a tenth or so conducted away, and it burns
out only where tungsten would melt; real lamps vary, and fail sooner. Nothing
else heats up: a resistor or a length of wire keeps its resistance however much
current is put through it. A thermistor is at the temperature of the room, and
an LDR answers a change of light at once.

The magnets board is a slice through pieces that carry on straight down into it,
so fields and forces fall away with distance a little more slowly than those of
real bar magnets, and its iron never saturates. Charges stay where they are put,
as on plastic, except on the dome, which is treated as metal. Its sparks come at
the voltages measured for real sphere gaps to within a tenth.

Light on the bench is rays only, so nothing there diffracts, and the lens diagram
is of a thin lens. Earthquake waves run through the standard average Earth and
arrive within one and a half per cent of the published times; the ring that P waves miss
begins a few degrees early, because creeping round the edge of the core is left out.

The particles that melt live in a flat world of a few dozen, so their gas is ten
times less dense than their liquid rather than a thousand, and they melt over a
range of temperatures rather than at one. Beside a real substance, they are given
the same share of each stage as it has had, and the thermometer is the substance's.
The walls have no windows, and the Earth has one layer of air.

Nuclei are drawn thousands of times too large for their atoms. The absorbers stop
what tables say they stop, but nothing is scattered on the way, so a real count
behind thick lead is a little higher. The chain reaction is flat and slowed to a walk.

The ripple tank does not lose any height to friction, and shows it larger than life;
its waves go at the speed that depth, frequency and surface tension give real ones.

Levers and gears waste nothing, holes in a tank do not narrow their jets, a floating
block stays level as it bobs, and an orbit feels one body's gravity and no other's.

Energy lost to friction, drag, damping and impacts is added up as it happens,
with the same integration weights as the motion, rather than found by
subtraction. That the total stays level is therefore something each run shows,
not something the bars assume.

| | |
|:--:|:--:|
| ![Statistics](docs/screenshots/statistics.png) | ![Monte Carlo](docs/screenshots/monte-carlo.png) |
| Interactive tails and exact critical values | Fan charts and terminal distributions |
| ![Calculus](docs/screenshots/calculus.png) | ![Planes](docs/screenshots/planes.png) |
| Derivatives, integrals and critical points | Planes meeting at a computed point |
| ![Bifurcation](docs/screenshots/bifurcation.png) | ![Mandelbrot](docs/screenshots/mandelbrot.png) |
| The route to chaos, with its Lyapunov exponent | Smooth-coloured escape times |
| ![Mechanics](docs/screenshots/mechanics.png) | ![Circuits](docs/screenshots/circuits.png) |
| A pendulum, and where the small-angle formula fails | An RC circuit charging, beside τ = RC |
| ![Quantum](docs/screenshots/quantum.png) | ![Chemistry](docs/screenshots/chemistry.png) |
| A wavepacket split by a well it has just crossed | Carbon, opened up into its 2p orbital |

---

## How it works

A few decisions are worth knowing about if you plan to read or change the code.

**Expressions are compiled, not interpreted.** math.js does the parsing — it is
excellent at it — but its evaluator costs a few microseconds per call, which is
an order of magnitude too slow for 4000 points redrawn while a slider is
dragged. `src/core/math/compile.ts` walks the parsed tree once and builds a tree
of JavaScript closures with every variable already resolved to an array index.
That is roughly 20–40× faster.

It is deliberately *not* `new Function` on a generated string. Codegen would be
a little faster still, but it would force `script-src 'unsafe-eval'` into the
app's Content-Security-Policy for the sake of a few percent. Closures need no
such exemption, so the renderer keeps a strict policy — and the built app
asserts that at startup by checking that `eval` genuinely throws.

**The renderer is served over a custom scheme, not `file://`.** A `file://`
document has an opaque origin, which breaks ES modules, module workers and any
meaningful CSP all at once. `electron/protocol.ts` registers `app://manifold`
as a standard, secure scheme and serves the built assets from it, so the window
behaves the way a web page does.

**Plots are sampled in screen space.** Uniform sampling wastes points on the
flat parts of a curve and still misses the corner of a cusp, and it cannot tell
a steep segment from a vertical asymptote — which is why so many plotters draw
`tan(x)` joined across its poles. `src/core/math/sampling.ts` refines wherever
the polyline visibly bends and uses three independent signatures to decide
whether a jump is a pole, a step discontinuity, or just a steep line.

**Statistics are computed, not approximated.** Every distribution supplies its
density, cumulative function and quantile as three separate implementations
rather than deriving the last two numerically. That is more code and it buys
accuracy where it matters: a tail probability of 1e-12 comes out right, which is
exactly the regime a p-value lives in.

**Long computations are sliced, not blocked.** A full-window Mandelbrot at high
iteration counts is hundreds of millions of operations. Rather than move it to
a worker — which would mean serialising the palette, the parameters and the
buffer, plus a second copy of the maths — it is cut into slices sized to a
per-frame time budget that adapts to whatever the machine managed last frame.
The picture appears progressively and the interface never stops responding.

**Quantum problems are separated, not brute-forced.** The two-dimensional
Schrödinger solver does not diagonalise the 3300×3300 grid Hamiltonian. Its
low-lying levels sit within a thousandth of the spectral range, which is the
regime where Krylov methods crawl — the first version used Lanczos and reported
a ground state nearly twice the true one, with the degeneracies of a square box
split by forty per cent. Every shape offered has a symmetry instead: a
separable potential is two one-dimensional ladders whose energies add, and a
circular well is one radial problem per angular momentum. Both reduce to the
same tridiagonal eigensolver the 1D mode uses, exactly and in milliseconds, and
degeneracies come out as degeneracies rather than as two nearly-equal numbers.

**Element data is derived where it can be.** The measured properties are a
table; the electron configurations are not. A configuration written out 118
times has 118 chances to be wrong and no way to notice, so they are generated
from the Aufbau order plus the twenty elements that break it — and then checked
by arithmetic that cannot be fudged: the electrons have to add up to the atomic
number, every time, and no subshell may hold more than it can.

**Randomness is seeded.** Nothing calls `Math.random`. Every stochastic path
comes from xoshiro128\*\* seeded by a string saved in the project file, so
reopening a project and pressing play gives back the identical ensemble.

---

## Layout

```
electron/            main process — window, menu, IPC, custom protocol, self-test
src/
  core/
    math/            the mathematics, with no UI dependencies at all
      compile.ts       expression → closure tree
      specfun.ts       gamma, beta, erf, incomplete integrals, normal quantile
      distributions.ts twenty distributions, exact pdf/cdf/quantile
      stats.ts         descriptive statistics, histograms, KDE, hypothesis tests
      linalg.ts        LU, QR, RREF, eigenvalues, plane intersections
      numeric.ts       quadrature, root finding, RK4, Dormand–Prince
      sampling.ts      adaptive plot sampling, marching squares
      simulate.ts      SDE ensembles, quantile bands, risk measures
      fitting.ts       least squares, Levenberg–Marquardt, CSV parsing
      fields.ts        vector fields, streamlines, heat and wave equations
      fractals.ts      escape-time sets, orbit diagrams, Lyapunov exponents
      random.ts        seeded xoshiro128** and the variate generators
      fft.ts           radix-2 FFT and the window functions
      signal.ts        spectra, spectrograms, filter design, sampling
      optimise.ts      two-phase simplex, descent methods, Lagrange multipliers
      geometry.ts      construction graphs, conics, transformations, loci
      numbers.ts       exact integer arithmetic on bigint: Euclid with its
                       steps, deterministic Miller-Rabin, factorisation,
                       the arithmetic functions, Legendre and Jacobi, RSA
    cs/
      pylite.ts        a Python subset: tokeniser, parser, tree-walking
                       interpreter, instrumented so the same source drives
                       the animation and the operation counts
      algorithms.ts    the catalogue — nineteen algorithms, their analyses,
                       and the line-alignment for four more languages
      trace.ts         a run turned into a scrubbable timeline; and the
                       counting pass used for the complexity fit
      complexity.ts    log-space curve fitting against the standard classes
      datasets.ts      seeded arrays and road networks, so a measurement
                       compares sizes rather than generators
    physics/
      mechanics.ts     constrained point masses by Lagrange multipliers, with
                       impacts, pushes and an account of the energy
      forces.ts        a stored moment taken apart into its separate forces
      energy.ts        which stores a run uses, and one scale for them all
      circuit.ts       modified nodal analysis, companion models, Newton
      filament.ts      a lamp heating up, from the published figures for tungsten
      magnets.ts       everything as sheets of current: fields, forces, iron
      charges.ts       Coulomb's law, field lines, threads, and a spark gap
      machines.ts      BIl and −dΦ/dt: motors, generators, transformers
      optics.ts        rays followed through mirrors, blocks, prisms and lenses
      colour.ts        light, filters and surfaces, wavelength by wavelength
      earth.ts         P and S waves through the standard Earth
      particles.ts     a flat box of particles that attract, and a heater
      boxRun.ts        the same, with every moment kept
      heating.ts       mcΔθ, mL, walls, and the balance of radiation
      nuclei.ts        isotopes, ions, the levels of hydrogen, and decays
      rutherford.ts    alphas past one nucleus, and through a foil
      radiation.ts     what stops alpha, beta and gamma, and how many are counted
      chain.ts         fission, neutron by neutron
      ripples.ts       a ripple tank on a grid, and particles in a wave
      turning.ts       moments, levers and gears
      fluids.ts        pressure, jets, and a block let go in a liquid
      orbit.ts         going round, or not, under one body's gravity
      views.ts         what a mode made of several pictures can be set to
      quantum.ts       tridiagonal eigenstates, Crank–Nicolson, transfer matrix
      waves.ts         leapfrog FDTD, Rayleigh–Sommerfeld, exact ray tracing
      thermo.ts        hard-disc gas, measured pressure, PV cycles
      analytic.ts      recognises the textbook set-ups and names them
      linsolve.ts      dense LU, used by every solver above
    finance/
      loan.ts          amortisation schedules, piecewise rates, overpayments,
                       and the inverse: the payment that clears a debt in a given term
    chemistry/
      table.ts         118 elements of measured data, generated once
      elements.ts      configurations, layout and hydrogen-like orbitals
      reactions.ts     mass-action networks, equilibria, titration, Arrhenius
    expressions.ts   where a curve starts and stops, sequences, error bars,
                       labels with values in them
    share.ts         links and the autosave; opening one beside the other
    embed.ts         what a scene inside another page does differently
    store.ts         the whole document, in one zustand store
    serialize.ts     the .manifold format, with forgiving migration
  plot/scene.ts      declarative 2D scene description and its canvas renderer
  plot/solid.ts      boxes, wires and arrows in space, as layers for it
  modes/             one panel + one surface per tab mode
  components/        shell, controls, inputs, plotting surfaces
out/
  main/              compiled main process        (git-ignored)
  renderer/          compiled interface           (git-ignored)
tools/
  make-app.js        wraps the build as a macOS .app bundle
  smoke.js           drives the real app through every mode and screenshots it
  web-smoke.js       the same for the web build, over real HTTP in a browser
  shot.js            one screenshot of one mode, for looking at
tests/               numerical and document-format tests
```

## Development

```bash
npm run dev          # Vite dev server on :5273
npm start            # build, then launch Electron
npm test             # numerical, format and rendering tests
npm run typecheck    # both tsconfigs
npm run smoke        # end-to-end: launches the app, drives every mode
npm run smoke:web    # the same against the web build, in a real browser
npm run make-app     # build the macOS bundle (macOS only)
npm run clean        # remove out/, dist/ and dist-app/
npm run icon         # regenerate the icons from build/make-icon.py
```

The test suite checks results against closed forms, published tables and
identities that must hold exactly — never against what the code happened to
print. `npm run smoke` launches the real application, visits every mode, asserts
that each canvas actually painted something, and leaves a screenshot of each in
`test-shots/`. On Linux it needs a display: `xvfb-run -a npm run smoke`.

Building the macOS bundle runs a third layer: `tools/make-app.js` launches the
app it has just packaged with `MANIFOLD_SELFTEST` set, and the app runs thirteen
checks on itself from inside the bundle — that the renderer mounted, that the
preload bridge is exposed, that the plot actually painted, that the stylesheet
and maths fonts were found at their repackaged paths, and that `eval` genuinely
throws, which is how the strict Content-Security-Policy is asserted rather than
assumed. If any of them fail the build stops and says which.

---

## How this was built

Manifold was written with Claude, working from my specification. I designed the
product, chose what should be in it and how each part ought to behave, set the
standard that every piece of mathematics be tested against a closed form rather
than against recorded output, and tested and verified the result. I did not
type the code line by line, and it seems worth saying so plainly rather than
leaving anyone to wonder.

What that means in practice: the physics and the numerics are checked against
textbook results — the exact large-amplitude pendulum period via the elliptic
integral, `2m₁m₂g/(m₁+m₂)` for an Atwood machine, `g(sin α − μ cos α)` on a
slope, a hand-solved Wheatstone bridge, RC, RL and RLC time constants, a
bisection-solved diode operating point. Every one of those tests was checked to
fail when the corresponding physics was deliberately broken, because a test
that passes against a bug is worse than no test at all.

## Licence

MIT — see [LICENSE](LICENSE). Use it, change it, teach with it, sell something
built on it. It comes with no warranty: it is a teaching and exploration tool,
not a certified instrument, and nothing in it should be the last word on a
result that matters.
