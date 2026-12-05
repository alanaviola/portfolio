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

# Months in model 3. August is the baseline the other months are compared to.
MONTHS = ["Aug", "Sep", "Oct", "Nov"]
MONTH_NAMES = {"Sep": "September", "Oct": "October", "Nov": "November"}
MONTH_TERM = "C(month, Treatment(reference='Aug'))[T.{}]"
for short, long in MONTH_NAMES.items():
    LABELS[MONTH_TERM.format(short)] = f"in {long} than in August"

# Effort levels for the 10 km prediction: these heart-rate percentiles.
EFFORT_PERCENTILES = [75, 90, 95]
RACE_KM = 10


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
        # Month terms get a short key in the JSON file, e.g. "month_Sep".
        key = term
        for short in MONTH_NAMES:
            if term == MONTH_TERM.format(short):
                key = f"month_{short}"
        coefficients[key] = {"seconds_per_km": round(estimate, 2),
                              "ci_low": round(low, 2), "ci_high": round(high, 2),
                              "unit": f"seconds per km {label}"}
    print(f"  R squared: {result.rsquared:.2f}")

    return {"rows": len(data), "runs": int(data["activity_id"].nunique()),
            "r_squared": round(result.rsquared, 3), "coefficients": coefficients}


def format_time(seconds):
    """Write seconds as minutes:seconds, or hours:minutes:seconds when over an hour."""
    seconds = round(seconds)
    hours, rest = divmod(seconds, 3600)
    minutes, secs = divmod(rest, 60)
    return f"{hours}:{minutes:02d}:{secs:02d}" if hours else f"{minutes}:{secs:02d}"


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

    # Step 5: model 3 shows the shape of the change: each month compared with August,
    # instead of one straight line through all the weeks.
    data["month"] = pd.Categorical(data["date"].dt.strftime("%b"), categories=MONTHS)
    model3 = describe("Model 3: each month compared with August", data, fit_model(
        data, "pace_s ~ C(month, Treatment(reference='Aug')) + avg_slope_pct + temperature_c + km"))

    # Step 6: model 4 links pace to heart rate on watch runs, without a time trend,
    # so it can turn an effort level (heart rate) into an expected pace.
    model4_result = fit_model(watch, "pace_s ~ avg_hr + avg_slope_pct + km")
    model4 = describe("Model 4: pace from heart rate (watch runs)", watch, model4_result)

    # Step 7: how my heart rate is spread across these kilometres.
    hr = watch["avg_hr"]
    hr_distribution = {"median": hr.median(), "p75": hr.quantile(0.75), "p90": hr.quantile(0.90),
                       "p95": hr.quantile(0.95), "max": hr.max()}
    hr_distribution = {k: round(float(v), 1) for k, v in hr_distribution.items()}
    print("\nHeart rate across watch kilometres (beats per minute):")
    print("  " + "   ".join(f"{k}: {v:.0f}" for k, v in hr_distribution.items()))

    # Step 8: my three hardest watch runs of at least 8 km (highest average heart rate).
    # Whole runs are used here, including stops and the last partial kilometre.
    runs = splits[splits["avg_hr"].notna()].groupby("activity_id").apply(
        lambda run: pd.Series({
            "date": run["date"].iloc[0].date().isoformat(),
            "distance_km": round(run["distance_m"].sum() / 1000, 2),
            # Heart rate weighted by time, so a slow kilometre counts for its full length.
            "avg_hr": round((run["avg_hr"] * run["time_s"]).sum() / run["time_s"].sum(), 1),
            "pace_s": round(run["time_s"].sum() / (run["distance_m"].sum() / 1000), 1),
        }), include_groups=False)
    hardest = runs[runs["distance_km"] >= 8].sort_values("avg_hr", ascending=False).head(3)
    print(f"\nHardest watch runs of at least 8 km ({len(runs[runs['distance_km'] >= 8])} exist):")
    for _, run in hardest.iterrows():
        print(f"  {run['date']}  {run['distance_km']:.1f} km  "
              f"heart rate {run['avg_hr']:.0f}  pace {format_time(run['pace_s'])} per km")

    # Step 9: predicted flat 10 km time at three effort levels.
    # Flat means slope 0. Kilometre 5.5 is the middle of kilometres 1 to 10, so its
    # predicted pace times 10 equals the sum of the ten predicted kilometres.
    efforts = pd.DataFrame({"avg_hr": [hr.quantile(p / 100) for p in EFFORT_PERCENTILES],
                            "avg_slope_pct": 0.0, "km": (RACE_KM + 1) / 2})
    frame = model4_result.get_prediction(efforts).summary_frame(alpha=0.05)
    predictions = []
    print(f"\nPredicted flat {RACE_KM} km time:")
    for p, (_, effort), (_, row) in zip(EFFORT_PERCENTILES, efforts.iterrows(), frame.iterrows()):
        time, low, high = (row["mean"] * RACE_KM, row["obs_ci_lower"] * RACE_KM,
                           row["obs_ci_upper"] * RACE_KM)
        print(f"  {p}th percentile heart rate ({effort['avg_hr']:.0f}): {format_time(time)}"
              f"   (95% prediction interval {format_time(low)} to {format_time(high)})")
        predictions.append({"heart_rate_percentile": p, "heart_rate": round(effort["avg_hr"], 1),
                            "time_s": round(time), "interval_low_s": round(low),
                            "interval_high_s": round(high)})
    print("\nWhat a prediction interval is:")
    print("  A confidence interval says how sure we are about the average pace at that heart rate;")
    print("  a prediction interval is wider, because it also includes how much one single run")
    print("  scatters around that average. So it is the range one real 10 km at that effort")
    print("  would land in 95 times out of 100, if the model is right.")

    # Step 10: what the result means, in plain sentences built from the numbers.
    month_parts = []
    for short, long in MONTH_NAMES.items():
        c = model3["coefficients"][f"month_{short}"]
        word = "faster" if c["seconds_per_km"] < 0 else "slower"
        month_parts.append(f"{long} {abs(c['seconds_per_km']):.0f} s/km {word}")
    middle = predictions[1]
    meaning = [
        trend_sentence(model1, "Across all runs, after allowing for slope, temperature and kilometre number"),
        trend_sentence(model2, "On watch runs, at the same heart rate, slope and temperature"),
        f"Together the inputs explain {model1['r_squared']:.0%} of the differences in pace "
        f"across all runs and {model2['r_squared']:.0%} on watch runs; the rest is things "
        "the data doesn't capture, such as how hard I meant to run that day.",
        "Compared with August, after allowing for slope, temperature and kilometre number, I was: "
        + ", ".join(month_parts) + "; see the confidence intervals before reading a pattern into this.",
        f"At my 90th percentile heart rate ({middle['heart_rate']:.0f}), the model expects a flat "
        f"{RACE_KM} km in about {format_time(middle['time_s'])}, but one real race could land "
        f"anywhere from {format_time(middle['interval_low_s'])} to {format_time(middle['interval_high_s'])}.",
    ]

    # Step 11: honest limits of this analysis.
    limits = [
        f"The time span is short ({first_run:%d %b} to {data['date'].max():%d %b %Y}), "
        "so a weekly trend can easily be noise or a few good days.",
        f"Heart rate only exists for watch runs since {watch['date'].min():%d %b}, "
        f"so models 2 and 4 rest on {model2['runs']} runs and their answers are very uncertain.",
        "Easy runs and hard runs are mixed together, and the model doesn't know which was "
        "which, so a change in how I trained can look like a change in fitness.",
        "Each month is compared with August, which has only "
        f"{data.loc[data['month'] == 'Aug', 'activity_id'].nunique()} runs, so every month "
        "comparison inherits August's uncertainty.",
        f"The {RACE_KM} km prediction assumes I can hold that heart rate for the whole distance; "
        f"only {len(runs[runs['distance_km'] >= RACE_KM])} watch runs were {RACE_KM} km or longer, "
        "and a high heart rate measured over single training kilometres may not be sustainable for a race.",
        f"The {RACE_KM} km interval is the one-kilometre interval times {RACE_KM}. That is right if a "
        "run's kilometres are all fast or all slow together, and a bit too wide if they vary on their own.",
    ]
    print("\nWhat it means:")
    for sentence in meaning:
        print(" -", sentence)
    print("\nLimits:")
    for sentence in limits:
        print(" -", sentence)

    # Step 12: save the key numbers so the website can read them later.
    result = {
        "first_run_date": first_run.date().isoformat(),
        "last_run_date": data["date"].max().date().isoformat(),
        "filter": "full kilometres (distance_m >= 999), not standing still",
        "pace_unit": "seconds per km; negative coefficients mean faster",
        "model_all_runs": model1,
        "model_watch_with_heart_rate": model2,
        "model_months_vs_august": model3,
        "model_pace_from_heart_rate": model4,
        "heart_rate_distribution_bpm": hr_distribution,
        "hardest_runs_8km_plus": hardest.to_dict(orient="records"),
        "predicted_flat_10km": predictions,
        "meaning": meaning,
        "limits": limits,
    }
    OUT_PATH.write_text(json.dumps(result, indent=2, ensure_ascii=False))
    print(f"\nSaved {OUT_PATH.relative_to(PROJECT)}")


if __name__ == "__main__":
    main()
