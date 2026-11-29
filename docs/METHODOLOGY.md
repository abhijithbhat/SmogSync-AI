# Methodology

## Outdoor proxy

For each overlapped hour, multiply modelled outdoor PM2.5 in µg/m³ by its overlap in hours. Sum the contributions in µg·h/m³. Partial hours and midnight use explicit civil-hour slots. Unavailable bins, including repeated wall-clock hours from a DST fold, withhold that interval's numeric proxy. The current reading uses the actual forecast instant. The workspace comparison requires matched baseline and proposed coverage for every outdoor activity.

The planning date follows the selected zone and planning clock. Live plans consider future starts only. Synthetic forecasts use a recorded scenario clock. API data expires for planning after 15 minutes from retrieval. A revision incorporates the actual location/date and forecast points.

## Journey and fairness assumptions

Accepted bundles preserve fixed commitments and require declared authority to fulfil the errands within the shared venue window. The no-detour hand-off is locally attested. Routes and actual fulfilment are outside the model. Shared physical journeys count once even if represented by multiple activity records. Distance totals sum declared journeys at 0.01 km precision, and the model revision records that accounting method. Linked multistop journeys are excluded from the current optimiser because it cannot rearrange their stops safely.

Default modelled burden per added errand is 8 minutes of time including 6 minutes outdoors. These are planning assumptions. The solver applies daily carrier time and added exposure caps and per-journey carrying capacity. It uses the carrier's effective start and duration. Forecast or distance unknowns can withhold numbers or feasibility.

## Indoor and emissions

55 µg/m³ is an internal screening cutoff for a two-hour forecast-dependent ventilation suggestion. Every hour in that window must be present and below the cutoff. The 100 µg/m³ exertion condition is an internal advisory threshold. These values describe model behavior and do not establish safe exposure. Prioritise indoor source control on insufficient or uniformly high data. Follow ventilation requirements for combustion equipment. [EPA indoor air quality guidance](https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality)

Tailpipe CO₂ estimates multiply avoided declared vehicle kilometres by mode-specific illustrative factors from the evidence catalogue. The factors are illustrative, with fleet variation and incomplete primary-source derivation. Actual fuel use, non-tailpipe particles, readings of indoor PM2.5 and changes in nearby AQI are outside the estimate. US AQI uses the upstream US reporting scale.
