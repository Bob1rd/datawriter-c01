# Comparison sources

Every figure the panel turns into a human-scale comparison has a published source. Values live in `REF` in `extension/finder.js`, `BENCH` in `extension/perspectives.js`, and per state in `extension/states.js` (generated from `tools/states.json`). The per-state columns were read again from their sources on 18 November 2026; the exact tables and addresses are recorded in `research/figures.json`. Money comparisons use the low end of a cost range. The panel says, under the cards, that comparisons show scale rather than where the money or land would otherwise go.

## How comparisons are chosen

The panel follows the practice called social math: a large figure is set beside something familiar, near and human.

- **Count people.** A comparison names the people it would reach: students, households, patients.
- **Leave out small numbers.** "Feeds 4 families" makes a project sound small. Each comparison has a floor (100 people for most, 10 teachers, 40 homes) and is not shown below it. A small project shows fewer comparisons, or none.
- **Break a year down.** One hour of a data center's electricity is set beside the time an average home takes to use as much. This works at any size.
- **Near before far.** A figure for the project's own state (teacher pay, school spending, farm size) comes before a national one.
- **What the decision touches.** Homes, water, schools and health come first. The order is fixed, strongest first; nothing is shuffled.
- **No second leap.** Removed in December 2026: lives saved by bed nets abroad, opioid treatment, electric cars charged, trees planted, gallons of floodwater, Central Park and the Pentagon. Each needed a step the reader had to take on trust, or measured size without people.

"Did you know?" follows the same order: first what the tracker records about this project (a non-disclosure agreement, its own power plant, generators), then what residents have already won, then sourced facts on bills and water, then the national figures.

## Headline figures

| Reference | Value | Source |
| --- | --- | --- |
| Average U.S. home | 10,791 kWh/year | EIA, 2022 |
| New York City electricity | 53,360 GWh/year | Con Edison Zone J (2018), via NYC Planning environmental reviews |
| Washington, DC electricity | 10,142,915 MWh/year | EIA State Electricity Profile, 2024 |
| Each other state's electricity | `electricityMwh` in `states.js` | EIA State Electricity Profiles, 2024 |
| Population, per state | `population` in `states.js` | Census Bureau Vintage 2025 (July 1, 2025) |
| Football field | 57,600 sq ft | NFL field including end zones (360 × 160 ft) |
| Build cost | $8.9M to $23.3M per MW, all-in, excluding servers and chips | Cushman & Wakefield, 2026 Data Center Development Cost Guide |
| Grid CO₂ rate, per state | `co2LbPerMwh` in `states.js` (249 lb/MWh in WA to 1,912 in WV) | EIA State Electricity Profiles, Table 1, 2024 data |
| On-site gas plant CO₂ rate | 800 lb CO₂/MWh | EPA, 40 CFR 60 Subpart TTTTa, standard for new base-load combined-cycle gas turbines |
| Gasoline car | 4.29 t CO₂e/year | EPA Greenhouse Gas Equivalencies (2022 data) |

## "Did you know?" facts

| Fact | Value | Source |
| --- | --- | --- |
| Server useful life | Amazon 5 years (2025), Microsoft 6 (2022), Alphabet 6 (2023), Meta 5.5 (2025) | each company's annual report (Form 10-K) |
| Data center share of U.S. electricity | 4.4% in 2023; 6.7% to 12% by 2028 | Lawrence Berkeley National Laboratory for the U.S. Department of Energy, December 2024 |
| Data center water use on site | 66 billion liters in 2023; 21.2 billion in 2014 | Lawrence Berkeley National Laboratory, 2024 United States Data Center Energy Usage Report (LBNL-2001637), section on direct water consumption |
| The same water as home use | about 580,000 people for a year (66 billion liters ÷ 82 gallons a day) | USGS 2015 via EPA WaterSense |
| Household bills in Virginia | +$14 to +$37 a month by 2040 for a typical Dominion Energy residential customer, in constant dollars | JLARC (Virginia Joint Legislative Audit and Review Commission), Report 598, Data Centers in Virginia, December 2024 |
| A non-disclosure agreement, an on-site power plant, backup generators | shown only when the tracker records them for the project | FracTracker Alliance, read live |
| Victories; cancelled and suspended projects; projects per state | counted when the panel loads | FracTracker Alliance, read live |

## Electricity comparisons

| Reference | Value | Source |
| --- | --- | --- |
| K-12 school electricity | 96.4 billion kWh ÷ 49.3M public students; 497 students per school | EIA CBECS 2018; NCES 2024–25 |
| Hospital electricity, admissions, beds | 65 billion kWh ÷ 6,100 hospitals; 35,658,583 admissions; 907,216 staffed beds | EIA CBECS 2018; AHA Fast Facts 2026 |
| Electric school bus | about 18,000 kWh/year; about 50 riders | EPA Clean School Bus program |
| Drinking water | 2,069 kWh per million gallons; 82 gallons per person per day | EPRI via EPA WaterSense; USGS 2015 |
| Household size | 2.5 people | Census CPS ASEC 2025 |

## Money comparisons

| Reference | Value | Source |
| --- | --- | --- |
| Teacher salary | US $74,495; per state in `states.js` | NEA Rankings & Estimates, 2024–25 |
| Pupils per teacher | US 15.2; per state in `states.js` | NCES, 2023–24 |
| Public four-year tuition and fees | $11,950/year, in-state | College Board, Trends in College Pricing 2025 |
| Free school lunch | $4.76 per meal × 180 days | USDA, SY 2026–27 reimbursement, contiguous states |
| Lead service line | $7,000 (EPA range $6,507 to $8,519) | EPA, Lead and Copper Rule Improvements economic analysis |
| School spending per pupil | US $17,619; per state in `states.js` | Census Annual Survey of School System Finances, FY2024 |
| Child care | $13,184/year | Child Care Aware of America, 2025 |
| SNAP | $187.91 per person per month | USDA FNS FY2025, via KFF |
| Medicaid | $7,407 per enrollee | KFF, 2023 |
| Pell Grant | $7,395 maximum | U.S. Department of Education, 2026–27 |
| Community health center | $1,672 per patient per year | HRSA Uniform Data System, 2025 |
| Firefighter and paramedic wages | $59,280 and $48,150 median | BLS, May 2025 |
| Household energy bill | $1,728/year ($144/month) | EIA, 2024 |

## Land comparisons

| Reference | Value | Source |
| --- | --- | --- |
| Forest CO₂ uptake | 1.0 t per acre per year | EPA Greenhouse Gas Equivalencies (2021–22) |
| Average farm, per state | `farmAcres` in `states.js` | USDA 2022 Census of Agriculture |
| New-home lot | 8,543 sq ft median, less 25% for streets and open space | NAHB from Census Survey of Construction, 2025 |
| Parkland | 10 acres per 1,000 residents (median) | NRPA Agency Performance Review 2026 |
| Solar | 5.6 acres per MWac; 23.2% capacity factor | LBNL (Bolinger & Bolinger 2022); EIA Electric Power Monthly 2024 |
| High school site | 30 acres + 1 per 100 students, for 1,000 students | CEFPI guideline |
| Garden apartments | 19 units per acre (low end of 19 to 25) | planning references |
| Farmland per person | 2.67 acres on the current U.S. diet | Peters et al., Elementa, 2016 |

## Floor-space comparisons

| Reference | Value | Source |
| --- | --- | --- |
| New single-family home | 2,142 sq ft median, completed 2025 | Census Characteristics of New Housing |
| New rental apartment | 1,000 sq ft median, completed 2025 | Census Characteristics of New Housing |
| School floor space | about 180 sq ft per student, new schools | School Planning & Management |
| Hospital floor space | about 2,500 sq ft per bed, hospitals with 50+ beds | Definitive Healthcare, Medicare cost reports, 2025 |
| Child care | 35 sq ft of indoor space per child | state licensing rules (e.g. Florida Statutes 402.305) |
| Emergency shelter | 37.7 sq ft (3.5 m²) of covered space per person | UNHCR / Sphere standard |

## Other data

| Data | Source |
| --- | --- |
| Projects, sizes, stages, companies, petitions, community groups, victories, local rules | FracTracker Alliance, U.S. Data Centers Tracker, read live from its public data service |
| ZIP code centroids (40,977 ZIPs in 50 states and DC) | GeoNames postal codes, CC BY 4.0, file of 19 November 2026 |
| Satellite and street imagery | Esri World Imagery and World Street Map (© Esri, Maxar, Earthstar Geographics, HERE, Garmin, OpenStreetMap contributors) |
| Officials, titles, contacts, portraits | government websites, October and November 2026; see [data.md](data.md) and [research/README.md](../research/README.md) |
