"""Am I getting faster? A regression on my kilometre splits.

Reads data/processed/splits.csv and writes data/processed/fitness_trend.json.
Run it from the project folder:  python analysis/fitness_trend.py
"""

import json
from pathlib import Path

import numpy as np
import pandas as pd
import statsmodels.formula.api as smf
from scipy import stats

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

# Heart rates (beats per minute) for the 10 km prediction, and the race distance.
RACE_HEART_RATES = [168, 170, 172]
RACE_KM = 10

# The 10 km run I compare the prediction with, and the heart rate where I test for a bend.
CHECK_RUN_ID = 20756072409   # 27 Oct, 10.0 km
BEND_HR = 155


def fit_model(data, formula):
    """Fit an ordinary least squares regression with errors clustered by run.

    Kilometres from the same run are alike (same day, same legs, same weather), so
    they are not independent. Clustering by activity_id makes the uncertainty honest.
    With few runs we use the t-distribution, which gives slightly wider, safer intervals.
    """
    return smf.ols(formula, data=data).fit(
        cov_type="cluster", cov_kwds={"groups": data["activity_id"]}, use_t=True)


def fit_mixed(data, formula):
    """Fit a mixed model: the same line for every run, plus its own up-or-down shift per run.

    The shift per run is the "random intercept". It soaks up everything that makes a
    whole run faster or slower (sleep, legs, wind), so kilometres from the same run
    are no longer treated as independent.
    """
    return smf.mixedlm(formula, data, groups=data["activity_id"]).fit(reml=True)


def t_value(data):
    """The t-distribution value for a 95% interval, based on the number of runs.

    The number of runs, not kilometres, is what limits how sure we can be.
    """
    return stats.t.ppf(0.975, data["activity_id"].nunique() - 1)


def mixed_ci(data, result):
    """95% confidence intervals for a mixed model, using the cautious t-distribution."""
    t = t_value(data)
    return pd.DataFrame({0: result.fe_params - t * result.bse_fe,
                         1: result.fe_params + t * result.bse_fe})


def describe(name, data, result, ci=None):
    """Print one model in plain words and return its key numbers for the JSON file."""
    if ci is None:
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
    numbers = {"rows": len(data), "runs": int(data["activity_id"].nunique()),
               "coefficients": coefficients}

    # Ordinary regressions have an R squared. Mixed models instead report how much
    # whole runs differ from each other and how much kilometres wobble within a run.
    if hasattr(result, "rsquared"):
        print(f"  R squared: {result.rsquared:.2f}")
        numbers["r_squared"] = round(result.rsquared, 3)
    else:
        between = float(np.sqrt(result.cov_re.iloc[0, 0]))
        within = float(np.sqrt(result.scale))
        print(f"  Runs differ from each other by about ±{between:.0f} s/km (standard deviation)")
        print(f"  Kilometres wobble within a run by about ±{within:.0f} s/km (standard deviation)")
        numbers["between_run_sd_s_per_km"] = round(between, 1)
        numbers["within_run_sd_s_per_km"] = round(within, 1)
    return numbers


def predict_10km(data, result, heart_rate):
    """Predicted time for a whole flat 10 km run at one heart rate, with a 95% interval.

    The uncertainty has three parts, added up as variances:
    1. how unsure the model is about the line itself,
    2. how much a whole run sits above or below the line (counts fully: one race is one run),
    3. the kilometre-to-kilometre wobble, which averages out over 10 km (divided by 10).
    """
    # The average 10 km kilometre: this heart rate, flat, kilometre number 5.5 (middle of 1 to 10).
    x = pd.Series({"Intercept": 1.0, "avg_hr": heart_rate, "avg_slope_pct": 0.0,
                   "km": (RACE_KM + 1) / 2})
    pace = float(x @ result.fe_params[x.index])
    line_var = float(x @ result.cov_params().loc[x.index, x.index] @ x)
    run_var = float(result.cov_re.iloc[0, 0])
    km_var = float(result.scale) / RACE_KM
    half_width = t_value(data) * np.sqrt(line_var + run_var + km_var)
    return {"heart_rate": heart_rate, "time_s": round(pace * RACE_KM),
            "interval_low_s": round((pace - half_width) * RACE_KM),
            "interval_high_s": round((pace + half_width) * RACE_KM)}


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
    # It is a mixed model: one shared line, plus a random intercept (own shift) per run.
    hr_formula = "pace_s ~ avg_hr + avg_slope_pct + km"
    model4_result = fit_mixed(watch, hr_formula)
    model4 = describe("Model 4: pace from heart rate (watch runs, mixed model)", watch,
                      model4_result, ci=mixed_ci(watch, model4_result))
    print("\nWhat a random intercept per run means:")
    print("  Every run gets its own starting level: on some days all my kilometres are faster")
    print("  or slower than usual, for reasons the data doesn't show, like sleep, tired legs or wind.")
    print("  The model learns one shared link between heart rate and pace, and on top of it")
    print("  lets each run sit a fixed amount above or below that line.")
    print("  This way the 10 kilometres of one long run count as one day, not as ten separate")
    print("  pieces of evidence, which keeps the model from being overconfident.")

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

    # Step 9: predicted time for a whole flat 10 km run at three heart rates,
    # with an interval for one whole run (see predict_10km for how it is built).
    predictions = [predict_10km(watch, model4_result, h) for h in RACE_HEART_RATES]
    print(f"\nPredicted flat {RACE_KM} km time (whole run):")
    for p in predictions:
        print(f"  heart rate {p['heart_rate']}: {format_time(p['time_s'])}"
              f"   (95% prediction interval {format_time(p['interval_low_s'])}"
              f" to {format_time(p['interval_high_s'])})")

    # Step 10: sanity check against a real 10 km: 27 Oct.
    # The 27 Oct run is part of the data the model learned from, so I also refit the model
    # without it and predict again: that is the fairer test of a run the model hasn't seen.
    real = splits[splits["activity_id"] == CHECK_RUN_ID]
    real_time = real["time_s"].sum()
    real_hr = (real["avg_hr"] * real["time_s"]).sum() / real["time_s"].sum()
    real_slope = (real["avg_slope_pct"] * real["distance_m"]).sum() / real["distance_m"].sum()
    with_run = predict_10km(watch, model4_result, round(real_hr, 1))
    without = watch[watch["activity_id"] != CHECK_RUN_ID]
    without_run = predict_10km(without, fit_mixed(without, hr_formula), round(real_hr, 1))
    check = {"date": real["date"].iloc[0].date().isoformat(),
             "distance_km": round(real["distance_m"].sum() / 1000, 2),
             "actual_time_s": round(real_time), "actual_avg_hr": round(real_hr, 1),
             "actual_avg_slope_pct": round(real_slope, 2),
             "predicted_time_s": with_run["time_s"],
             "predicted_interval_s": [with_run["interval_low_s"], with_run["interval_high_s"]],
             "difference_s": round(real_time - with_run["time_s"]),
             "predicted_without_this_run_s": without_run["time_s"],
             "difference_without_this_run_s": round(real_time - without_run["time_s"])}
    print(f"\nSanity check, {check['date']} ({check['distance_km']} km, average heart rate "
          f"{real_hr:.1f}, average slope {real_slope:+.1f} %):")
    print(f"  Actual time:     {format_time(real_time)}")
    print(f"  Predicted (flat): {format_time(with_run['time_s'])}   (95% interval "
          f"{format_time(with_run['interval_low_s'])} to {format_time(with_run['interval_high_s'])})")
    print(f"  Difference: actual was {format_time(abs(check['difference_s']))} "
          f"{'faster' if check['difference_s'] < 0 else 'slower'} than predicted")
    print(f"  Model refit without this run predicts {format_time(without_run['time_s'])}: "
          f"actual was {format_time(abs(check['difference_without_this_run_s']))} "
          f"{'faster' if check['difference_without_this_run_s'] < 0 else 'slower'}")

    # Step 11: is the link between pace and heart rate a straight line?
    # Fit the same model once on all watch kilometres and once only on kilometres at
    # heart rate 155 or more. Both are reported; neither is chosen.
    high = watch[watch["avg_hr"] >= BEND_HR]
    straight = {}
    for label, subset in [("all_watch_km", watch), (f"hr_{BEND_HR}_or_more", high)]:
        fit = fit_mixed(subset, hr_formula)
        low_ci, high_ci = mixed_ci(subset, fit).loc["avg_hr"]
        straight[label] = {"rows": len(subset), "runs": int(subset["activity_id"].nunique()),
                           "seconds_per_km_per_bpm": round(float(fit.fe_params["avg_hr"]), 2),
                           "ci_low": round(float(low_ci), 2), "ci_high": round(float(high_ci), 2)}
    # The two fits share kilometres, so comparing their intervals is not a fair test.
    # A fair test is one model on all kilometres with an extra term that lets the line
    # bend at 155: if that extra term is clearly not zero, the line is not straight.
    watch_bend = watch.assign(hr_above_bend=(watch["avg_hr"] - BEND_HR).clip(lower=0))
    bend_fit = fit_mixed(watch_bend, hr_formula + " + hr_above_bend")
    bend_low, bend_high = mixed_ci(watch_bend, bend_fit).loc["hr_above_bend"]
    bend = float(bend_fit.fe_params["hr_above_bend"])
    straight["bend_at_155"] = {"change_in_seconds_per_km_per_bpm": round(bend, 2),
                               "ci_low": round(float(bend_low), 2),
                               "ci_high": round(float(bend_high), 2),
                               "clear": bool(bend_low > 0 or bend_high < 0)}
    print(f"\nStraight-line check (seconds per km per 1 bpm higher heart rate):")
    for label, s in straight.items():
        if label == "bend_at_155":
            continue
        print(f"  {label}: {s['seconds_per_km_per_bpm']:+.1f}   (95% CI {s['ci_low']:+.1f} to "
              f"{s['ci_high']:+.1f})   {s['rows']} km from {s['runs']} runs")
    print(f"  Change in the line above {BEND_HR}: {bend:+.1f}   (95% CI {bend_low:+.1f} to "
          f"{bend_high:+.1f}) -> {'clearly different' if straight['bend_at_155']['clear'] else 'not clearly different'}")

    print("\nWhat a prediction interval is:")
    print("  A confidence interval says how sure we are about the average pace at that heart rate;")
    print("  a prediction interval is wider, because it also includes how much one single run")
    print("  scatters around that average. So it is the range one real 10 km at that effort")
    print("  would land in 95 times out of 100, if the model is right.")

    # Step 12: what the result means, in plain sentences built from the numbers.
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
        f"At heart rate {middle['heart_rate']}, the model expects a flat {RACE_KM} km in about "
        f"{format_time(middle['time_s'])}, but one real race at that effort could land anywhere from "
        f"{format_time(middle['interval_low_s'])} to {format_time(middle['interval_high_s'])}.",
        f"On {real['date'].iloc[0]:%d %b} I ran {check['distance_km']:.0f} km in {format_time(real_time)} "
        f"at heart rate {real_hr:.0f}, {format_time(abs(check['difference_s']))} "
        f"{'faster' if check['difference_s'] < 0 else 'slower'} than the flat prediction; the route "
        f"averaged {real_slope:+.1f} % slope, which a flat prediction leaves out.",
        f"Above heart rate {BEND_HR} the link between heart rate and pace "
        + ("is clearly different from below it, so a straight line is not a good description."
           if straight["bend_at_155"]["clear"] else
           "is not clearly different from below it, so with this little data a straight line "
           "can't be ruled out, but it can't be confirmed either."),
    ]

    # Step 13: honest limits of this analysis.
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
        "The random intercept assumes a good or bad day shifts every kilometre of a run by the "
        f"same amount, and the {RACE_KM} km interval assumes the remaining kilometre-to-kilometre "
        "wobble is independent; if bad kilometres come in streaks, the interval is too narrow.",
        f"The {check['date']} check is a single run, so it can reveal a big miss but cannot "
        "prove the model is right.",
    ]
    # Step 13b: the same limits for the website, at most four, in plain language:
    # no model numbers, no statistics words. Dates and counts still come from the data.
    last_run = data["date"].max()
    limits_plain = [
        f"My data only covers {first_run:%-d %B} to {last_run:%-d %B %Y}, about "
        f"{round((last_run - first_run).days / 7)} weeks, so a trend can come from a few good or bad days.",
        f"My heart rate was only recorded from {watch['date'].min():%-d %B}, "
        f"on {watch['activity_id'].nunique()} runs.",
        "Easy runs and hard runs are mixed together, and the data can't tell which was which.",
        f"The {RACE_KM} km estimate is for a fresh run. In the triathlon I run it after swimming "
        "and cycling, and I have no data for that yet.",
    ]

    print("\nWhat it means:")
    for sentence in meaning:
        print(" -", sentence)
    print("\nLimits:")
    for sentence in limits:
        print(" -", sentence)

    # Step 14: save the key numbers so the website can read them later.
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
        "check_27_oct_10km": check,
        "straight_line_check": straight,
        "meaning": meaning,
        "limits": limits,
        "limits_plain": limits_plain,
    }
    OUT_PATH.write_text(json.dumps(result, indent=2, ensure_ascii=False))
    print(f"\nSaved {OUT_PATH.relative_to(PROJECT)}")


if __name__ == "__main__":
    main()
