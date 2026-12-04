# BatSim classroom demonstration

## Preparation

Allow about six minutes. Open BatSim, choose **A. Basic convergence** under **Demonstrations**, then return to the simulator. This loads Sphere, the **Quick Classroom Demo** preset with 15 bats and 50 iterations, and a heatmap. If you want repeatable runs, set **Fixed seed** to **42** in Advanced Mode. Use **0.5×** speed if you need extra time to pause. The demonstration works even if improvement stalls.

| Time | Show and explain |
| --- | --- |
| 0:00–0:45 | Introduce population-based minimization. Bats use echoes to sense distance and surroundings. The algorithm abstracts these ideas into parameters that affect proposals and acceptance. |
| 0:45–1:35 | Show the four equation groups below. Explain that trial positions receive a score from the objective function and that the gold marker is the best solution found so far. |
| 1:35–2:35 | **Step Forward** on Sphere. Relate the heatmap to the bowl around (0, 0). Select a bat, open **Show Calculations**, and step again. Point to the random draw, the branch, the proposed coordinates, and the acceptance decision. Explain what persists if the proposal is rejected. |
| 2:35–3:20 | Open **3D Fitness Landscape** and rotate. Height represents objective fitness. Return to 2D and briefly show Echo Lab values or Concept Explorer. The waves illustrate algorithmic frequency, loudness, and pulse rate. |
| 3:20–4:20 | **Resume** and read the convergence chart during or after the run. The gold historical best can decrease or stay flat. Cyan shows average accepted-population fitness. Use the Home key on the focused chart to read initialization, and explain why a stopping reason is different from a proof of optimality. |
| 4:20–5:25 | Reset if needed and load **B. Local minima** to use Rastrigin with **Broad Search Configuration** and heatmap plus contours. Step or run briefly so the class can see distinct basins. Alternatively use **C. Difficult search landscapes** to see the Rosenbrock valley with **Refinement-Oriented Configuration**. |
| 5:25–6:15 | Conclude with applications such as parameter tuning and engineering design. Multiple candidates and local search offer flexible exploration with no derivative requirement. Stochastic results can stall, depend on settings, and cost many evaluations. Report the benchmark, seed, bounds, and budget when comparing runs. |

## Equations to show

- **Frequency and flight** use fᵢ = fₘᵢₙ + (fₘₐₓ − fₘᵢₙ)β, v′ = v + (x − x★)fᵢ, and q = x + v′. Here x★ is the iteration-start best. BatSim clamps q to the rectangle and zeros each flight velocity component that crossed a bound.
- **Local search** replaces flight when u > rᵢ. Each coordinate uses qⱼ = x★ⱼ + (2uⱼ − 1)Ā and is clamped. Draws are independent by axis and Ā is the mean loudness at the start of the iteration.
- **Acceptance** requires a draw below the bat’s loudness and F(q) < F(x). A rejected bat keeps its accepted position and score. Frequency and wall-adjusted velocity are still stored.
- **Accepted updates** use A′ = αA and r′ = r₀(1 − exp(−γt)), where t is the one-based iteration. Actual parameter changes depend on acceptance.

End by distinguishing the best accepted point from the known benchmark optimum. Learners can export the history or repeat the run with the same seed and settings. [Yang’s original paper](https://arxiv.org/abs/1004.4170)
