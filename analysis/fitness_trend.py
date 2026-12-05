"""Am I getting faster? A regression on my kilometre splits.

Reads data/processed/splits.csv and writes data/processed/fitness_trend.json.
Run it from the project folder:  python analysis/fitness_trend.py
"""

import json
from pathlib import Path

import pandas as pd
import statsmodels.formula.api as smf

# Where the input file is and where the result goes.
PROJECT = Path(__file__).resolve().parent.parent
SPLITS_PATH = PROJECT / "data" / "processed" / "splits.csv"
OUT_PATH = PROJECT / "data" / "processed" / "fitness_trend.json"

# How one step of each input is described in plain words.
# Pace is in seconds per km, so a negative number means faster.
LABELS = {
    "weeks": "per week since my first run",
    "avg_slope_pct": "per 1 % of slope",
    "temperature_c": "per 1 °C warmer",
    "km": "per kilometre further into the run",
    "avg_hr": "per 1 heartbeat per minute higher",
}


def fit_model(data, formula):
    """Fit an ordinary least squares regression with errors clustered by run.

    Kilometres from the same run are alike (same day, same legs, same weather), so
    they are not independent. Clustering by activity_id makes the uncertainty honest.
    With few runs we use the t-distribution, which gives slightly wider, safer intervals.
    """
    return smf.ols(formula, data=data).fit(
        cov_type="cluster", cov_kwds={"groups": data["activity_id"]}, use_t=True)


def describe(name, data, result):
    """Print one model in plain words and return its key numbers for the JSON file."""
    ci = result.conf_int(alpha=0.05)
    print(f"\n=== {name} ===")
    print(f"Rows (kilometres): {len(data)}   Runs: {data['activity_id'].nunique()}")

    coefficients = {}
    for term, label in LABELS.items():
        if term not in result.params:
            continue
        estimate = result.params[term]
        low, high = ci.loc[term]
        # A negative number means fewer seconds per km, i.e. faster.
        word = "faster" if estimate < 0 else "slower"
        print(f"  {abs(estimate):5.1f} seconds per km {word} {label}"
              f"   (95% CI: {low:+.1f} to {high:+.1f} s/km)")
        coefficients[term] = {"seconds_per_km": round(estimate, 2),
                              "ci_low": round(low, 2), "ci_high": round(high, 2),
                              "unit": f"seconds per km {label}"}
    print(f"  R squared: {result.rsquared:.2f}")

    return {"rows": len(data), "runs": int(data["activity_id"].nunique()),
            "r_squared": round(result.rsquared, 3), "coefficients": coefficients}


def trend_sentence(model_numbers, intro):
    """Turn the weekly trend of one model into one plain sentence."""
    week = model_numbers["coefficients"]["weeks"]
    est, low, high = week["seconds_per_km"], week["ci_low"], week["ci_high"]
    direction = "faster" if est < 0 else "slower"
    if high < 0:
        certainty = "and the whole confidence interval is on the faster side, so this is a real trend in this data"
    elif low > 0:
        certainty = "and the whole confidence interval is on the slower side, so this is a real trend in this data"
    else:
        certainty = (f"but the confidence interval ({low:+.1f} to {high:+.1f}) includes zero, "
                     "so I can't tell it apart from no change")
    return f"{intro}, I got about {abs(est):.1f} seconds per km {direction} each week, {certainty}."


def main():
    # Step 1: load the splits and keep only full kilometres where I was actually running.
    splits = pd.read_csv(SPLITS_PATH, parse_dates=["date"])
    data = splits[(splits["distance_m"] >= 999) & (~splits["standing_still"])].copy()

    # Step 2: make the columns the model needs: pace in seconds per km,
    # and the number of weeks between my very first run and this run.
    data["pace_s"] = data["pace_min_per_km"] * 60
    first_run = data["date"].min()
    data["weeks"] = (data["date"] - first_run).dt.days / 7

    # Step 3: model 1 uses all runs: pace explained by time, slope, temperature and km number.
    formula = "pace_s ~ weeks + avg_slope_pct + temperature_c + km"
    model1 = describe("Model 1: all runs", data, fit_model(data, formula))

    # Step 4: model 2 uses only runs with heart rate (the watch) and adds heart rate.
    # It asks: at the same heart rate, slope and temperature, am I getting faster?
    watch = data[data["avg_hr"].notna()]
    model2 = describe("Model 2: watch runs with heart rate", watch,
                      fit_model(watch, formula + " + avg_hr"))

    # Step 5: what the result means, in three plain sentences built from the numbers.
    meaning = [
        trend_sentence(model1, "Across all runs, after allowing for slope, temperature and kilometre number"),
        trend_sentence(model2, "On watch runs, at the same heart rate, slope and temperature"),
        f"Together the inputs explain {model1['r_squared']:.0%} of the differences in pace "
        f"across all runs and {model2['r_squared']:.0%} on watch runs; the rest is things "
        "the data doesn't capture, such as how hard I meant to run that day.",
    ]

    # Step 6: honest limits of this analysis.
    limits = [
        f"The time span is short ({first_run:%d %b} to {data['date'].max():%d %b %Y}), "
        "so a weekly trend can easily be noise or a few good days.",
        f"Heart rate only exists for watch runs since {watch['date'].min():%d %b}, "
        f"so model 2 rests on {model2['runs']} runs and its answer is very uncertain.",
        "Easy runs and hard runs are mixed together, and the model doesn't know which was "
        "which, so a change in how I trained can look like a change in fitness.",
    ]
    print("\nWhat it means:")
    for sentence in meaning:
        print(" -", sentence)
    print("\nLimits:")
    for sentence in limits:
        print(" -", sentence)

    # Step 7: save the key numbers so the website can read them later.
    result = {
        "first_run_date": first_run.date().isoformat(),
        "last_run_date": data["date"].max().date().isoformat(),
        "filter": "full kilometres (distance_m >= 999), not standing still",
        "pace_unit": "seconds per km; negative coefficients mean faster",
        "model_all_runs": model1,
        "model_watch_with_heart_rate": model2,
        "meaning": meaning,
        "limits": limits,
    }
    OUT_PATH.write_text(json.dumps(result, indent=2, ensure_ascii=False))
    print(f"\nSaved {OUT_PATH.relative_to(PROJECT)}")


if __name__ == "__main__":
    main()
