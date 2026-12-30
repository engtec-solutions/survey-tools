#!/usr/bin/env python3
"""Compares traverse-cli and grid-cli with a separate calculation in Python.

This script shares no code with the calculator. It writes the traverse as a general problem, gives
it to scipy.optimize.least_squares with numerical derivatives, and compares the answers. The
Bowditch part uses decimal degrees and complex numbers. The grid transformations are solved with
numpy as linear equations, or by a search for the rotation when the scale is fixed.

Needs numpy and scipy. Usage: python3 tools/crosscheck.py [NUMBER_OF_RANDOM_TRAVERSES]
"""

import json
import math
import pathlib
import random
import subprocess
import sys

import numpy as np
from scipy.optimize import least_squares, minimize_scalar
from scipy.stats import chi2

ROOT = pathlib.Path(__file__).resolve().parent.parent
CLI = ROOT / "target" / "debug" / "traverse-cli"
GRID_CLI = CLI.with_name("grid-cli")


def run_cli(traverse, program=CLI):
    done = subprocess.run([program, "-"], input=json.dumps(traverse), capture_output=True, text=True)
    result = json.loads(done.stdout)
    assert result["ok"], result
    return result


def bearing(a, b):
    return math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])) % 360


def half(x):
    return (x + 180) % 360 - 180


def point(p):
    return (p["e"], p["n"])


def degrees(dms):
    return dms[0] + dms[1] / 60 + dms[2] / 3600


def bowditch(t):
    start, end = point(t["start"]), point(t["end"])
    angles = [degrees(a["dms"]) for a in t["angles"]]
    dist = [l["dist"] for l in t["legs"]]
    first = bearing(start, point(t["start_ref"]))
    # Closed form: the final bearing is the start bearing plus all angles plus 180 for each leg.
    misclosure = half(first + sum(angles) + 180 * len(dist) - bearing(end, point(t["end_ref"])))
    share = misclosure / len(angles)
    path, turned = [], first
    for i, length in enumerate(dist):
        turned += angles[i] - share + (180 if i else 0)
        path.append(length * np.exp(1j * math.radians(90 - turned)))  # E + iN
    error = complex(*start) + sum(path) - complex(*end)
    z, stations = complex(*start), []
    for length, step in zip(dist, path):
        z += step - error * length / sum(dist)
        stations.append(z)
    return misclosure * 3600, error, stations


def adjust(t, approx):
    s = {"angle_sec": 5.0, "dist_mm": 2.0, "dist_ppm": 2.0, **t.get("sigma", {})}
    angles = [degrees(a["dms"]) for a in t["angles"]]
    dist = [l["dist"] for l in t["legs"]]
    sd = [math.hypot(s["dist_mm"], s["dist_ppm"] * d / 1000) for d in dist]

    def standardised(x):
        pts = [point(t["start_ref"]), point(t["start"])]
        pts += [(approx[i].real + x[2 * i] / 1000, approx[i].imag + x[2 * i + 1] / 1000)
                for i in range(len(x) // 2)]
        pts += [point(t["end"]), point(t["end_ref"])]
        v = [half(bearing(pts[i], pts[i + 1]) - bearing(pts[i], pts[i - 1]) - angles[i - 1]) * 3600
             / s["angle_sec"] for i in range(1, len(pts) - 1)]
        v += [(math.dist(pts[i + 1], pts[i + 2]) - dist[i]) * 1000 / sd[i]
              for i in range(len(dist))]
        return np.array(v)

    # The unknowns are millimetres from the approximate positions, for good numerical scaling.
    sol = least_squares(standardised, np.zeros(2 * len(approx)), jac="3-point", method="lm",
                        xtol=1e-14, ftol=1e-14, gtol=1e-14, diff_step=1e-3, x_scale=1.0)
    x = sol.x
    # Derivatives by central differences of 1 mm at the solution.
    step = np.eye(len(x))
    jac = np.column_stack([(standardised(x + d) - standardised(x - d)) / 2 for d in step])
    v = standardised(x)
    q, r = np.linalg.qr(jac)
    cov = np.linalg.inv(r) @ np.linalg.inv(r).T
    redundancy = 1 - np.sum(q * q, axis=1)
    factor = float(v @ v) / (len(v) - len(x))
    return x, v, cov, redundancy, factor


def compare(t):
    out = run_cli(t)
    worst = {}

    def check(name, got, want, tolerance):
        gap = abs(got - want)
        worst[name] = max(worst.get(name, 0.0), gap)
        assert gap <= tolerance, f"{t['name']}: {name}: cli {got}, python {want}"

    b, (misclosure, error, stations) = out["bowditch"], bowditch(t)
    check("angular misclosure (sec)", b["angular_misclosure_sec"], misclosure, 1e-6)
    check("linear misclosure (mm)", b["linear_misclosure_m"] * 1000, abs(error) * 1000, 1e-5)
    for leg, z in zip(b["legs"], stations):
        check("Bowditch coordinates (mm)", leg["e_m"] * 1000, z.real * 1000, 1e-5)
        check("Bowditch coordinates (mm)", leg["n_m"] * 1000, z.imag * 1000, 1e-5)

    l = out["least_squares"]
    assert l["status"] == "ok"
    approx = stations[:-1]
    x, v, cov, redundancy, factor = adjust(t, approx)
    assert l["degrees_of_freedom"] == len(v) - len(x) == 3
    check("variance factor (ratio - 1)", l["variance_factor"] / factor, 1, 1e-4)
    test, percent = l["chi_squared_test"], t.get("chi_squared_percent", 5)
    critical = chi2.ppf(1 - percent / 100, len(v) - len(x))
    check("chi-squared critical value", test["critical_value"], critical, 1e-8)
    check("limit of sigma0", test["sigma0_limit"], math.sqrt(critical / (len(v) - len(x))), 1e-8)
    if abs(v @ v / critical - 1) > 1e-4:
        assert test["within_limit"] == (v @ v <= critical), t["name"]
    limit = t.get("residual_limit", 4)
    for i, s in enumerate(l["stations"]):
        e, n = approx[i].real * 1000 + x[2 * i], approx[i].imag * 1000 + x[2 * i + 1]
        check("least squares coordinates (mm)", s["e_m"] * 1000, e, 1e-2)
        check("least squares coordinates (mm)", s["n_m"] * 1000, n, 1e-2)
        block = cov[2 * i:2 * i + 2, 2 * i:2 * i + 2] * factor
        axes, vectors = np.linalg.eigh(block)
        p = s["scaled"]
        check("standard errors (mm)", p["se_e_mm"], math.sqrt(block[0, 0]), 1e-3)
        check("standard errors (mm)", p["se_n_mm"], math.sqrt(block[1, 1]), 1e-3)
        check("ellipse axes (mm)", p["semi_major_mm"], math.sqrt(axes[1]), 1e-3)
        check("ellipse axes (mm)", p["semi_minor_mm"], math.sqrt(axes[0]), 1e-3)
        if axes[1] > 1.05 * axes[0]:  # a nearly round ellipse has no clear direction
            direction = math.degrees(math.atan2(vectors[0, 1], vectors[1, 1]))
            turn = (s["ellipse_bearing_deg"] - direction + 90) % 180 - 90
            check("ellipse bearing (deg)", turn, 0, 0.05)
    rows = l["angles"] + l["distances"]
    for row, vi, ri in zip(rows, v, redundancy):
        unit = row["residual_sec"] / row["sigma_sec"] if "sigma_sec" in row \
            else row["residual_mm"] / row["sigma_mm"]
        check("residual / standard error", unit, vi, 1e-3)
        check("redundancy", row["redundancy"], ri, 1e-4)
        if ri > 0.01:
            check("standardised residual", row["standardised_residual"], vi / math.sqrt(ri), 1e-2)
            if abs(abs(vi) / math.sqrt(ri) - limit) > 1e-2:
                assert row["flagged"] == (abs(vi) / math.sqrt(ri) > limit), t["name"]
    return worst


def random_traverse(rng, number):
    """A traverse that turns by up to 100 degrees at each station, with normal errors."""
    legs = rng.randint(2, 12)
    closed = legs >= 3 and rng.random() < 0.5
    here = (rng.uniform(-5e3, 5e5), rng.uniform(-5e3, 9e5))
    pts = [here]
    if closed:
        radius = rng.uniform(50, 400)
        turns = sorted(rng.uniform(0.2, 0.8) + k for k in range(1, legs))
        direction = rng.choice([1, -1])
        for k in turns:
            a, r = direction * 2 * math.pi * k / legs, radius * rng.uniform(0.7, 1.3)
            pts.append((here[0] + r - r * math.cos(a), here[1] + r * math.sin(a) * 1.2))
        pts.append(here)
    else:
        heading = rng.uniform(0, 360)
        for _ in range(legs):
            heading += rng.uniform(-100, 100)
            length = rng.uniform(30, 600)
            here = (here[0] + length * math.sin(math.radians(heading)),
                    here[1] + length * math.cos(math.radians(heading)))
            pts.append(here)

    def reference(p):
        a, r = rng.uniform(0, 2 * math.pi), rng.uniform(50, 3000)
        return (p[0] + r * math.sin(a), p[1] + r * math.cos(a))

    pts = [(round(e, 3), round(n, 3)) for e, n in pts]
    first = tuple(round(c, 3) for c in reference(pts[0]))
    last = first if closed else tuple(round(c, 3) for c in reference(pts[-1]))
    sigma = {"angle_sec": rng.choice([1.0, 5.0, 10.0]), "dist_mm": rng.choice([1.0, 2.0, 5.0]),
             "dist_ppm": rng.choice([0.0, 2.0, 10.0])}
    full = [first, *pts, last]
    angles = []
    for i in range(1, len(full) - 1):
        a = bearing(full[i], full[i + 1]) - bearing(full[i], full[i - 1])
        tenths = round((a * 3600 + rng.gauss(0, sigma["angle_sec"])) * 10) % 12960000
        angles.append([tenths // 36000, tenths // 600 % 60, tenths % 600 / 10])
    ids = [f"P{i}" for i in range(len(pts))]
    if closed:
        ids[-1] = ids[0]
    dist = [math.dist(a, b) for a, b in zip(pts, pts[1:])]
    dist = [round(d + rng.gauss(0, math.hypot(sigma["dist_mm"], sigma["dist_ppm"] * d / 1000))
                  / 1000, 3) for d in dist]
    as_point = lambda name, p: {"id": name, "e": p[0], "n": p[1]}
    return {
        "name": f"random {number}",
        "start": as_point(ids[0], pts[0]), "start_ref": as_point("R1", first),
        "end": as_point(ids[-1], pts[-1]), "end_ref": as_point("R1" if closed else "R2", last),
        "angles": [{"at": i, "dms": a} for i, a in zip(ids, angles)],
        "legs": [{"from": a, "to": b, "dist": d} for a, b, d in zip(ids, ids[1:], dist)],
        "station_ids": ids, "sigma": sigma,
        "chi_squared_percent": rng.choice([10, 5, 2, 1]), "residual_limit": rng.choice([2, 3, 4]),
    }


def compare_grid(t):
    out = run_cli(t, GRID_CLI)
    used = [c for c in t["common_points"] if c.get("use", True)]
    a = np.array([[c["a"]["e"], c["a"]["n"]] for c in used])
    b = np.array([[c["b"]["e"], c["b"]["n"]] for c in used])
    mean_a, mean_b = a.mean(axis=0), b.mean(axis=0)
    x, y = a - mean_a, b - mean_b
    mode = t["scale"]["mode"]
    if mode == "computed":
        # Linear in a, b and the shifts: E' = a E - b N + c and N' = b E + a N + d.
        rows = [r for e, n in x for r in ([e, -n, 1, 0], [n, e, 0, 1])]
        (p, q, c, d), *_ = np.linalg.lstsq(np.array(rows), y.ravel(), rcond=None)
        factor = p + 1j * q
        assert math.hypot(c, d) < 1e-6
    else:
        scale = t["scale"].get("value", 1.0)
        zx, zy = x @ [1, 1j], y @ [1, 1j]

        def misfit(angle):
            return float(np.sum(np.abs(scale * np.exp(1j * angle) * zx - zy) ** 2))

        start = min(np.linspace(-math.pi, math.pi, 721), key=misfit)
        best = minimize_scalar(misfit, bounds=(start - 0.01, start + 0.01), method="bounded",
                               options={"xatol": 1e-13}).x
        # One Newton step, because a search cannot find the lowest point better than about 1e-8.
        turned = scale * np.exp(1j * best) * zx
        best += np.sum((np.conj(turned) * zy).imag) / np.sum((np.conj(turned) * zy).real)
        factor = scale * np.exp(1j * best)
    centre_a, centre_b = mean_a @ [1, 1j], mean_b @ [1, 1j]

    worst = {}

    def check(name, got, want, tolerance):
        gap = abs(got - want)
        worst[name] = max(worst.get(name, 0.0), gap)
        assert gap <= tolerance, f"{t['name']}: {name}: cli {got}, python {want}"

    check("scale (ppm)", out["a_to_b"]["scale_ppm"], (abs(factor) - 1) * 1e6, 1e-6)
    turn = half(out["a_to_b"]["rotation_deg"] - math.degrees(np.angle(factor)))
    check("rotation (sec)", turn * 3600, 0, 1e-5)
    squares = []
    for got, c in zip(out["common_points"], t["common_points"]):
        z = centre_b + factor * (complex(c["a"]["e"], c["a"]["n"]) - centre_a)
        z = (z - complex(c["b"]["e"], c["b"]["n"])) * 1000
        check("grid residuals (mm)", got["residual_e_mm"], z.real, 1e-5)
        check("grid residuals (mm)", got["residual_n_mm"], z.imag, 1e-5)
        if c.get("use", True):
            squares.append(abs(z) ** 2)
    check("RMS (mm)", out["rms_mm"], math.sqrt(sum(squares) / len(squares)), 1e-5)
    for got, p in zip(out["points"], t["points"]):
        z = complex(p["e"], p["n"])
        if t["direction"] == "a_to_b":
            z = centre_b + factor * (z - centre_a)
        else:
            z = centre_a + (z - centre_b) / factor
        check("converted points (mm)", got["e"] * 1000, z.real * 1000, 1e-5)
        check("converted points (mm)", got["n"] * 1000, z.imag * 1000, 1e-5)
    return worst


def random_grid(rng, number):
    """Common points of a site on a national grid, with a few millimetres of error."""
    origin = complex(rng.uniform(1e5, 6e5), rng.uniform(1e4, 1e6))
    factor = (1 + rng.uniform(-4e-4, 4e-4)) * np.exp(1j * rng.uniform(-math.pi, math.pi))
    site = complex(rng.uniform(0, 5000), rng.uniform(0, 5000))

    def place():
        return complex(rng.uniform(-400, 400), rng.uniform(-400, 400))

    def position(z):
        return {"e": round(z.real, 3), "n": round(z.imag, 3)}

    points = []
    for i in range(rng.randint(2, 12)):
        z = place()
        error = complex(rng.gauss(0, 0.003), rng.gauss(0, 0.003))
        points.append({"id": f"C{i}", "a": position(origin + z), "b": position(site + factor * z + error),
                       "use": i < 2 or rng.random() > 0.2})
    mode = rng.choice(["computed", "one", "entered"])
    direction = rng.choice(["a_to_b", "b_to_a"])
    base = origin if direction == "a_to_b" else site
    return {
        "name": f"random {number}", "common_points": points, "direction": direction,
        "scale": {"mode": mode, **({"value": round(abs(factor), 7)} if mode == "entered" else {})},
        "points": [{"id": str(i), **position(base + place())} for i in range(5)],
    }


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 200
    rng = random.Random(1)
    files = sorted((ROOT / "examples").glob("*.json"))
    traverses = [json.loads(f.read_text()) for f in files]
    traverses += [random_traverse(rng, i) for i in range(count)]
    worst = {}
    for t in traverses:
        for name, gap in compare(t).items():
            worst[name] = max(worst.get(name, 0.0), gap)
    for i in range(count):
        for name, gap in compare_grid(random_grid(rng, i)).items():
            worst[name] = max(worst.get(name, 0.0), gap)
    print(f"{len(files)} examples, {count} random traverses and {count} random grid transformations agree. "
          "Largest differences:")
    for name, gap in worst.items():
        print(f"  {name:32} {gap:.1e}")


if __name__ == "__main__":
    main()
