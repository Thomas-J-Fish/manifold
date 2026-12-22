# Neural Sandbox — a design

A mode where you build a small world, give the things in it neural networks,
and watch behaviour appear that nobody wrote. The canonical demo is one
predator and many prey, but the mode should be the general shape of which that
is one instance.

This is a plan, not a specification. The decisions below are the ones that
would be expensive to reverse; everything else can be settled while building.

---

## 1. What the mode actually is

Three things a user configures, and one thing they watch:

| | |
|---|---|
| **The world** | An arena with walls, a population of agents in one or more *species*, and a rule for what ends an episode. |
| **The senses** | What each species can perceive. Rays, mostly — see §3. |
| **The brain** | A small feed-forward network per agent, whose weights are the thing being learned. |
| **The training** | A loop that makes the weights better at something you have named. |

And what they watch is not primarily the animation. The animation is the
evidence; the *panel* is the mode — fitness against generation, what the
network is attending to, which neuron does what.

That distinction matters because it is what separates this from the dozens of
"watch the AI learn to walk" videos. Manifold's other modes all make a claim
and then let you check it. This one should too.

---

## 2. Evolution or gradients — the one big choice

**Recommendation: neuroevolution, fixed topology, for version one.**

The alternative is reinforcement learning — a policy gradient, REINFORCE or
PPO — and it is the wrong first choice here for four reasons:

1. **No gradient is needed.** The fitness function can be anything at all,
   including things that are not differentiable: "survived 400 steps",
   "was never within 2 units of a predator", "ate 7 pellets". With a policy
   gradient every one of those has to be turned into a per-step reward, and
   the *shaping* of that reward becomes the thing you are really tuning.
2. **It is legible.** "These eight survived, and the next generation are
   mutations of them" is a sentence a fifteen-year-old understands and can
   watch happen. A policy gradient is a sentence about expectations of
   log-probabilities.
3. **It parallelises trivially.** Every genome's episode is independent, so a
   worker can evaluate a whole population without any shared state.
4. **It actually converges on this problem.** Predator–prey avoidance with
   ray sensors is a well-trodden neuroevolution benchmark and works with a
   population of 50 and a few hundred generations. Getting PPO to do it
   reliably in a browser is a research afternoon, not an afternoon.

The cost is sample efficiency, which does not matter when an episode is 600
cheap steps.

**Leave the door open**: the genome is a flat `Float32Array`, and the trainer
is behind an interface. Adding a gradient-based trainer later is a new
implementation of that interface, not a rewrite.

Concretely, version one:

- **Selection**: truncation (keep the top 20%) or tournament — both are two
  lines, and the choice is worth exposing because they behave differently and
  the difference is visible in the fitness curve.
- **Mutation**: Gaussian noise on every weight, σ user-settable, with an
  optional per-weight mutation probability.
- **Crossover**: optional, uniform. Worth having *off* by default so the user
  can turn it on and see whether it helps, which on this problem it often does
  not.
- **Elitism**: carry the best genome through unchanged. Without it the best
  score can go *down* between generations, which is confusing and is also the
  correct behaviour, so it should be a toggle rather than a fact.

---

## 3. The senses — the part worth getting right

Tom's question ("was it a vector, or a unit vector and a separate magnitude?")
is the right question, and the answer that makes the mode general is: **neither
— cast rays.**

**The design.** Each agent has *k* rays fanned symmetrically about its heading,
over a settable field of view. Each ray returns, for the nearest thing it hits
within its range:

- `1 − d/range` — how close, 0 when nothing is hit. Near-linear in closeness
  rather than distance, so the network's inputs are largest where the stakes
  are highest.
- a one-hot of *what* it hit: wall, predator, prey, food.

So *k* rays × (1 + number of kinds) inputs, plus a few scalars: own speed, own
heading relative to the arena, a constant bias. For k = 8 and three kinds that
is 40 inputs, which is a comfortable size.

**Why rays beat a vector to the nearest predator:**

- A vector-to-nearest collapses the moment there are two predators. Rays do
  not: two predators light up two different rays, and the network can learn
  "flee the gap".
- Rays are *egocentric*. The network learns a reflex — "something close on my
  left, turn right" — rather than a map, which is what makes the same evolved
  brain work when the arena is resized.
- One mechanism covers walls, predators, prey and food. Adding a new kind of
  object is one more one-hot slot, not a new sensor.

**Draw them.** The rays, coloured by what they hit, are the single thing that
turns this from a black box into something a person can reason about. When an
agent does something surprising, the rays say why.

**Offer the alternative anyway.** A "nearest predator" sensor mode (unit vector
+ log distance, in the agent's own frame) is four inputs instead of forty, it
trains about five times faster, and comparing the two is a genuinely
interesting experiment — so it should be a choice, with the trade-off stated.

---

## 4. The brain

A fixed-topology MLP, which for this problem is enough:

```
inputs (k·(1+kinds) + 3)  →  hidden (8–16, tanh)  →  outputs (2, tanh)
```

Outputs are `[turn, thrust]` in the agent's own frame, not `[ax, ay]` in the
world's. Egocentric outputs pair with egocentric inputs and halve what has to
be learned — a network given world-frame outputs must first learn its own
orientation.

The genome is the weights and biases in one flat `Float32Array`; nothing else.
That keeps mutation, crossover, serialisation and the weight display all
trivial, and it is why the topology is fixed for now.

**Make the network visible.** Three things, all cheap:

- The weight matrices as a heat map, one per layer.
- The live activations for the selected agent, updated as it runs.
- Ablation: zero one hidden unit and re-run the episode. If the prey stops
  avoiding walls, that unit was the wall detector. This is a real
  interpretability technique, it costs about ten lines, and it is the most
  Manifold-ish thing in the whole plan.

---

## 5. Where the computation goes

Evaluating a generation is 50 genomes × 600 steps × (a forward pass plus *k*
ray casts). That is a few hundred thousand ray casts per generation — tens of
milliseconds — but a full training run of 300 generations is tens of seconds,
and doing it on the render thread would freeze the tab.

**Use a Web Worker.** The renderer's CSP already allows it (`worker-src 'self'
blob:`), and Vite is already configured for ES-module workers
(`worker: { format: 'es' }`), so this is a supported path rather than a new
one. The worker receives the world description and the training settings, and
posts back one message per generation: the fitness statistics and the champion
genome. The existing `setBusy` progress strip is the right place to show
progress, and it already exists.

**Watching is separate from training.** The animation replays a *recorded or
re-simulated* episode for the currently selected genome, driven by the tab's
own timeline the way the Algorithms mode does. Training at full speed and
animating at human speed are different activities and should not share a
clock.

---

## 6. The document model — the one real constraint

A `.manifold` file is JSON and a share link has to fit in about 30,000
characters. A population of 50 genomes of 500 weights is 25,000 floats, which
as JSON is roughly 250 KB and as base64 about 130 KB. That does not fit in a
link and is unpleasant in an autosave.

**So: save the champion, not the population.** One genome of 500 weights is
about 2.7 KB base64 — fine everywhere. Offer "save the whole population" as an
explicit toggle, with the size consequence stated in the panel, and make the
share dialog refuse gracefully rather than silently truncating.

Everything else in the config is small: arena size, agent counts, sensor
settings, layer sizes, mutation rate, seed.

**Seed everything.** The project's convention already, and here it is
load-bearing: a generation that cannot be replayed exactly is a generation you
cannot reason about. One seed for the world's initial layout, one for the
mutation stream, both in the document.

---

## 7. What the panel measures

This is what makes it a Manifold mode rather than a screensaver.

- **Fitness against generation** — best, median and worst as three lines. The
  median is the interesting one: a run where the best improves and the median
  does not is a run that got lucky, and the two lines say so.
- **Named behaviours**, measured rather than asserted: mean distance
  maintained from the nearest predator, fraction of time within one body
  length of a wall, mean speed, time to first capture. These are what let a
  user say "it learned to circle" and then check it.
- **Champion against random**, on the same seeds. The honest baseline, and the
  only way to know the training did anything at all.
- **The weight heat map and live activations**, as above.
- **An ablation table**: each hidden unit zeroed in turn, with the fitness that
  results. A unit whose removal costs nothing was doing nothing.

---

## 8. Phasing

**Phase 1 — the arena, no learning.** Agents, walls, collisions, the ray
caster, the drawing, the timeline. Policies are hand-written: "flee the nearest
predator", "chase the nearest prey", "random walk". This phase proves the
simulation and the rendering, and it is independently useful — the hand-written
policies are the baseline every trained network is later compared against.

*Tests*: ray casts against analytic geometry (a ray at a known angle into a
known wall hits at a computable point); collisions conserve what they should;
the hand-written flee policy really does increase mean distance.

**Phase 2 — neuroevolution.** The network, the genome, the worker, the
training loop, the fitness curve, champion saving.

*Tests*: the forward pass against a hand-computed two-layer example; the
optimiser against a **known-answer problem** — give it a fitness function whose
optimum is known (maximise `−‖w − w*‖²`) and assert it gets there. That is the
only sound way to test a stochastic optimiser: testing it on the predator–prey
task itself would be testing the task.

*Behavioural test*: evolved prey survive significantly longer than
random-weight prey, over many seeds, with the threshold set **above the
sampling noise floor** — measure the floor first. (The thermodynamics mode
taught this the hard way: a threshold set below the noise passes on one machine
and fails on another, and `tanh` is not bit-identical across platforms, so a
chaotic simulation will diverge.)

**Phase 3 — the interesting parts.** Ablation, editable topology, co-evolution
(the predator trains too), and the sensor comparison. Co-evolution is worth
having and worth *flagging*: it is unstable by nature — the Red Queen — and a
fitness curve that goes flat while the behaviour keeps changing is the correct
and surprising result, not a bug.

---

## 9. Things that will bite

- **Fitness shaping.** "Survive longest" produces prey that find a corner and
  vibrate. That is a true fact about fitness functions and a poor advertisement
  for the mode, so the default fitness should be shaped — survival time plus a
  small reward for distance covered — and the naive version should be offered
  as a preset *labelled* as the classic failure, because watching it happen is
  the lesson.
- **Wall-hugging generally.** Almost every run discovers it. Either accept it
  and measure it, or add a small cost for it, but do not pretend it is not
  there.
- **Local optima.** A population that converges in generation 10 and never
  improves is the normal case, not a failure, and the panel should say so
  (population diversity is one number: the mean pairwise genome distance).
- **Platform float divergence.** As above. Do not assert exact weights
  anywhere; assert statistics with margins measured against the noise.
- **Scale.** 50 agents × 8 rays × 60 fps is fine. 500 agents is not, if the
  ray caster is naive — a uniform grid over the arena makes it fine again, and
  is worth building in phase 1 rather than retrofitting.

---

## 10. Where it lives

**Category: Computer Science**, alongside Algorithms — it is a machine learning
mode, and a user looking for "how does a neural network actually work" will
look there before Physics. The arena is physics-flavoured but the physics is
incidental; the subject is the learning.

Name: **Neural Sandbox**, or **Learning Agents**. The first is more accurate
about what you do in it.
