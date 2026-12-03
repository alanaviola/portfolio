import pandas as pd

# Show every column when printing, instead of hiding some behind "..."
pd.set_option("display.max_columns", None)
pd.set_option("display.width", 200)

# 1. Load the Strava export (run this from the project folder)
df = pd.read_csv("data/raw/activities.csv")

# 2. Keep only runs
runs = df[df["Activity Type"] == "Run"]

# 3. Keep the columns we need; "Distance.1" is the second Distance column (metres)
columns = ["Activity Date", "Distance.1", "Moving Time", "Elevation Gain",
           "Average Heart Rate", "Weather Temperature"]
runs = runs[columns].rename(columns={"Distance.1": "Distance"})

# 4. Pace = minutes moving / kilometres run
runs["pace_min_per_km"] = (runs["Moving Time"] / 60) / (runs["Distance"] / 1000)

# 5. Print a summary
print("Number of runs:", len(runs))
print(runs.head())
print("Average pace (min/km):", round(runs["pace_min_per_km"].mean(), 2))
