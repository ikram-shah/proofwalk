# Data sources

Every public source fetched for the rule pack, eval set, few-shot examples or demo script. Raw downloads live only in `data/raw/` (gitignored). Nothing is copied verbatim; all PII is removed.

| ID | Source | URL | License / terms | Fetched | What was taken | Transformation |
| --- | --- | --- | --- | --- | --- | --- |
| FB-DOCS | Firebase AI Logic docs | https://firebase.google.com/docs/ai-logic | Docs reference only | 2026-11-19 | SDK versions, API names, model names | None (facts only) |
| FL-69A46 | Florida Rule 69A-46.041, F.A.C. (effective 3/24/2026) | https://www.flrules.org/gateway/ruleNo.asp?id=69A-46.041 | Public law (Florida Administrative Code) | 2026-11-19 | Subsection (4) tag colors and notice deadlines; one short quote of (4)(a) | Deadlines encoded in spec/deadlines.json; rule lines cite section numbers |
| SF-FIREVIOL | San Francisco Fire Violations (DataSF, dataset 4zuq-2cbe) | https://data.sfgov.org/resource/4zuq-2cbe.json | DataSF open data terms (PDDL public domain dedication) | 2026-11-19 | Aggregate counts of violation item categories (no addresses or records kept in git) | Categories used to choose realistic note topics; notes rewritten as technician shorthand with invented details |
| CMS-K353 | CMS Provider Data Catalog, Fire Safety Deficiencies (ifjz-ge4w), tag K0353, state FL | https://data.cms.gov/provider-data/dataset/ifjz-ge4w | U.S. government public data | 2026-11-19 | Count of FL K353 citations (525) and scope/severity distribution only | Used as context for the write-up; no facility names or addresses kept |
