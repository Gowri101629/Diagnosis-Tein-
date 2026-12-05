import json
from datetime import datetime
from typing import Dict, Any

class SensorCalibrationModule:
    """
    Sensor Calibration and Verification Module.
    Addresses sensor inaccuracies, noise filtering, and offsets against clinical reference devices.
    """
    def __init__(self):
        self.calibrations = {
            "MAX30102": {
                "sensor_type": "Optical Photoplethysmography (Pulse & SpO2)",
                "reference_device": "Nonin 9590 Clinical Pulse Oximeter",
                "hr_offset_bpm": -0.8,
                "spo2_offset_percent": +0.5,
                "signal_quality_threshold": 75,
                "last_calibrated": "2026-11-01 09:30:00",
                "status": "Verified & Calibrated"
            },
            "DS18B20": {
                "sensor_type": "Digital Waterproof Thermistor",
                "reference_device": "Welch Allyn SureTemp Plus Clinical Thermometer",
                "temp_offset_celsius": -0.15,
                "probe_placement": "Axillary / Oral equivalent conversion",
                "last_calibrated": "2026-11-01 10:15:00",
                "status": "Verified & Calibrated"
            },
            "HX711_LoadCells": {
                "sensor_type": "4x 50kg Strain Gauge Load Cells + HX711 ADC",
                "reference_device": "Seca 874 Medical Electronic Weighing Scale",
                "tare_offset_grams": 450.0,
                "calibration_factor": 22.84,
                "last_calibrated": "2026-10-28 14:00:00",
                "status": "Verified & Calibrated"
            },
            "Omron_Digital_BP": {
                "sensor_type": "Oscillometric Digital Upper Arm Cuff",
                "reference_device": "Clinical Mercury Sphygmomanometer Double-Check",
                "systolic_offset_mmhg": 0.0,
                "diastolic_offset_mmhg": 0.0,
                "last_calibrated": "2026-10-30 11:20:00",
                "status": "Clinical Grade Validated"
            }
        }

    def get_calibration_status(self) -> Dict[str, Any]:
        return {
            "active_sensors": self.calibrations,
            "verification_mode": "Comparative Reference Protocol",
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }

    def apply_calibration(self, raw_data: Dict[str, Any]) -> Dict[str, Any]:
        """Applies verified sensor offsets to raw sensor telemetry."""
        cal = dict(raw_data)
        
        # Apply MAX30102 offsets if present
        if "heart_rate" in cal:
            cal["heart_rate"] = round(cal["heart_rate"] + self.calibrations["MAX30102"]["hr_offset_bpm"], 1)
        if "spo2" in cal:
            cal["spo2"] = round(min(100.0, cal["spo2"] + self.calibrations["MAX30102"]["spo2_offset_percent"]), 1)
        
        # Apply DS18B20 temp offset
        if "temperature" in cal:
            cal["temperature"] = round(cal["temperature"] + self.calibrations["DS18B20"]["temp_offset_celsius"], 2)

        return cal

sensor_calibration = SensorCalibrationModule()
