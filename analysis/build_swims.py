"""Build data/processed/swims.csv: one row per swim, from activities.csv.

Run it from the project folder:  python analysis/build_swims.py
"""

from pathlib import Path

import numpy as np
import pandas as pd

# Where the input file is and where the result goes.
PROJECT = Path(__file__).resolve().parent.parent
CSV_PATH = PROJECT / "data" / "raw" / "activities.csv"
OUT_PATH = PROJECT / "data" / "processed" / "swims.csv"


def main():
    # Step 1: load the activity list and keep only the swims.
    activities = pd.read_csv(CSV_PATH)
    swims = activities[activities["Activity Type"] == "Swim"]

    # Step 2: pick the columns we need.
    # "Distance.1" is always in metres (the first "Distance" column mixes km and m).
    table = pd.DataFrame({
        "date": pd.to_datetime(swims["Activity Date"], format="%b %d, %Y, %I:%M:%S %p").dt.date,
        "distance_m": swims["Distance.1"],
        "moving_time_s": swims["Moving Time"],
    })

    # Step 3: pace per 100 metres, in minutes. A swim with 0 metres gets an empty pace.
    distance = table["distance_m"].replace(0, np.nan)
    table["pace_min_per_100m"] = (table["moving_time_s"] / 60 / (distance / 100)).round(2)

    # Step 4: mark swims whose numbers can't be trusted, so charts can leave them out.
    # - Pace slower than 3 min per 100 m: on 11 and 14 October the watch probably kept
    #   running during breaks, so the moving time is far too long (my usual pace is about 2).
    # - 0 metres: on 5 November no distance was recorded, so there is no pace at all.
    table["exclude"] = (table["pace_min_per_100m"] > 3) | (table["distance_m"] == 0)

    # Step 5: oldest swim first, save, and print a short report.
    table = table.sort_values("date")
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    table.to_csv(OUT_PATH, index=False)

    print(f"Swims: {len(table)}")
    print(table.to_string(index=False))


if __name__ == "__main__":
    main()
