#!/usr/bin/env python3
"""
KPI Runner Script
Calculates key performance indicators and outputs alerts if thresholds are exceeded.

Crash Countermeasures Implemented:
1. Input validation and sanitization
2. Comprehensive exception handling
3. Resource limits (memory, file size)
4. Graceful degradation (fallback to defaults)
"""

import sys
import json
import os
import traceback
from datetime import datetime, timezone
from typing import Dict, Any, Optional, List
import signal
import resource

# Crash Countermeasure #1: Resource Limits
# Limit memory usage to 512MB to prevent memory exhaustion
try:
    soft, hard = resource.getrlimit(resource.RLIMIT_AS)
    resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, hard))
except (ValueError, OSError) as e:
    print(f"WARNING: Could not set memory limit: {e}", file=sys.stderr)

# Timeout handler for long-running operations
class TimeoutError(Exception):
    pass

def timeout_handler(signum, frame):
    raise TimeoutError("Operation timed out")

# Set alarm signal handler
signal.signal(signal.SIGALRM, timeout_handler)

# Default configuration with safe fallbacks
DEFAULT_CONFIG = {
    "thresholds": {
        "conversion_rate": {"min": 0.02, "max": 1.0},
        "error_rate": {"min": 0.0, "max": 0.05},
        "latency_ms": {"min": 0.0, "max": 5000.0}
    },
    "data_file": "kpi_data.json",
    "max_file_size": 10 * 1024 * 1024  # 10MB max
}

class KPIRunner:
    """KPI calculation and monitoring system with robust error handling."""
    
    def __init__(self, config: Optional[Dict[str, Any]] = None):
        """
        Initialize KPI runner with configuration.
        
        Crash Countermeasure #4: Graceful degradation - uses defaults if config invalid
        """
        self.config = self._validate_config(config or DEFAULT_CONFIG)
        self.alerts: List[str] = []
        self.timestamp = datetime.now(timezone.utc).isoformat()
    
    def _validate_config(self, config: Dict[str, Any]) -> Dict[str, Any]:
        """
        Validate and sanitize configuration.
        
        Crash Countermeasure #1: Input validation and sanitization
        """
        try:
            validated = DEFAULT_CONFIG.copy()
            
            # Validate thresholds
            if "thresholds" in config and isinstance(config["thresholds"], dict):
                for key, limits in config["thresholds"].items():
                    if isinstance(limits, dict):
                        validated["thresholds"][key] = {
                            "min": float(limits.get("min", 0.0)),
                            "max": float(limits.get("max", 1.0))
                        }
            
            # Validate file paths (prevent path traversal)
            if "data_file" in config:
                data_file = str(config["data_file"])
                if not data_file.startswith("/") and ".." not in data_file:
                    validated["data_file"] = data_file
            
            return validated
        except (ValueError, TypeError, KeyError) as e:
            print(f"WARNING: Invalid config, using defaults: {e}", file=sys.stderr)
            return DEFAULT_CONFIG
    
    def _safe_read_data(self, filepath: str) -> Optional[Dict[str, Any]]:
        """
        Safely read data file with size limits.
        
        Crash Countermeasure #3: Resource limits - prevents reading huge files
        """
        try:
            # Check file size before reading
            if os.path.exists(filepath):
                file_size = os.path.getsize(filepath)
                if file_size > self.config["max_file_size"]:
                    raise ValueError(f"File too large: {file_size} bytes")
                
                # Set timeout for file read operation
                signal.alarm(5)  # 5 second timeout
                
                with open(filepath, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                
                signal.alarm(0)  # Cancel alarm
                return data
            else:
                # Return sample data if file doesn't exist
                return self._get_sample_data()
                
        except TimeoutError:
            print(f"ERROR: Timeout reading file {filepath}", file=sys.stderr)
            return self._get_sample_data()
        except (IOError, OSError, json.JSONDecodeError, ValueError) as e:
            print(f"ERROR: Could not read data file: {e}", file=sys.stderr)
            return self._get_sample_data()
        finally:
            signal.alarm(0)  # Ensure alarm is cancelled
    
    def _get_sample_data(self) -> Dict[str, Any]:
        """
        Return sample data for testing/fallback.
        
        Crash Countermeasure #4: Graceful degradation
        """
        return {
            "conversions": 45,
            "total_visitors": 1500,
            "errors": 12,
            "total_requests": 5000,
            "latencies_ms": [120, 150, 95, 200, 180, 110, 300, 85, 140, 160]
        }
    
    def _safe_calculate(self, numerator: float, denominator: float) -> float:
        """
        Safely perform division with zero-check.
        
        Crash Countermeasure #2: Exception handling for division by zero
        """
        try:
            if denominator == 0:
                return 0.0
            result = numerator / denominator
            # Ensure result is finite
            if not (result == result):  # NaN check
                return 0.0
            if result == float('inf') or result == float('-inf'):
                return 0.0
            return result
        except (ZeroDivisionError, TypeError, ValueError):
            return 0.0
    
    def calculate_conversion_rate(self, data: Dict[str, Any]) -> float:
        """Calculate conversion rate (conversions / total visitors)."""
        try:
            conversions = float(data.get("conversions", 0))
            visitors = float(data.get("total_visitors", 0))
            return self._safe_calculate(conversions, visitors)
        except (TypeError, ValueError, KeyError) as e:
            print(f"ERROR calculating conversion rate: {e}", file=sys.stderr)
            return 0.0
    
    def calculate_error_rate(self, data: Dict[str, Any]) -> float:
        """Calculate error rate (errors / total requests)."""
        try:
            errors = float(data.get("errors", 0))
            requests = float(data.get("total_requests", 0))
            return self._safe_calculate(errors, requests)
        except (TypeError, ValueError, KeyError) as e:
            print(f"ERROR calculating error rate: {e}", file=sys.stderr)
            return 0.0
    
    def calculate_avg_latency(self, data: Dict[str, Any]) -> float:
        """Calculate average latency from latency list."""
        try:
            latencies = data.get("latencies_ms", [])
            if not latencies or not isinstance(latencies, list):
                return 0.0
            
            # Filter out invalid values
            valid_latencies = [
                float(l) for l in latencies 
                if isinstance(l, (int, float)) and l >= 0
            ]
            
            if not valid_latencies:
                return 0.0
            
            return sum(valid_latencies) / len(valid_latencies)
        except (TypeError, ValueError, KeyError) as e:
            print(f"ERROR calculating latency: {e}", file=sys.stderr)
            return 0.0
    
    def check_threshold(self, metric_name: str, value: float) -> None:
        """Check if metric exceeds thresholds and generate alerts."""
        try:
            thresholds = self.config["thresholds"].get(metric_name, {})
            min_val = thresholds.get("min", float('-inf'))
            max_val = thresholds.get("max", float('inf'))
            
            if value < min_val:
                alert = f"THRESHOLD: {metric_name} is too low: {value:.4f} < {min_val}"
                self.alerts.append(alert)
                print(alert)
            elif value > max_val:
                alert = f"THRESHOLD: {metric_name} is too high: {value:.4f} > {max_val}"
                self.alerts.append(alert)
                print(alert)
        except (TypeError, ValueError, KeyError) as e:
            print(f"ERROR checking threshold for {metric_name}: {e}", file=sys.stderr)
    
    def run(self) -> Dict[str, Any]:
        """
        Main execution method with comprehensive error handling.
        
        Crash Countermeasure #2: Comprehensive exception handling
        """
        results = {
            "timestamp": self.timestamp,
            "status": "unknown",
            "kpis": {},
            "alerts": []
        }
        
        try:
            # Read data
            data = self._safe_read_data(self.config["data_file"])
            if data is None:
                raise RuntimeError("Failed to read data")
            
            # Calculate KPIs
            conversion_rate = self.calculate_conversion_rate(data)
            error_rate = self.calculate_error_rate(data)
            avg_latency = self.calculate_avg_latency(data)
            
            # Store results
            results["kpis"] = {
                "conversion_rate": conversion_rate,
                "error_rate": error_rate,
                "latency_ms": avg_latency
            }
            
            # Check thresholds
            self.check_threshold("conversion_rate", conversion_rate)
            self.check_threshold("error_rate", error_rate)
            self.check_threshold("latency_ms", avg_latency)
            
            # Update results
            results["alerts"] = self.alerts
            results["status"] = "success" if not self.alerts else "alert"
            
            # Print summary
            print(f"KPI Summary [{self.timestamp}]:")
            print(f"  Conversion Rate: {conversion_rate:.4f}")
            print(f"  Error Rate: {error_rate:.4f}")
            print(f"  Avg Latency: {avg_latency:.2f}ms")
            if self.alerts:
                print(f"  Alerts: {len(self.alerts)}")
            
            return results
            
        except Exception as e:
            # Crash Countermeasure #2: Catch-all exception handler
            error_msg = f"CRITICAL ERROR: {str(e)}"
            print(error_msg, file=sys.stderr)
            traceback.print_exc(file=sys.stderr)
            
            results["status"] = "error"
            results["alerts"] = [error_msg]
            return results

def main():
    """Main entry point with argument parsing."""
    try:
        # Check for config file argument
        config = None
        if len(sys.argv) > 1:
            config_file = sys.argv[1]
            try:
                with open(config_file, 'r') as f:
                    config = json.load(f)
            except (IOError, json.JSONDecodeError) as e:
                print(f"WARNING: Could not load config file: {e}", file=sys.stderr)
        
        # Run KPI calculations
        runner = KPIRunner(config)
        results = runner.run()
        
        # Exit with appropriate code
        if results["status"] == "error":
            sys.exit(1)
        elif results["status"] == "alert":
            sys.exit(0)  # Alerts are not failures
        else:
            sys.exit(0)
            
    except KeyboardInterrupt:
        print("\nInterrupted by user", file=sys.stderr)
        sys.exit(130)
    except Exception as e:
        print(f"FATAL ERROR: {e}", file=sys.stderr)
        traceback.print_exc(file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()
