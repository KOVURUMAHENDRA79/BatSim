# BatSim Phase 11 quality assurance report

3 December 2026 · Windows · local release candidate

**Assessment — ready for classroom use and static-host staging in the tested Chromium environments.** The original mathematical baselines passed unchanged. No Critical or High findings were observed in the checks below. Broader browser and assistive-technology coverage remains open. No deployment was performed.

## Environment and evidence

- Windows NT 10.0.26300, Intel Core i7-12650H, Node.js 24.13.1, Python 3.14.6, PowerShell and cmd.exe.
- Existing Playwright 1.62.1 tested installed Chrome 158.0.8127.89 and Edge 158.0.4370.45 headlessly in isolated contexts. Both use Chromium. A separate launcher check observed BatSim in the default desktop Edge window.
- The local static test server mounted the project at `/BatSim/` with no site at the origin root. Browser checks used real application modules, controls and downloads. Temporary test servers and measurement scripts were removed. No runtime dependencies were added.
- Run `node --test` from the project root to repeat the automated suite. The original suite passed 66/66 before editing. The final suite passed **76/76**, with zero failures, skips or cancellations. All 27 application modules passed `node --check`. The ten new tests cover three independent benchmark checks, three multi-seed audits, completed imports, CSV names and numeric coordinates, rapid timer transitions and 3D cache invalidation. Browser checks and performance timings are separate from that count.

## Findings and corrections

| Severity | Evidence and impact | Correction and verification |
| --- | --- | --- |
| Medium | Windows let the launcher bind the same address as another HTTP server. The readiness probe reached the other site and timed out. | Disabled address reuse on the launcher server. The retry chose port 55247, returned the correct index byte for byte, and left the other site available. |
| Medium | A completed import could contain negative mean pulse rate, inconsistent summary counts or an impossible stop boundary. | Check the v1 structure, initialization, parameter ranges, diagnostics, result measurements and the first applicable stop before adding to comparison. Tested valid early stops, invalid records and a 10,001-row round trip. |
| Medium | A delayed configuration file read could replace subsequent editor changes. The run lock revision did not track edits. | Advance the revision for edits and new file reads. A delayed browser read preserved the intervening 55-bat edit and displayed a retry message. |
| Low | A benchmark change hid the active pointer readout until another settings change. | Reset the readout using the active view and inspection setting. Both browsers displayed the new Rastrigin sample. |
| Low | Reusing a server with closed terminal input produced an EOF traceback after the browser opened. | Handle EOF at the optional prompt. Retest exited with code 0 and the existing site still returned HTTP 200. |
| Low | Keyboard chart inspection changed a visual tooltip without announcing values. A live history page could announce every iteration. | Added a keyboard-specific status region, cleared it between runs and silenced automatic pagination announcements during live following. Verified the Home key populated iteration zero. Speech output was not tested. |
| Low | The 3D renderer repainted 3,200 stationary triangles on each population update at 41 × 41 resolution. | Cache one raster per view, invalidate on domain, resolution, palette, scale, camera, wireframe, dimensions or pixel ratio changes, and release it on hide. Marker coordinates and height remain live. See timings below. |

## Mathematical validation

Reviewed [Xin-She Yang, A New Metaheuristic Bat-Inspired Algorithm, Figure 1 and equations 2–6](https://arxiv.org/pdf/1004.4170) against the engine, scalar helpers, learning cards, flowchart, pseudocode, calculators, live trace and two-bat walkthrough.

| Stage | Verified behavior and interpretation |
| --- | --- |
| Initialization and draws | Independent X and Y draws inside the configured rectangle, zero velocity, sampled frequency and configured common loudness and pulse. Yang discusses randomized initial sound parameters. BatSim uses shared configured values. Automatic seeds come from the browser random generator. Replay uses the unsigned 32-bit recurrence (1664525s + 1013904223) mod 2³² divided by 2³². |
| Flight | One scalar uniform draw per bat interpolates frequency. Velocity adds (old position − iteration-start best) × frequency, retaining the published sign. Equation 3 prints a current-time position on the right. BatSim explicitly uses the previous accepted position before adding the new velocity. A crossed coordinate is clamped and its velocity component zeroed. |
| Local walk | A draw above the current pulse rate replaces flight with the iteration-start best plus independent per-axis offsets (2u − 1) × iteration-start mean loudness. BatSim clips again. The paper allows selection among good solutions. BatSim uses the single snapshot best. |
| Evaluation and acceptance | One bounded candidate per bat per iteration. Figure 1 compares with the best. BatSim requires a strict improvement over that bat’s accepted fitness and a draw below its loudness. Rejection preserves position, fitness, loudness and pulse. Both branches retain the new frequency and wall-adjusted velocity. |
| Updates | Accepted loudness becomes αA. Updated pulse is r₀(1 − exp(−γt)) with one-based t, evaluated using expm1. Since r starts at r₀, the first accepted update can decrease it. Preview curves show update formulas. Live charts use actual measurements. |
| Best and stopping | The first minimum in population order supplies the next snapshot. Strict per-bat improvement makes the accepted minimum nonincreasing. Historical displays retain coordinates on fitness ties. The target is checked even at initialization. Stagnation uses cumulative decrease from the last meaningful reference. Priority is target, stagnation, iteration limit. These stopping rules are BatSim choices. |

The seven calculators use the engine's scalar helpers. The objective example is Sphere, with no separate general objective calculator. The worked example accepts (0.5, 0.25) at 0.3125 and rejects the other bat’s clipped (2, 0) at 4. Trace collection reuses the actual draws. No changes were made to the mathematical engine, stopping policy, random stream or regression expectations. Engine and controller SHA-256 hashes were unchanged before and after the audit.

### Benchmarks and repeatability

| Objective | Independent expression | Default interval on each axis | Unconstrained optimum | Value at (0.5, −1) |
| --- | --- | --- | --- | ---: |
| Sphere | x² + y² | [−5.12, 5.12] | (0, 0), 0 | 1.25 |
| Rastrigin | x² + y² + 20(sin² πx + sin² πy) | [−5.12, 5.12] | (0, 0), 0 | 21.25 |
| Rosenbrock | squared norm of (1 − x, 10(x² − y)) | [−2.048, 2.048] | (1, 1), 0 | 156.5 |

- Near-minimum offsets of (+10⁻⁵, −10⁻⁵) and selected 41 × 41 and 129 × 129 mesh vertices on [2, 4] × [−2, −1] passed independent checks with tolerance 2 × 10⁻¹³ × max(1, |expected|). This rectangle excludes every known optimum. The browser also confirmed an outside-bounds Rosenbrock diagnostic. The optimizer never uses optimum coordinates as guidance.
- Source tracing confirmed the same objective evaluator supplies engine scores, mesh vertices and pointer samples. The heatmap, interpolated contours and triangular surface approximate the continuous function between vertices. Exact marker heights use accepted fitness. Existing contour tests cover interpolation and ambiguous cells.
- Seeds 0, 42, 2026 and 4294967295 on each objective used 17 bats, 60 iterations and bounds [−3, 2] × [−1, 4]. All 12 pairs matched at every boundary with tracing and analytics enabled versus plain engine execution, excluding elapsed time. Tests checked population, bounds, independent fitness, frequency, acceptance-dependent updates, both count partitions, snapshots, monotonic best and 61 history entries per run. Original seed-789 digest checks also passed.
- In Chrome, paired fixed-seed 42 runs at 4× and 1× produced identical 31-row histories and result summaries excluding time. The second runs used active 3D/2D switches, rotation, marker toggles, zoom, selection, tracing, presentation, walkthrough, calculator, pause, step and resume. Final fitness was approximately 0.00005701355 for Sphere, 1.00230417 for Rastrigin and 0.00447365 for Rosenbrock. A finished run does not certify a global optimum.

## Functional, browser and accessibility results

- **Both Chromium browsers** passed basic and advanced settings, preset application, generated and fixed seed controls, empty population rejection, configuration save/load and JSON round trip, invalid-version rejection, start, pause, step, resume, completion and repeated resets. The 2D combined landscape, sampled fitness, zoom/reset, 3D keyboard rotation/reset, selected bat trace, echo concept/live switching, log chart, keyboard inspection and older/latest history pages worked.
- Download checks parsed experiment JSON, counted CSV records and checked the PNG signature. Comparison capture, completed import, clear-dialog Escape and focus return, batch completion and cancellation, guided demo, flowchart, walkthrough navigation, pulse calculator, quiz progression and pseudocode clipboard readback passed. Clipboard permission was granted in the isolated contexts. No browser console errors, warnings, page errors or HTTP error responses were recorded during these workflows.
- **Chrome additionally** verified a target at iteration zero, stagnation at iteration two, exclusion of the known optimum and the cross-mode replays. Automated tests cover timer deduplication through ten rapid cycles, touch pan/pinch, clamping, rejected proposals, trail bounds, reduced-motion frame scheduling, waveform limits, storage exceptions and repeated-batch cancellation. The cancellation checks retained completed results separately from interrupted work.
- **Responsive checks** found no page-width overflow at 1440, 1024, 768, 390 or 320 CSS px. At 320 px the 2D canvas measured 268 × 368 CSS px. Mobile navigation, step, zoom, switching to 3D and back, and reset worked with emulated taps. Samples of Step and the menu button measured 121 × 42 and 40 × 42 inside borders. These were viewport and touch emulations. Actual browser zoom and physical devices were not tested.
- **Accessibility** checks included keyboard focus, menu navigation, Escape, modal focus restoration, status regions, label markup, chart patterns, text tables, equation text and reduced-motion emulation. The focused plot had a solid 2 px gold outline. Sample contrast against panel #151f32 was 15.23:1 for primary text, 10.05:1 for body text, 7.74:1 for muted text and 9.87:1 for focus gold. This was a targeted review, without a screen reader or exhaustive WCAG evaluation.
- Native fullscreen entered in headless Chromium. A deliberately rejected request exercised expanded mode and Escape focus return. Other simulated cases were a delayed File read, storage quota failure, mocked controller timers and canvas frame tests. Firefox and WebKit binaries were unavailable. Chrome and Edge share an engine.

## Performance and resources

Timings are local observations in milliseconds. Node engine medians use five runs after one warm-up per workload, seed 42 and 100 iterations. They include initialization and engine steps and exclude playback delays.

| Objective | 30 bats | 200 bats | 1,000 bats |
| --- | ---: | ---: | ---: |
| Sphere | 2.80 | 6.71 | 39.28 |
| Rastrigin | 1.61 | 7.17 | 50.85 |
| Rosenbrock | 0.98 | 6.13 | 43.26 |

Chrome used a 1440 × 960 viewport, 48 iterations, seed 42 and 4× playback. Values below are medians of three runs. Wall time ended at the first animation callback observing completion. Frame gaps measure requestAnimationFrame callbacks, not presented GPU frames.

| Workload | Engine ms | Wall ms | Median gap ms | 95th percentile gap ms |
| --- | ---: | ---: | ---: | ---: |
| Sphere, 30, heatmap + contours | 2.5 | 1,025 | 6.9 | 7.2 |
| Rastrigin, 200, heatmap + contours | 7.3 | 1,033 | 7.0 | 7.2 |
| Rosenbrock, 1,000, 3D before cache | 25.3 | 1,076 | 7.0 | 20.9 |
| Rosenbrock, 1,000, 3D after cache | 25.0 | 1,060 | 6.9 | 7.2 |

Three Node trials of 30-bat Rastrigin at 10,000 iterations had median engine time 131.91 ms. All 10,001 rows survived a roughly 3.52 MB experiment JSON round trip. A 200-bucket best curve kept 208 points in about 1.04 ms median. Three five-run Rosenbrock batches at 200 bats × 100 iterations had median summed engine time 68.19 ms and wall time 364.50 ms including yields and analytics.

The engine performs N initial evaluations and N per iteration. Landscape samples are cached separately by domain and resolution. 3D displays at most 180 bats, while analytics use the full population. Activity, trails and waves are capped, history pages contain at most 15 rows and full history is bounded by the configured iteration cap. Reviewed singleton event setup, timer cancellation and frame guards. No long-duration heap profiling or device-specific frame-rate guarantee was attempted.

## Input handling and static delivery

- Defensive validation covered invalid numbers including NaN and Infinity, negative controls, non-integer or out-of-range seeds, inverted intervals, malformed or missing fields, wrong versions, file limits, nested arrays, incomplete histories and inconsistent diagnostics. Configuration files are capped at 16,384 bytes and experiment files at 8,000,000 bytes in the browser. The comparison storage budget is smaller, so large valid experiments may remain session-only. Export before leaving.
- User names are inserted with text nodes, textContent or Option. HTML templates in parameter construction use application-defined constants. An angle-bracket name rendered as literal text. Comparison CSV prefixes formula-like names, escapes quoted fields and keeps signed coordinates numeric. No spreadsheet application was used to open exports. Imported records are checked for consistency, without authenticating their origin or rerunning arbitrary workloads.
- Checked 223 unique HTML IDs, 85 resource, navigation and import-map references, and 58 JavaScript import edges. Local paths and sprite targets matched case. No hardcoded local filesystem or loopback paths appeared in browser code. No backend calls, runtime third-party dependency or embedded credentials were apparent in the reviewed application sources. This was a defensive source and data-handling review, without penetration testing or a specialist secret scan.
- The Windows batch file ran through cmd.exe from the project root and another working directory. Both python and a py-only PATH started the site. Normal port 8000, existing-site reuse, conflicting server, default browser launch, byte-identical response and Ctrl+C shutdown were observed. A restricted PATH simulated missing Python and an isolated launcher copy simulated missing index.html. Each displayed a clear error. No unrelated processes were terminated. Explorer double-click and closing the console via its window button were not exercised.
- Static hosting passed under the nested path, including lazy 3D import and local assets. Public hosting, external link availability beyond the paper, real browser zoom, assistive technology, other browser engines and extended memory soak testing remain outside the verified results.

