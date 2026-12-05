"""Chart: every clean kilometre since August, with the average pace per month.

Reads data/processed/splits.csv and saves analysis/fitness_chart.png.
Run it from the project folder:  python analysis/fitness_chart.py
"""

from pathlib import Path

import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import pandas as pd
from matplotlib.ticker import FuncFormatter

# Reuse the same regression (errors clustered by run) as the fitness trend analysis.
from fitness_trend import MONTHS, fit_model

# Where the input file is and where the picture goes.
PROJECT = Path(__file__).resolve().parent.parent
SPLITS_PATH = PROJECT / "data" / "processed" / "splits.csv"
OUT_PATH = PROJECT / "analysis" / "fitness_chart.png"

# Colours from my website. The site's blue (#2447b8) is too dark to see on black,
# so the phone dots use a lighter version of it.
BACKGROUND = "#000000"
TEXT = "#f5f2ea"
PHONE_BLUE = "#7187d1"
WATCH_GOLD = "#f1cf7a"
MONTH_NAMES = {"Aug": "August", "Sep": "September", "Oct": "October", "Nov": "November"}


def pace_label(minutes, _position=None):
    """Write a pace like 6.5 minutes as 6:30."""
    whole = int(minutes)
    seconds = round((minutes - whole) * 60)
    if seconds == 60:
        whole, seconds = whole + 1, 0
    return f"{whole}:{seconds:02d}"


def main():
    # Step 1: load the splits and keep only clean kilometres
    # (full kilometres where I wasn't standing still), the same filter as the analysis.
    splits = pd.read_csv(SPLITS_PATH, parse_dates=["date"])
    data = splits[(splits["distance_m"] >= 999) & (~splits["standing_still"])].copy()
    data["pace_s"] = data["pace_min_per_km"] * 60
    data["month"] = pd.Categorical(data["date"].dt.strftime("%b"), categories=MONTHS)

    # Step 2: average pace per month with a 95% confidence interval, clustered by run.
    # "- 1" removes the shared starting value, so each month gets its own average pace.
    result = fit_model(data, "pace_s ~ C(month) - 1")
    ci = result.conf_int(alpha=0.05)
    months = pd.DataFrame({
        "month": MONTHS,
        "pace": [result.params[f"C(month)[{m}]"] / 60 for m in MONTHS],
        "low": [ci.loc[f"C(month)[{m}]", 0] / 60 for m in MONTHS],
        "high": [ci.loc[f"C(month)[{m}]", 1] / 60 for m in MONTHS],
        # Put each month's marker at the average date of that month's kilometres.
        "date": [data.loc[data["month"] == m, "date"].mean() for m in MONTHS],
    })

    # Step 3: the one-line finding for the subtitle, built from the monthly averages.
    first, last = months.iloc[0], months.iloc[-1]
    best = months.loc[months["pace"].idxmin()]
    subtitle = (f"Average pace went from {pace_label(first['pace'])} in {MONTH_NAMES[first['month']]} "
                f"to {pace_label(best['pace'])} in {MONTH_NAMES[best['month']]}, "
                f"then eased to {pace_label(last['pace'])} in {MONTH_NAMES[last['month']]} (min per km)")

    # Step 4: set up a dark chart in my website's style.
    plt.rcParams.update({
        "font.family": "sans-serif",
        "font.sans-serif": ["Inter", "Helvetica Neue", "Helvetica", "Arial", "DejaVu Sans"],
        "text.color": TEXT, "axes.labelcolor": TEXT,
        "xtick.color": TEXT, "ytick.color": TEXT,
    })
    fig, ax = plt.subplots(figsize=(10, 6), dpi=200)
    fig.patch.set_facecolor(BACKGROUND)
    ax.set_facecolor(BACKGROUND)

    # Step 5: one small dot per kilometre, blue for phone runs and gold for watch runs.
    for source, colour, label in [("gps", PHONE_BLUE, "Phone runs"), ("watch", WATCH_GOLD, "Watch runs")]:
        part = data[data["source"] == source]
        ax.scatter(part["date"], part["pace_min_per_km"], s=12, color=colour, alpha=0.75,
                   linewidths=0, label=label, zorder=2)

    # Step 6: on top, a white marker per month at its average pace, with a vertical
    # line showing the 95% confidence interval.
    ax.errorbar(months["date"], months["pace"],
                yerr=[months["pace"] - months["low"], months["high"] - months["pace"]],
                fmt="o", color="white", markersize=8, elinewidth=1.8, capsize=0,
                markeredgecolor=BACKGROUND, markeredgewidth=1.2,
                label="Monthly average (95% CI)", zorder=3)

    # Step 7: flip the pace axis so faster is higher, and write pace as minutes:seconds.
    ax.invert_yaxis()
    ax.yaxis.set_major_formatter(FuncFormatter(pace_label))
    ax.set_ylabel("Pace (min per km)")
    # Show whole months, from the 1st of my first month to the 1st after my last, so every month gets a label.
    start = data["date"].min().to_period("M").to_timestamp()
    end = (data["date"].max().to_period("M") + 1).to_timestamp()
    ax.set_xlim(start, end)
    ax.xaxis.set_major_locator(mdates.MonthLocator())
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b"))

    # Step 8: very faint grid lines and no box around the chart.
    ax.grid(color=TEXT, alpha=0.08, linewidth=0.6)
    ax.set_axisbelow(True)
    for spine in ax.spines.values():
        spine.set_visible(False)
    ax.tick_params(length=0)

    # Step 9: title, subtitle and a small legend.
    fig.text(0.07, 0.95, "Every kilometre since August", fontsize=18, fontweight="bold", color=TEXT)
    fig.text(0.07, 0.905, subtitle, fontsize=10.5, color=TEXT, alpha=0.75)
    legend = ax.legend(loc="lower right", frameon=False, fontsize=9)
    for text in legend.get_texts():
        text.set_color(TEXT)

    # Step 10: save the picture.
    fig.subplots_adjust(left=0.07, right=0.97, top=0.86, bottom=0.08)
    fig.savefig(OUT_PATH, facecolor=BACKGROUND)
    print(f"Saved {OUT_PATH.relative_to(PROJECT)}")
    print(months.assign(pace=months["pace"].map(pace_label), low=months["low"].map(pace_label),
                        high=months["high"].map(pace_label)).to_string(index=False))


if __name__ == "__main__":
    main()
