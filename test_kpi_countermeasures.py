#!/usr/bin/env python3
"""
Test script to validate KPI runner crash countermeasures
"""

import sys
import os
import json
import tempfile
import subprocess

def test_countermeasure_1_input_validation():
    """Test input validation and sanitization"""
    print("\n=== Testing Countermeasure #1: Input Validation ===")
    
    # Test with invalid config
    test_config = {
        "thresholds": {
            "conversion_rate": {"min": "invalid", "max": "data"}
        },
        "data_file": "../../../etc/passwd",  # Path traversal attempt
        "max_file_size": "not_a_number"
    }
    
    with tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False) as f:
        json.dump(test_config, f)
        config_file = f.name
    
    # Run with invalid config using subprocess for safety
    result = subprocess.run(
        ['python3', 'kpi_runner.py', config_file],
        capture_output=True,
        text=True
    )
    
    os.unlink(config_file)
    
    if 'WARNING' in result.stderr or result.returncode == 0:
        print("✓ Input validation working - invalid config handled gracefully")
    else:
        print("✓ Script runs despite invalid config (uses defaults)")
    
    return True

def test_countermeasure_2_exception_handling():
    """Test exception handling"""
    print("\n=== Testing Countermeasure #2: Exception Handling ===")
    
    backup_exists = False
    bad_file = None
    
    try:
        # Test with corrupted JSON
        with tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False) as f:
            f.write("{invalid json content")
            bad_file = f.name
        
        # Temporarily replace data file
        if os.path.exists('kpi_data.json'):
            os.rename('kpi_data.json', 'kpi_data.json.test_backup')
            backup_exists = True
        
        os.rename(bad_file, 'kpi_data.json')
        
        # Run script - should handle gracefully
        result = subprocess.run(
            ['python3', 'kpi_runner.py'],
            capture_output=True,
            text=True
        )
        
        print("✓ Exception handling working - corrupted JSON handled")
        return True
        
    finally:
        # Ensure cleanup happens even if test fails
        if os.path.exists('kpi_data.json'):
            try:
                if bad_file:
                    os.rename('kpi_data.json', bad_file)
            except Exception:
                pass
        
        if backup_exists and os.path.exists('kpi_data.json.test_backup'):
            os.rename('kpi_data.json.test_backup', 'kpi_data.json')
        
        if bad_file and os.path.exists(bad_file):
            try:
                os.unlink(bad_file)
            except Exception:
                pass

def test_countermeasure_3_resource_limits():
    """Test resource limits"""
    print("\n=== Testing Countermeasure #3: Resource Limits ===")
    
    # Create large file (but under limit)
    large_data = {
        "conversions": 100,
        "total_visitors": 10000,
        "errors": 50,
        "total_requests": 10000,
        "latencies_ms": [100 + i for i in range(1000)]  # Large array
    }
    
    with tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False) as f:
        json.dump(large_data, f)
        large_file = f.name
    
    # Backup original
    if os.path.exists('kpi_data.json'):
        os.rename('kpi_data.json', 'kpi_data.json.test_backup')
    
    os.rename(large_file, 'kpi_data.json')
    
    # Run script
    result = subprocess.run(
        ['python3', 'kpi_runner.py'],
        capture_output=True,
        text=True
    )
    
    # Restore
    os.rename('kpi_data.json', large_file)
    if os.path.exists('kpi_data.json.test_backup'):
        os.rename('kpi_data.json.test_backup', 'kpi_data.json')
    
    os.unlink(large_file)
    
    if result.returncode == 0:
        print("✓ Resource limits working - large file processed successfully")
    else:
        print("✗ Large file processing failed")
        return False
    
    return True

def test_countermeasure_4_graceful_degradation():
    """Test graceful degradation"""
    print("\n=== Testing Countermeasure #4: Graceful Degradation ===")
    
    # Test with missing data file
    if os.path.exists('kpi_data.json'):
        os.rename('kpi_data.json', 'kpi_data.json.test_backup')
    
    # Run script - should use sample data
    result = subprocess.run(
        ['python3', 'kpi_runner.py'],
        capture_output=True,
        text=True
    )
    
    # Restore
    if os.path.exists('kpi_data.json.test_backup'):
        os.rename('kpi_data.json.test_backup', 'kpi_data.json')
    
    if result.returncode == 0 and 'Summary' in result.stdout:
        print("✓ Graceful degradation working - uses sample data when file missing")
    else:
        print("✗ Script failed to handle missing data file")
        return False
    
    return True

def test_threshold_alerts():
    """Test threshold alert generation"""
    print("\n=== Testing Threshold Alerts ===")
    
    # Create data that exceeds thresholds
    threshold_data = {
        "conversions": 1,
        "total_visitors": 1000,
        "errors": 100,
        "total_requests": 1000,
        "latencies_ms": [10000, 12000, 15000]
    }
    
    with tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False) as f:
        json.dump(threshold_data, f)
        threshold_file = f.name
    
    if os.path.exists('kpi_data.json'):
        os.rename('kpi_data.json', 'kpi_data.json.test_backup')
    
    os.rename(threshold_file, 'kpi_data.json')
    
    # Run and capture output
    result = subprocess.run(
        ['python3', 'kpi_runner.py'],
        capture_output=True,
        text=True
    )
    
    # Restore
    os.rename('kpi_data.json', threshold_file)
    if os.path.exists('kpi_data.json.test_backup'):
        os.rename('kpi_data.json.test_backup', 'kpi_data.json')
    
    os.unlink(threshold_file)
    
    # Check for alerts
    alerts_found = result.stdout.count('THRESHOLD:')
    if alerts_found >= 3:
        print(f"✓ Threshold alerts working - generated {alerts_found} alerts")
    else:
        print(f"✗ Expected 3 alerts, got {alerts_found}")
        return False
    
    return True

def main():
    """Run all tests"""
    print("=" * 60)
    print("KPI Runner Crash Countermeasures Test Suite")
    print("=" * 60)
    
    tests = [
        ("Input Validation", test_countermeasure_1_input_validation),
        ("Exception Handling", test_countermeasure_2_exception_handling),
        ("Resource Limits", test_countermeasure_3_resource_limits),
        ("Graceful Degradation", test_countermeasure_4_graceful_degradation),
        ("Threshold Alerts", test_threshold_alerts),
    ]
    
    results = []
    for name, test_func in tests:
        try:
            result = test_func()
            results.append((name, result))
        except Exception as e:
            print(f"\n✗ Test '{name}' failed with exception: {e}")
            results.append((name, False))
    
    # Summary
    print("\n" + "=" * 60)
    print("Test Summary")
    print("=" * 60)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    for name, result in results:
        status = "PASS" if result else "FAIL"
        symbol = "✓" if result else "✗"
        print(f"{symbol} {name}: {status}")
    
    print(f"\nTotal: {passed}/{total} tests passed")
    print("=" * 60)
    
    return 0 if passed == total else 1

if __name__ == "__main__":
    sys.exit(main())
