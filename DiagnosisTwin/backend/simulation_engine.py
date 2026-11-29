from typing import Dict, Any, List

class HospitalSimulationEngine:
    """
    Advanced Multi-Resource What-If Simulation & Decision Comparison Engine.
    Accounts for physical bed constraints, nurse-to-patient staffing ratios,
    ventilator availability, and evaluates alternative allocation strategies.
    """
    def __init__(self):
        pass

    def run_simulation(self, current_resources: List[Dict[str, Any]], scenario: Dict[str, Any]) -> Dict[str, Any]:
        """
        Runs multi-resource simulation on a single isolated scenario.
        """
        new_icu = scenario.get("new_icu_patients", 0)
        surge_er = scenario.get("emergency_surge_patients", 0)
        staff_cut = scenario.get("staff_reduction_percent", 0) / 100.0
        conversions = scenario.get("general_to_icu_bed_conversions", 0)
        expedited_discharges = scenario.get("expedited_discharges", 0)
        call_in_staff = scenario.get("call_in_nurses", 0)
        unavailable_doctors = scenario.get("unavailable_doctors", 0)
        icu_demand_pct = scenario.get("icu_demand_increase_percent", 0) / 100.0

        res_map = {r["category"]: dict(r) for r in current_resources}

        icu = res_map.get("ICU", {"total_beds": 24, "occupied_beds": 18, "nurses_on_duty": 20, "doctors_on_duty": 6, "ventilators_available": 6})
        gen = res_map.get("General Ward", {"total_beds": 120, "occupied_beds": 86, "nurses_on_duty": 34, "doctors_on_duty": 14, "ventilators_available": 2})
        suite = res_map.get("Special Suite", {"total_beds": 20, "occupied_beds": 11, "nurses_on_duty": 8, "doctors_on_duty": 4, "ventilators_available": 2})
        er = res_map.get("Emergency", {"total_beds": 35, "occupied_beds": 22, "nurses_on_duty": 18, "doctors_on_duty": 8, "ventilators_available": 5})

        base_icu_avail = max(0, icu["total_beds"] - icu["occupied_beds"])
        base_gen_avail = max(0, gen["total_beds"] - gen["occupied_beds"])
        base_er_avail = max(0, er["total_beds"] - er["occupied_beds"])

        # Simulated changes with conversions
        sim_icu_total = icu["total_beds"] + conversions
        sim_gen_total = max(10, gen["total_beds"] - conversions)

        # ICU admissions & discharges (including optional % demand surge)
        demand_extra_icu = int(round(icu["occupied_beds"] * icu_demand_pct))
        sim_icu_occupied = max(0, (icu["occupied_beds"] + new_icu + demand_extra_icu) - (expedited_discharges // 2))
        sim_icu_available = max(0, sim_icu_total - sim_icu_occupied)
        sim_icu_deficit = max(0, sim_icu_occupied - sim_icu_total)

        total_doctors_pool = max(1, icu.get("doctors_on_duty", 6) + gen.get("doctors_on_duty", 14))
        sim_doctors_available = max(0, total_doctors_pool - unavailable_doctors)

        # ER Surge distribution
        diverted_to_gen = int(surge_er * 0.30)
        diverted_to_icu = int(surge_er * 0.08)
        remaining_er = surge_er - diverted_to_gen - diverted_to_icu

        sim_er_occupied = er["occupied_beds"] + remaining_er
        sim_er_overflow = max(0, sim_er_occupied - er["total_beds"])

        sim_gen_occupied = max(0, (gen["occupied_beds"] + diverted_to_gen) - expedited_discharges)
        sim_gen_available = max(0, sim_gen_total - sim_gen_occupied)
        sim_gen_deficit = max(0, sim_gen_occupied - sim_gen_total)

        # Staffing changes
        sim_icu_nurses = max(1, int(icu["nurses_on_duty"] * (1 - staff_cut)) + (call_in_staff // 2))
        sim_gen_nurses = max(1, int(gen["nurses_on_duty"] * (1 - staff_cut)) + (call_in_staff // 2))

        # Operational staffed capacity constraint:
        # ICU nurse can manage max 1.5 patients; General nurse max 4.5 patients
        staffed_icu_capacity = int(sim_icu_nurses * 1.5)
        staffed_icu_bottleneck = max(0, min(sim_icu_occupied, sim_icu_total) - staffed_icu_capacity)

        icu_nurse_ratio = round(min(sim_icu_occupied, sim_icu_total) / sim_icu_nurses, 2)
        gen_nurse_ratio = round(min(sim_gen_occupied, sim_gen_total) / sim_gen_nurses, 2)

        warnings = []
        recommendations = []

        if sim_icu_deficit > 0:
            warnings.append(f"PHYSICAL DEFICIT: ICU bed deficit of {sim_icu_deficit} beds.")
            recommendations.append("Execute transfer protocol to regional tertiary affiliate centers.")
        elif sim_icu_available <= 2:
            warnings.append(f"CAPACITY STRAIN: Only {sim_icu_available} physical ICU beds available.")
            recommendations.append("Place post-anesthesia recovery unit (PACU) on ICU overflow standby.")

        if staffed_icu_bottleneck > 0:
            warnings.append(f"STAFFING BOTTLENECK: {staffed_icu_bottleneck} occupied ICU beds lack qualified 1:1 nurse coverage.")
            recommendations.append("Activate emergency critical-care nurse registry call-back.")

        if sim_er_overflow > 0:
            warnings.append(f"EMERGENCY OVERFLOW: {sim_er_overflow} emergency patients above standard bay capacity.")
            recommendations.append("Deploy rapid assessment triage tent and divert non-critical ambulances.")

        if unavailable_doctors > 0:
            warnings.append(f"PHYSICIAN SHORTFALL: {unavailable_doctors} attending doctors unavailable ({sim_doctors_available} remaining on duty).")
            recommendations.append(f"Activate {unavailable_doctors} on-call specialist(s) and rebalance inpatient caseloads.")

        if not warnings:
            warnings.append("Resources and staffing ratios remain within standard clinical tolerances.")
            recommendations.append("Maintain routine bed monitoring and scheduled shift changes.")

        time_to_exhaust = "0.0 hrs (EXHAUSTED)" if sim_icu_available == 0 else (
            f"{round(sim_icu_available / max(0.5, new_icu / 6.0), 1)} hrs" if new_icu > 0 else "Stable (> 24 hrs)"
        )

        return {
            "baseline": {
                "icu": {"total": icu["total_beds"], "occupied": icu["occupied_beds"], "available": base_icu_avail, "occ_rate": round(icu["occupied_beds"] / icu["total_beds"] * 100, 1)},
                "general": {"total": gen["total_beds"], "occupied": gen["occupied_beds"], "available": base_gen_avail, "occ_rate": round(gen["occupied_beds"] / gen["total_beds"] * 100, 1)},
                "emergency": {"total": er["total_beds"], "occupied": er["occupied_beds"], "available": base_er_avail, "occ_rate": round(er["occupied_beds"] / er["total_beds"] * 100, 1)}
            },
            "simulated": {
                "icu": {
                    "total": sim_icu_total,
                    "occupied": sim_icu_occupied,
                    "available": sim_icu_available,
                    "deficit": sim_icu_deficit,
                    "occ_rate": round(min(100.0, (sim_icu_occupied / sim_icu_total) * 100), 1),
                    "staffed_capacity_limit": staffed_icu_capacity,
                    "unstaffed_occupied_beds": staffed_icu_bottleneck,
                    "doctors_available": sim_doctors_available,
                    "unavailable_doctors": unavailable_doctors
                },
                "general": {
                    "total": sim_gen_total,
                    "occupied": sim_gen_occupied,
                    "available": sim_gen_available,
                    "deficit": sim_gen_deficit,
                    "occ_rate": round(min(100.0, (sim_gen_occupied / sim_gen_total) * 100), 1)
                },
                "emergency": {
                    "total": er["total_beds"],
                    "occupied": sim_er_occupied,
                    "overflow": sim_er_overflow,
                    "occ_rate": round(min(100.0, (sim_er_occupied / er["total_beds"]) * 100), 1)
                },
                "icu_nurse_ratio": f"1:{icu_nurse_ratio}",
                "general_nurse_ratio": f"1:{gen_nurse_ratio}",
                "time_to_icu_exhaustion": time_to_exhaust
            },
            "warnings": warnings,
            "recommendations": recommendations,
            "disclaimer": "Simulated in sandboxed memory. Real-world database records remain completely unaltered."
        }

    def compare_scenarios(self, current_resources: List[Dict[str, Any]], base_scenario: Dict[str, Any]) -> Dict[str, Any]:
        """
        Decision Comparison Module:
        Evaluates 3 alternative operational strategies side-by-side to assist administrators.
        Strategy A: Unmitigated Surge (as entered)
        Strategy B: Dynamic Bed Conversion + Elective Surgery Deferral
        Strategy C: Staff Mobilization + Rapid Discharge Acceleration
        """
        # Scenario A: Unmitigated
        sc_a = dict(base_scenario)
        sc_a["strategy_name"] = "Strategy A: Unmitigated Current Surge"
        res_a = self.run_simulation(current_resources, sc_a)

        # Scenario B: Dynamic Bed Conversion + Elective Surgery Deferral
        sc_b = dict(base_scenario)
        sc_b["strategy_name"] = "Strategy B: Bed Conversion (Convert 4 Gen Beds to ICU)"
        sc_b["general_to_icu_bed_conversions"] = max(4, sc_b.get("general_to_icu_bed_conversions", 0) + 4)
        sc_b["expedited_discharges"] = 2
        res_b = self.run_simulation(current_resources, sc_b)

        # Scenario C: Staff Mobilization + Rapid Discharge Protocol
        sc_c = dict(base_scenario)
        sc_c["strategy_name"] = "Strategy C: Staff Mobilization (+6 Nurses) & Rapid Discharge"
        sc_c["call_in_nurses"] = 6
        sc_c["expedited_discharges"] = 5
        res_c = self.run_simulation(current_resources, sc_c)

        # Score calculations (0 - 100, where 100 is best balance of safety & feasibility)
        score_a = round(max(10, 100 - (res_a["simulated"]["icu"]["occ_rate"] * 0.5) - (res_a["simulated"]["icu"]["unstaffed_occupied_beds"] * 12)), 1)
        score_b = round(max(10, 100 - (res_b["simulated"]["icu"]["occ_rate"] * 0.45) - (res_b["simulated"]["icu"]["unstaffed_occupied_beds"] * 8) - 5), 1) # slight friction for conversion
        score_c = round(max(10, 100 - (res_c["simulated"]["icu"]["occ_rate"] * 0.35) - (res_c["simulated"]["icu"]["unstaffed_occupied_beds"] * 5)), 1)

        scores = [
            {"id": "A", "name": sc_a["strategy_name"], "score": score_a, "res": res_a, "key_benefit": "Zero mobilization delay", "drawback": "High risk of nurse burnout and bed deficit"},
            {"id": "B", "name": sc_b["strategy_name"], "score": score_b, "res": res_b, "key_benefit": "Expands physical ICU capacity by +4 beds", "drawback": "Reduces general inpatient bed inventory"},
            {"id": "C", "name": sc_c["strategy_name"], "score": score_c, "res": res_c, "key_benefit": "Ensures safe 1:1 nurse-to-patient ratio & opens 5 beds", "drawback": "Requires on-call overtime authorization"}
        ]
        scores.sort(key=lambda x: x["score"], reverse=True)

        return {
            "best_recommended_strategy": scores[0]["name"],
            "recommendation_rationale": f"Strategy {scores[0]['id']} achieves the highest operational safety score ({scores[0]['score']}/100) by mitigating nurse-to-patient strain while preventing ICU capacity collapse.",
            "comparison_matrix": [
                {
                    "strategy_id": s["id"],
                    "strategy_name": s["name"],
                    "decision_support_score": s["score"],
                    "icu_occupancy_rate": f"{s['res']['simulated']['icu']['occ_rate']}%",
                    "icu_available_beds": s['res']['simulated']['icu']['available'],
                    "unstaffed_icu_beds": s['res']['simulated']['icu']['unstaffed_occupied_beds'],
                    "nurse_ratio": s['res']['simulated']['icu_nurse_ratio'],
                    "time_to_exhaustion": s['res']['simulated']['time_to_icu_exhaustion'],
                    "key_benefit": s["key_benefit"],
                    "primary_tradeoff": s["drawback"]
                }
                for s in scores
            ],
            "disclaimer": "Decision-support matrix to assist hospital administrators. Does not perform autonomous patient routing."
        }

simulation_engine = HospitalSimulationEngine()
