"""Build data/processed/splits.csv: one row per kilometre of every run.

Run it from the project folder:  python analysis/build_splits.py
"""

import gzip
import io
import zipfile
from pathlib import Path

import fitparse
import gpxpy
import gpxpy.geo
import numpy as np
import pandas as pd

# Where the input files are and where the result goes.
PROJECT = Path(__file__).resolve().parent.parent
ZIP_PATH = next((PROJECT / "data" / "raw").glob("export_*.zip"))
CSV_PATH = PROJECT / "data" / "raw" / "activities.csv"
OUT_PATH = PROJECT / "data" / "processed" / "splits.csv"

# Rules from the brief.
PIECE_M = 1000          # length of one piece in metres
MIN_LAST_PIECE_M = 500  # a last piece shorter than this is dropped
STANDING_PACE = 12.0    # slower than this (minutes per km) counts as standing still


def read_gpx(raw_bytes):
    """Turn a GPX file into a table of points: seconds, distance, height, heart rate.

    GPX files from Strava have no distance, so we add up the straight-line
    distance between each pair of GPS points. The GPS positions stay inside
    this function and are never saved.
    """
    gpx = gpxpy.parse(raw_bytes.decode("utf-8"))
    rows = []
    previous = None
    distance = 0.0
    for track in gpx.tracks:
        for segment in track.segments:
            for point in segment.points:
                # Add the distance from the previous point to this one.
                if previous is not None:
                    distance += gpxpy.geo.haversine_distance(
                        previous.latitude, previous.longitude,
                        point.latitude, point.longitude)
                previous = point
                rows.append({"time": point.time, "distance": distance,
                             "elevation": point.elevation, "hr": np.nan})
    return pd.DataFrame(rows)


def read_fit(raw_bytes):
    """Turn a FIT file into the same table of points.

    FIT files already contain distance, height and heart rate, so we just copy them.
    """
    fit = fitparse.FitFile(io.BytesIO(raw_bytes))
    rows = []
    for record in fit.get_messages("record"):
        values = record.get_values()
        elevation = values.get("enhanced_altitude", values.get("altitude"))
        rows.append({"time": values.get("timestamp"),
                     "distance": values.get("distance"),
                     "elevation": elevation,
                     "hr": values.get("heart_rate", np.nan)})
    return pd.DataFrame(rows)


def read_recording(zip_file, filename):
    """Open one recording file from the zip, unzip it if it ends in .gz, and read it."""
    raw_bytes = zip_file.read(filename)
    if filename.endswith(".gz"):
        raw_bytes = gzip.decompress(raw_bytes)
        filename = filename[:-3]
    if filename.endswith(".gpx"):
        points = read_gpx(raw_bytes)
    elif filename.endswith(".fit"):
        points = read_fit(raw_bytes)
    else:
        raise ValueError(f"unknown file type: {filename}")

    # Clean up: drop points with no time or distance, sort by time,
    # and turn the clock time into "seconds since the start".
    points = points.dropna(subset=["time", "distance"]).sort_values("time")
    points["seconds"] = (points["time"] - points["time"].iloc[0]).dt.total_seconds()
    # Distance must never go backwards (GPS glitches); keep the running maximum.
    points["distance"] = points["distance"].astype(float).cummax()
    # Fill small gaps in height by drawing a straight line between known heights.
    points["elevation"] = points["elevation"].astype(float).interpolate(limit_direction="both")
    return points.reset_index(drop=True)


def cut_into_pieces(points):
    """Cut one run into 1 km pieces and calculate the numbers for each piece."""
    total = points["distance"].iloc[-1]
    pieces = []
    start = 0.0
    km = 1
    while start < total:
        end = min(start + PIECE_M, total)
        length = end - start

        # Drop the last piece if it is too short to be meaningful.
        if length < MIN_LAST_PIECE_M and end == total:
            break

        # Find the exact time and height where the piece starts and ends,
        # by reading between the two nearest recorded points.
        t_start, t_end = np.interp([start, end], points["distance"], points["seconds"])
        h_start, h_end = np.interp([start, end], points["distance"], points["elevation"])

        # Take the recorded points inside the piece, plus the two edges, in order.
        inside = points[(points["distance"] > start) & (points["distance"] < end)]
        heights = np.concatenate([[h_start], inside["elevation"].to_numpy(), [h_end]])

        # Height gained = sum of all the small climbs; height lost = sum of all the drops.
        steps = np.diff(heights)
        gain = steps[steps > 0].sum()
        loss = -steps[steps < 0].sum()

        # Time, pace (minutes per km) and slope (net height change over distance).
        seconds = t_end - t_start
        pace = (seconds / 60) / (length / 1000)
        slope = (h_end - h_start) / length * 100

        # Average heart rate inside the piece (empty if the file has none).
        hr = inside["hr"].mean() if inside["hr"].notna().any() else np.nan

        pieces.append({"km": km, "distance_m": round(length, 1),
                       "time_s": round(seconds, 1), "pace_min_per_km": round(pace, 2),
                       "avg_hr": round(hr, 1) if pd.notna(hr) else np.nan,
                       "elev_gain_m": round(gain, 1), "elev_loss_m": round(loss, 1),
                       "avg_slope_pct": round(slope, 2)})
        start = end
        km += 1
    return pieces


def main():
    # Step 1: load the activity list and keep only the runs.
    activities = pd.read_csv(CSV_PATH)
    runs = activities[activities["Activity Type"] == "Run"]

    all_rows = []
    problems = []
    runs_read = 0

    # Step 2: open the zip once and go through the runs one by one.
    with zipfile.ZipFile(ZIP_PATH) as zip_file:
        for _, run in runs.iterrows():
            filename = run["Filename"]
            try:
                points = read_recording(zip_file, filename)
                if len(points) < 2 or points["distance"].iloc[-1] <= 0:
                    raise ValueError("fewer than two usable points or no distance")
            except Exception as error:  # keep going, but remember what failed
                problems.append(f"{filename}: {error}")
                continue
            runs_read += 1

            # Step 3: GPS wobble makes the distance from the file too long or too short.
            # Stretch or shrink every distance in this run by the same factor, so the
            # run's total equals Strava's official distance ("Distance.1", in metres).
            official_m = run["Distance.1"]
            points["distance"] = points["distance"] * official_m / points["distance"].iloc[-1]

            # Remember where the data came from: GPX files are phone GPS, FIT files are the watch.
            source = "gps" if ".gpx" in filename else "watch"

            # Step 4: cut the run into kilometres and add the run's details to each row.
            # Temperature comes from Strava's weather lookup (the watch recorded none).
            date = pd.to_datetime(run["Activity Date"], format="%b %d, %Y, %I:%M:%S %p").date()
            for piece in cut_into_pieces(points):
                all_rows.append({"activity_id": run["Activity ID"], "date": date,
                                 **piece, "temperature_c": run["Weather Temperature"],
                                 "source": source})

    # Step 5: build the table, oldest run first, and flag kilometres where I was standing still.
    splits = pd.DataFrame(all_rows).sort_values(["date", "activity_id", "km"])
    splits["standing_still"] = splits["pace_min_per_km"] > STANDING_PACE

    # Step 6: safety check: no GPS coordinates or names may end up in the file.
    forbidden = {"lat", "lon", "latitude", "longitude", "position", "name", "location"}
    assert not any(word in col.lower() for col in splits.columns for word in forbidden)

    # Step 7: save the result and print a short report.
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    splits.to_csv(OUT_PATH, index=False)

    print(f"Runs in activities.csv: {len(runs)}")
    print(f"Runs read: {runs_read}")
    print(f"Kilometre rows: {len(splits)}")
    print(f"Rows with heart rate: {splits['avg_hr'].notna().sum()}")
    print(f"Rows flagged as standing still: {splits['standing_still'].sum()}")
    print("Files that could not be read:", problems if problems else "none")
    print()
    print(splits.head().to_string(index=False))


if __name__ == "__main__":
    main()
