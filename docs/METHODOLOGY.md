# Scientific Methodology, Formulas & Limitations

## 1. Outdoor Concentration-Time Exposure Proxy

For an outdoor activity starting at minute $s$ with duration $d$ (in minutes), partitioned across overlapped forecast hours $h$:

$$E = \sum_{h} \text{PM2.5}_{h} \times \frac{\text{overlap\_minutes}_h}{60} \quad [\mu\text{g}\cdot\text{h/m}^3]$$

- **Why PM2.5:** Open-Meteo provides hourly modelled PM2.5 (µg/m³), PM10 (µg/m³), and US AQI (`us_aqi`). RoutineShift optimises directly on PM2.5 concentration rather than non-linear AQI indices.
- **US AQI Labelling:** `us_aqi` is strictly labelled **US AQI (EPA Scale)** and never relabelled as Indian CPCB AQI.
- **Missing Data Policy:** If any overlapped hour is missing or `null`, $E$ is returned as `null` (`valid: false`). Missing values are never substituted with `0`.

## 2. RoutineShift Optimisation Rules

- **Complexity:** $O(A \cdot \frac{W}{15} \cdot (A + D))$ where $A \le 25$ activities per household, $W \le 1440$ minutes.
- Fixed commitments are reserved first with travel buffers and never altered.
- Flexible outdoor activities search 15-minute candidate start slots within `[windowStartMinute, windowEndMinute - durationMinutes]`.
- Tie-breaking: strictly lower exposure (at least $1.0\;\mu\text{g}\cdot\text{h/m}^3$ improvement), then smaller schedule shift $|t_{\text{cand}} - t_{\text{base}}|$, then earlier start time.
- Severe smog exertion safeguard: outdoor exercise during $\ge 100\;\mu\text{g/m}^3$ triggers an explicit advisory recommending indoor alternatives; the system never promotes outdoor exertion solely to cut transport emissions.

## 3. CommunitySync & FairAir Constraints

- **Complexity:** $O(G \cdot C \cdot E_g \cdot T)$ bounded strictly at $\le 20$ households and $\le 100$ errands.
- **Heuristic Trade-off:** Bounded greedy consolidation per destination group provides deterministic sub-10ms execution in browser/mobile environments; it is not claimed to be globally optimal across multi-stop vehicle routing problems (VRP).
- **Road Distance Honesty:** Only user-declared `roundTripKm` values are accepted. Straight-line coordinates are never used as road distances. Missing distances yield `INSUFFICIENT_DATA`.
- **Mandatory FairAir Hard Constraints:** `CONSENT_REQUIRED`, `ADULT_CONFIRMATION_REQUIRED`, `TIME_LIMIT_EXCEEDED`, `EXPOSURE_LIMIT_EXCEEDED`, `CAPACITY_EXCEEDED`, `FIXED_COMMITMENT_CONFLICT`, `INSUFFICIENT_DATA`, `NO_DISTANCE_SAVING`, `ESSENTIAL_ERRAND_UNFULFILLED`, `DUPLICATE_ASSIGNMENT`.

## 4. Tailpipe CO2 Accounting & Scientific Limitations

- Illustrative tailpipe CO2 factors (`g CO2/km`) are applied strictly to avoided motorized vehicle kilometres with documented fleet averages (Petrol Car: 158, CNG Car: 122, Petrol 2W: 48, EV tailpipe: 0; Public Transit omitted rather than invented).
- **Explicit Non-Conversion:** CO2 is a greenhouse gas and is **never** converted into predicted PM2.5 reductions or neighbourhood AQI improvements.
- **Indoor Air Limitations:** IndoorShield relies on curated US EPA evidence. SmogSync never infers indoor PM2.5 from outdoor data or claims unverified percentage reductions. Guidance is educational, not clinically validated medical advice.
