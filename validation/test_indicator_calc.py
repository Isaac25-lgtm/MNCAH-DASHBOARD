"""Synthetic, hand-calculated tests for indicator_calc (VERIFIED SYNTHETIC ONLY)."""
import pytest
from indicator_calc import (REG, GREEN, YELLOW, RED, BLUE, NA_ZERO_DEN, NA_MISSING, ratio, round1,
                            epi_coverage, dropout, aggregate_ratio)

C = lambda k, v, p="unrounded": REG[k].classify(v, p)

@pytest.mark.parametrize("v,exp", [(95, GREEN), (94.9, YELLOW), (75, YELLOW), (74.99, RED), (120.4, GREEN)])
def test_anc1_bands_and_no_cap(v, exp):
    assert C("anc1", v) == exp           # >100 retained, not capped, still GREEN (R1 s.4)

def test_band_gap_rounding_ambiguity():
    assert C("anc1", 94.96) == YELLOW and C("anc1", 94.96, "rounded1") == GREEN
    assert REG["anc1"].rounding_ambiguous(94.96)
    assert not REG["anc1"].rounding_ambiguous(94.94)

@pytest.mark.parametrize("v,exp", [(4.99, GREEN), (5.0, YELLOW), (12.9, YELLOW), (12.99, YELLOW), (13.0, RED)])
def test_teen_inverse(v, exp):
    assert C("teen", v) == exp

@pytest.mark.parametrize("v,exp", [(5, GREEN), (15, GREEN), (15.05, YELLOW), (15.1, YELLOW), (20, YELLOW), (20.01, RED),
                                   (4.9, YELLOW), (4.95, YELLOW), (3, YELLOW), (2.99, RED), (100.1, BLUE)])
def test_cs_range_and_gaps(v, exp):
    # 15.05 and 4.95 fall in the literal R2 band gaps (15.0-15.1, 4.9-5.0). The calculator treats bands as
    # continuous (gap values -> YELLOW), consistent with 94.95 -> YELLOW for ANC1. Requires owner approval (OD-12).
    assert C("cs", v) == exp

def test_cs_gap_resolved_by_rounding_policy():
    assert C("cs", 15.04, "rounded1") == GREEN and C("cs", 4.96, "rounded1") == GREEN

@pytest.mark.parametrize("v,exp", [(99.4, GREEN), (100.0, GREEN), (100.1, BLUE), (94.9, YELLOW), (74.9, RED)])
def test_kmc_blue(v, exp):
    assert C("kmc", v) == exp

def test_resus_zero_denominator_not_zero():
    val, why = ratio(0, 0, 100)
    assert val is None and why == NA_ZERO_DEN and REG["resus"].classify(val) is None

def test_missing_numerator_is_not_zero():
    assert ratio(None, 10, 100) == (None, NA_MISSING)

@pytest.mark.parametrize("v,exp", [(12, GREEN), (12.01, YELLOW), (20, YELLOW), (20.01, RED)])
def test_pmr(v, exp):
    assert C("pmr", v) == exp

def test_mmr_gap_183_184():
    assert C("mmr", 183) == GREEN and C("mmr", 183.5) == YELLOW and C("mmr", 300) == YELLOW and C("mmr", 300.1) == RED

def test_round_half_up():
    assert round1(83.55) == 83.6 and round1(85.51) == 85.5

def test_epi_prorating_r3_example():
    # R3: annual 12,000 -> Oct-Dec estimate 3,000 (before proportion)
    val, _ = epi_coverage(doses=129, annual_total_pop=12000, proportion=0.043, months=3)
    assert abs(val - 129 / (12000 * 0.043 * 3 / 12) * 100) < 1e-9 and abs(val - 100.0) < 1e-9
    v2, _ = epi_coverage(129, 516, None, 12, input_is_target_pop=True)   # do not re-apply proportion
    assert abs(v2 - 25.0) < 1e-9

def test_dropout_negative_kept():
    val, _ = dropout(100, 110)
    assert val == -10.0

def test_regional_ratio_of_sums_not_average():
    units = [{"n": 90, "d": 100}, {"n": 1, "d": 10}]
    agg, _ = aggregate_ratio(units, "n", "d", 100)
    avg = (90 / 100 * 100 + 1 / 10 * 100) / 2
    assert abs(agg - 91 / 110 * 100) < 1e-9 and abs(agg - avg) > 30

def test_regional_missing_unit_blocks_aggregate():
    assert aggregate_ratio([{"n": 1, "d": 2}, {"n": None, "d": 3}], "n", "d", 100) == (None, NA_MISSING)
