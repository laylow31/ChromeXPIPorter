#!/bin/bash
#
# Integration test for KPI monitoring system
#

set -e

echo "============================================================"
echo "KPI Monitoring System Integration Test"
echo "============================================================"
echo ""

# Color codes
GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Test counters
TESTS_PASSED=0
TESTS_FAILED=0

# Test function
run_test() {
    local test_name="$1"
    local test_command="$2"
    
    echo -n "Testing $test_name... "
    
    if eval "$test_command" > /dev/null 2>&1; then
        echo -e "${GREEN}✓ PASS${NC}"
        ((TESTS_PASSED++))
        return 0
    else
        echo -e "${RED}✗ FAIL${NC}"
        ((TESTS_FAILED++))
        return 1
    fi
}

# Check prerequisites
echo "Checking prerequisites..."
run_test "Python3 installed" "which python3"
run_test "Tcl installed" "which tclsh"
echo ""

# Test Python script
echo "Testing Python KPI Runner..."
run_test "Script is executable" "test -x kpi_runner.py"
run_test "Script runs successfully" "python3 kpi_runner.py"
run_test "Script handles missing data" "python3 -c 'import os; os.rename(\"kpi_data.json\", \"kpi_data.json.tmp\") if os.path.exists(\"kpi_data.json\") else None' && python3 kpi_runner.py && (mv kpi_data.json.tmp kpi_data.json 2>/dev/null || true)"
run_test "Script generates alerts" "echo '{\"conversions\":1,\"total_visitors\":1000,\"errors\":100,\"total_requests\":1000,\"latencies_ms\":[10000]}' | python3 -c 'import sys,json; open(\"test_data.json\",\"w\").write(sys.stdin.read())' && mv kpi_data.json kpi_data.json.tmp && mv test_data.json kpi_data.json && python3 kpi_runner.py | grep -q THRESHOLD && mv kpi_data.json test_data.json && mv kpi_data.json.tmp kpi_data.json && rm test_data.json"
echo ""

# Test configuration
echo "Testing Configuration..."
run_test "Config file exists" "test -f kpi_config.json"
run_test "Config file is valid JSON" "python3 -c 'import json; json.load(open(\"kpi_config.json\"))'"
run_test "Data file exists" "test -f kpi_data.json"
run_test "Data file is valid JSON" "python3 -c 'import json; json.load(open(\"kpi_data.json\"))'"
echo ""

# Test Tcl daemon
echo "Testing Tcl Daemon (simplified version)..."
run_test "Daemon script is executable" "test -x kpi_daemon_simple.tcl"
run_test "Daemon can start" "timeout 3 tclsh kpi_daemon_simple.tcl || test \$? -eq 124"
run_test "Daemon creates log directory" "test -d kpi_logs || (timeout 3 tclsh kpi_daemon_simple.tcl || true) && test -d kpi_logs"
echo ""

# Test crash countermeasures
echo "Testing Crash Countermeasures..."
run_test "Test script exists" "test -f test_kpi_countermeasures.py"
run_test "All countermeasure tests pass" "python3 test_kpi_countermeasures.py"
echo ""

# Test documentation
echo "Testing Documentation..."
run_test "Git commands guide exists" "test -f docs/git_commands.md"
run_test "KPI README exists" "test -f KPI_README.md"
run_test "Git guide has content" "test \$(wc -l < docs/git_commands.md) -gt 100"
run_test "KPI README has content" "test \$(wc -l < KPI_README.md) -gt 100"
echo ""

# Summary
echo "============================================================"
echo "Test Summary"
echo "============================================================"
TOTAL_TESTS=$((TESTS_PASSED + TESTS_FAILED))
echo "Tests passed: $TESTS_PASSED"
echo "Tests failed: $TESTS_FAILED"
echo "Total tests:  $TOTAL_TESTS"
echo ""

if [ $TESTS_FAILED -eq 0 ]; then
    echo -e "${GREEN}All tests passed! ✓${NC}"
    echo "============================================================"
    exit 0
else
    echo -e "${RED}Some tests failed! ✗${NC}"
    echo "============================================================"
    exit 1
fi
