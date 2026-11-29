"""Disposable reference calculator for R1 (ANC), R2 (intrapartum), R3/R4 (EPI).

NOT a production registry: it exists to (a) prove the agreed formulas can be
reproduced exactly from DHIS2 aggregates and (b) exercise edge cases. Values are
kept unrounded; rounding happens only at presentation. Classification policy is
explicit because R1/R2 band edges (e.g. 94.9 vs 95) leave gaps.
"""
from __future__ import annotations
from dataclasses import dataclass, field
from decimal import Decimal, ROUND_HALF_UP

GREEN, YELLOW, RED, BLUE = "GREEN", "YELLOW", "RED", "BLUE"
NA_ZERO_DEN, NA_MISSING = "UNDEFINED_ZERO_DENOMINATOR", "MISSING_INPUT"


def round1(x: float) -> float:
    """Presentation rounding, half-up (R2 example: 83.55 -> 83.6)."""
    return float(Decimal(repr(x)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


@dataclass
class Indicator:
    key: str
    label: str
    source: str               # document + section
    multiplier: float
    orientation: str          # higher | lower | range
    bounded: bool             # numerator is a logical subset of denominator
    bands: dict = field(default_factory=dict)
    unit: str = "%"

    def classify(self, value, policy="unrounded"):
        if value is None:
            return None
        v = round1(value) if policy == "rounded1" else value
        if self.bounded and v > 100:
            return BLUE
        b = self.bands
        if self.orientation == "higher":
            return GREEN if v >= b["green"] else YELLOW if v >= b["yellow"] else RED
        if self.orientation == "lower":
            # bands given as (green_max_inclusive, yellow_max_inclusive) or strict flags
            gmax, ymax, gstrict = b["green_max"], b["yellow_max"], b.get("green_strict", False)
            if (v < gmax) if gstrict else (v <= gmax):
                return GREEN
            ystrict = b.get("yellow_strict", False)
            return YELLOW if ((v < ymax) if ystrict else (v <= ymax)) else RED
        if self.orientation == "range":  # caesarean section, R2 s.6
            if b["green_lo"] <= v <= b["green_hi"]:
                return GREEN
            if b["yellow_lo"] <= v < b["green_lo"] or b["green_hi"] < v <= b["yellow_hi"]:
                return YELLOW
            return RED
        raise ValueError(self.orientation)

    def rounding_ambiguous(self, value):
        """True when classification of the unrounded and the 1-dp value differ."""
        return value is not None and self.classify(value, "unrounded") != self.classify(value, "rounded1")


def ratio(num, den, mult):
    if num is None or den is None:
        return None, NA_MISSING
    if den == 0:
        return None, NA_ZERO_DEN
    return num / den * mult, None


R1 = "R1 ANC(1).docx"
R2 = "R2 INTRAPARTUM(1).docx"
REG = {
    "anc1": Indicator("anc1", "ANC1 coverage", f"{R1} s.4", 100, "higher", False, {"green": 95, "yellow": 75}),
    "anc_tri1": Indicator("anc_tri1", "First-trimester ANC1 (among ANC1)", f"{R1} s.5", 100, "higher", True, {"green": 45, "yellow": 30}),
    "anc4": Indicator("anc4", "ANC4 coverage", f"{R1} s.6", 100, "higher", False, {"green": 75, "yellow": 50}),
    "anc8": Indicator("anc8", "ANC8 coverage", f"{R1} s.7", 100, "higher", False, {"green": 15, "yellow": 7}),
    "ipt3": Indicator("ipt3", "IPT3 coverage", f"{R1} s.8", 100, "higher", False, {"green": 75, "yellow": 50}),
    "hb": Indicator("hb", "Hb testing at ANC1", f"{R1} s.9", 100, "higher", False, {"green": 75, "yellow": 50}),
    "ifa": Indicator("ifa", "Iron & folic acid (>=30 tablets) among ANC1", f"{R1} s.10", 100, "higher", False, {"green": 95, "yellow": 75}),
    "us": Indicator("us", "Obstetric ultrasound among ANC1", f"{R1} s.11", 100, "higher", False, {"green": 75, "yellow": 50}),
    "teen": Indicator("teen", "Teenage pregnancy among ANC1 (inverse)", f"{R1} s.12", 100, "lower", True,
                      {"green_max": 5, "green_strict": True, "yellow_max": 13, "yellow_strict": True}),
    "inst_del": Indicator("inst_del", "Institutional delivery coverage", f"{R2} s.5", 100, "higher", False, {"green": 65, "yellow": 50}),
    "cs": Indicator("cs", "Caesarean section rate", f"{R2} s.6", 100, "range", True,
                    {"green_lo": 5, "green_hi": 15, "yellow_lo": 3, "yellow_hi": 20}),
    "kmc": Indicator("kmc", "LBW babies initiated on KMC", f"{R2} s.7", 100, "higher", True, {"green": 95, "yellow": 75}),
    "resus": Indicator("resus", "Successful resuscitation", f"{R2} s.8", 100, "higher", True, {"green": 90, "yellow": 70}),
    "pmr": Indicator("pmr", "Perinatal mortality per 1,000 total deliveries", f"{R2} s.9", 1000, "lower", False,
                     {"green_max": 12, "yellow_max": 20}, unit="per 1,000"),
    "fsbr": Indicator("fsbr", "Fresh stillbirth rate per 1,000 deliveries", f"{R2} s.10", 1000, "lower", False,
                      {"green_max": 5, "yellow_max": 10}, unit="per 1,000"),
    "mmr": Indicator("mmr", "Maternal mortality ratio per 100,000 live births", f"{R2} s.11", 100000, "lower", False,
                     {"green_max": 183, "yellow_max": 300}, unit="per 100,000"),
}
# NOTE R1 classifies 'IFA' as not bounded (values >100 are retained & flagged, not BLUE): R1 s.10.
# NOTE R1 s.5 first-trimester is a subset of ANC1 but R1 defines no BLUE category; bounded=True here only
#      raises a BLUE data-quality flag -- an interpretation that requires owner approval (open decision).

EPI_PROP = {  # R3 / R4 'EPI Schedule'; conflicts recorded, not resolved
    "births": 0.0485, "surviving_infants": 0.043, "wcba": 0.23, "hpv_girls_R3": 0.0153, "hpv_girls_UBOS": 0.0154,
    "vita_6_11": 0.0193, "u5_12_59": 0.162, "deworm_1_14_R3": 0.493, "deworm_1_14_UBOS_left": 0.417, "u5_0_59": 0.205,
}


def epi_coverage(doses, annual_total_pop, proportion, months, input_is_target_pop=False):
    """R3: doses / (annual UBOS estimate x proportion x months/12) x 100."""
    if doses is None or annual_total_pop is None:
        return None, NA_MISSING
    target = annual_total_pop * (1 if input_is_target_pop else proportion) * months / 12
    return ratio(doses, target, 100)


def dropout(first, third):
    """Period-level proxy: (dose1 - dose3)/dose1 x 100. Negative values are kept and flagged."""
    return ratio(None if first is None or third is None else first - third, first, 100)


def aggregate_ratio(units, num_key, den_key, mult):
    """Ratio of sums across units; units with missing num or den make the aggregate MISSING
    (no silent partial totals)."""
    nums = [u.get(num_key) for u in units]
    dens = [u.get(den_key) for u in units]
    if any(x is None for x in nums + dens):
        return None, NA_MISSING
    return ratio(sum(nums), sum(dens), mult)
