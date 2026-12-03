import pandas as pd
import matplotlib.pyplot as plt

# Load runs the same way as explore.py (run this from the project folder)
df = pd.read_csv("data/raw/activities.csv")
runs = df[df["Activity Type"] == "Run"]
runs = runs[["Activity Date", "Distance.1", "Moving Time", "Weather Temperature"]]
runs = runs.rename(columns={"Distance.1": "Distance"})
runs["pace_min_per_km"] = (runs["Moving Time"] / 60) / (runs["Distance"] / 1000)

# Turn the date text (e.g. "Nov 27, 2026, 3:04:23 PM") into a real date
runs["Activity Date"] = pd.to_datetime(runs["Activity Date"], format="%b %d, %Y, %I:%M:%S %p")

# One dot per run, coloured by temperature (blue = cold, red = warm)
fig, ax = plt.subplots(figsize=(10, 5))
dots = ax.scatter(runs["Activity Date"], runs["pace_min_per_km"],
                  c=runs["Weather Temperature"], cmap="coolwarm")
fig.colorbar(dots, label="Temperature (°C)")

# Flip the y axis so faster runs (lower pace) are higher
ax.invert_yaxis()

# Title and axis labels; tilt the dates so they don't overlap
ax.set(title="My running pace over time", xlabel="Date", ylabel="Pace (minutes per km)")
fig.autofmt_xdate()

# Save the chart as an image
fig.savefig("analysis/pace_over_time.png", dpi=150, bbox_inches="tight")
