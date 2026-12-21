# Candidate temples

`wikidata-temples.csv` lists temples in India on Wikidata that may fall within the archive's scope:
Hindu, Jain and Buddhist temples begun on or before 1600 CE. It is a **to-do list for curators, not data**.
A temple enters the archive only when someone checks it against sources and adds
`data/temples/<id>/temple.yaml`.

Regenerate it with:

```sh
pnpm --filter @temples/pipeline catalogue            # writes this file
pnpm --filter @temples/pipeline catalogue --dry-run  # prints the counts only
```

The query is in [`pipeline/catalogue/wikidata-temples.rq`](../../pipeline/catalogue/wikidata-temples.rq).
You can also paste it into [query.wikidata.org](https://query.wikidata.org/).

## Columns

| Column | Meaning |
|---|---|
| `wikidata` | Wikidata item ID |
| `name` | Wikidata label (English, otherwise an Indian language) |
| `religion` | Taken from the item's class: `hindu`, `jain`, `buddhist`, or `cave temple` |
| `status` | `dated`: earliest inception on or before 1600. `protected`: no inception date, but a heritage designation |
| `earliest_year` | First year the earliest inception statement allows. Negative means BCE. A century date is read as the century containing the stored year, so `1201` means "13th century" |
| `date_precision` | `year`, `decade`, `century` or `millennium`, as recorded on Wikidata |
| `lat`, `lon` | Coordinates from Wikidata |
| `heritage` | Heritage designations (P1435), for example Monument of National Importance |
| `enwiki` | English Wikipedia article |
| `in_archive` | `yes` if a record in `data/temples` already has this Wikidata ID |

## Known gaps

- **Most temples on Wikidata have no inception date.** Of about 16,500 temples in India, only about 60 are dated
  to 1600 or earlier. 15,000+ items are undated and have no heritage designation, so they are left out.
  The ASI's list of Monuments of National Importance and the state lists are the next sources to merge.
  Dates confirmed during curation should go back to Wikidata.
- **Some dates are wrong.** For example, a "year 17" is probably meant as the 17th century. Check every row.
- **Rock-cut Buddhist sites** such as Ajanta and Karla are usually classed on Wikidata as caves, chaityas or
  archaeological sites, not temples, so few appear here. They need their own query.
- The data is from Wikidata and is CC0.
