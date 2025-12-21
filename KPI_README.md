# KPI Monitoring System

A robust KPI (Key Performance Indicator) monitoring system consisting of a Python calculation script managed by a Tcl daemon with webhook alerting capabilities.

## Overview

This system monitors critical performance metrics and sends alerts when thresholds are exceeded. The architecture includes:

- **Python KPI Runner** (`kpi_runner.py`): Calculates KPIs from data and checks thresholds
- **Tcl Daemon** (`kpi_daemon.tcl`): Schedules runs, manages execution, and posts alerts
- **SQLite Database**: Stores historical KPI data and error logs
- **Webhook Integration**: Sends alerts to external services (Slack, email, etc.)

## Features

### KPIs Monitored

1. **Conversion Rate**: Percentage of visitors who complete desired actions
2. **Error Rate**: Percentage of requests that result in errors
3. **Latency**: Average response time in milliseconds

### Crash Countermeasures

The system implements 4+ countermeasures to prevent crashes:

#### 1. Input Validation and Sanitization
- Configuration validation with safe defaults
- Path traversal prevention
- Type checking and conversion with fallbacks

#### 2. Comprehensive Exception Handling
- Try-catch blocks around all critical operations
- Graceful error reporting without crashes
- Detailed error logging for debugging

#### 3. Resource Limits
- Memory limit enforcement (512MB max)
- File size limits (10MB max for data files)
- Operation timeouts (5s for file reads, 60s for script execution)
- Log rotation to prevent disk exhaustion

#### 4. Graceful Degradation
- Fallback to sample data if real data unavailable
- Default configuration if custom config is invalid
- Continued operation even with partial failures

#### 5. Process Monitoring and Auto-Recovery
- Automatic retry logic for database connections
- Consecutive failure tracking
- Degraded mode with extended intervals after repeated failures

#### 6. Alert Rate Limiting
- Cooldown period between duplicate alerts (5 minutes)
- Prevents webhook spam during incidents

## Installation

### Prerequisites

- Python 3.6 or higher
- Tcl 8.6 or higher
- SQLite3

### Python Dependencies

The Python script uses only standard library modules (no external dependencies required):
- `json`
- `sys`
- `os`
- `datetime`
- `signal`
- `resource`

### Tcl Packages Required

```tcl
package require Tcl 8.6
package require sqlite3
package require http
package require tls
```

Install on Debian/Ubuntu:
```bash
sudo apt-get install tcl8.6 tcl-tls libsqlite3-tcl
```

## Configuration

### KPI Configuration (`kpi_config.json`)

```json
{
  "thresholds": {
    "conversion_rate": {
      "min": 0.02,
      "max": 1.0
    },
    "error_rate": {
      "min": 0.0,
      "max": 0.05
    },
    "latency_ms": {
      "min": 0.0,
      "max": 5000.0
    }
  },
  "data_file": "kpi_data.json",
  "max_file_size": 10485760
}
```

### Data File (`kpi_data.json`)

```json
{
  "conversions": 45,
  "total_visitors": 1500,
  "errors": 12,
  "total_requests": 5000,
  "latencies_ms": [120, 150, 95, 200, 180, 110, 300, 85, 140, 160]
}
```

### Daemon Configuration

Edit `kpi_daemon.tcl` to configure:

```tcl
set DB "kpi_events.db"              # Database file path
set PY "python3"                     # Python interpreter
set KPI_RUNNER "kpi_runner.py"       # Python script path
set INTERVAL_MS [expr {15 * 60 * 1000}]  # Run every 15 minutes
set WEBHOOK "https://example.com/webhook"  # Alert webhook URL
```

## Usage

### Running the Python Script Manually

```bash
# Run with default configuration
python3 kpi_runner.py

# Run with custom configuration
python3 kpi_runner.py kpi_config.json
```

Example output:
```
KPI Summary [2024-12-21T08:54:26.000000]:
  Conversion Rate: 0.0300
  Error Rate: 0.0024
  Avg Latency: 154.00ms
```

If thresholds are exceeded:
```
THRESHOLD: conversion_rate is too low: 0.0100 < 0.02
```

### Running the Tcl Daemon

```bash
# Make executable
chmod +x kpi_daemon.tcl

# Run daemon
./kpi_daemon.tcl
```

Or:
```bash
tclsh kpi_daemon.tcl
```

The daemon will:
1. Initialize the SQLite database
2. Run the KPI script every 15 minutes
3. Log results to the database
4. Send alerts to the webhook if thresholds are exceeded

### Running as a System Service (Linux)

Create `/etc/systemd/system/kpi-daemon.service`:

```ini
[Unit]
Description=KPI Monitoring Daemon
After=network.target

[Service]
Type=simple
User=youruser
WorkingDirectory=/path/to/ChromeXPIPorter
ExecStart=/usr/bin/tclsh /path/to/ChromeXPIPorter/kpi_daemon.tcl
Restart=on-failure
RestartSec=30

[Install]
WantedBy=multi-user.target
```

Enable and start:
```bash
sudo systemctl daemon-reload
sudo systemctl enable kpi-daemon
sudo systemctl start kpi-daemon
sudo systemctl status kpi-daemon
```

## Database Schema

### kpi_runs Table

Stores historical KPI data:

```sql
CREATE TABLE kpi_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    status TEXT NOT NULL,
    conversion_rate REAL,
    error_rate REAL,
    latency_ms REAL,
    alerts TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### error_log Table

Stores error history:

```sql
CREATE TABLE error_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    error_type TEXT NOT NULL,
    error_message TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## Webhook Integration

### Webhook Payload Format

```json
{
  "text": "THRESHOLD: error_rate is too high: 0.0600 > 0.05",
  "timestamp": "2024-12-21T08:54:26Z"
}
```

### Supported Webhook Services

#### Slack
1. Create an Incoming Webhook in your Slack workspace
2. Set `WEBHOOK` to your webhook URL
3. Alerts will appear as messages in the configured channel

#### Discord
Use Discord webhook URL format:
```
https://discord.com/api/webhooks/YOUR_WEBHOOK_ID/YOUR_WEBHOOK_TOKEN
```

#### Custom Webhook
The system sends JSON POST requests. Implement your webhook endpoint to:
- Accept POST requests
- Parse JSON body with `text` and `timestamp` fields
- Process alerts accordingly

## Monitoring and Maintenance

### View Logs

```bash
# View daemon logs
tail -f kpi_daemon.log

# View recent logs
tail -100 kpi_daemon.log
```

### Query Database

```bash
sqlite3 kpi_events.db

# View recent KPI runs
SELECT * FROM kpi_runs ORDER BY created_at DESC LIMIT 10;

# View error log
SELECT * FROM error_log ORDER BY created_at DESC LIMIT 10;

# Calculate average KPIs over time
SELECT 
    AVG(conversion_rate) as avg_conversion,
    AVG(error_rate) as avg_error,
    AVG(latency_ms) as avg_latency
FROM kpi_runs 
WHERE created_at > datetime('now', '-24 hours');
```

### Maintenance Tasks

The daemon automatically performs:
- Daily cleanup of records older than 30 days (KPI runs)
- Weekly cleanup of error logs older than 7 days
- Log file rotation when size exceeds 10MB

## Troubleshooting

### Python Script Fails

**Issue**: Script exits with error code 1

**Solutions**:
1. Check if data file exists and is valid JSON
2. Verify Python 3.6+ is installed: `python3 --version`
3. Run manually to see error messages: `python3 kpi_runner.py`
4. Check file permissions

### Daemon Won't Start

**Issue**: Tcl daemon fails to start

**Solutions**:
1. Verify Tcl is installed: `tclsh --version`
2. Install required packages: `sudo apt-get install tcl8.6 tcl-tls libsqlite3-tcl`
3. Check if port 443 is accessible for HTTPS webhooks
4. Verify database permissions

### Alerts Not Sending

**Issue**: Alerts not appearing in webhook destination

**Solutions**:
1. Verify webhook URL is correct and accessible
2. Check daemon logs for webhook errors
3. Test webhook manually with curl:
   ```bash
   curl -X POST -H "Content-Type: application/json" \
     -d '{"text":"Test alert"}' \
     YOUR_WEBHOOK_URL
   ```
4. Ensure TLS package is installed for HTTPS webhooks

### Database Locked

**Issue**: "database is locked" errors

**Solutions**:
1. Ensure only one daemon instance is running
2. Check file permissions on database file
3. Restart daemon: `systemctl restart kpi-daemon`

### High Memory Usage

**Issue**: Python script using too much memory

**Solutions**:
1. Memory limit is set to 512MB by default
2. Adjust in script: `resource.setrlimit(resource.RLIMIT_AS, ...)`
3. Check data file size (should be < 10MB)
4. Review and optimize data structure

## Testing

### Unit Test Python Script

```bash
# Test with sample data
python3 kpi_runner.py

# Test with custom config
python3 kpi_runner.py kpi_config.json

# Test error handling - invalid data
echo '{"invalid": "data"}' > test_data.json
python3 kpi_runner.py
```

### Test Daemon

```bash
# Run daemon in foreground for testing
tclsh kpi_daemon.tcl

# In another terminal, check database
sqlite3 kpi_events.db "SELECT * FROM kpi_runs ORDER BY created_at DESC LIMIT 5;"
```

### Simulate Threshold Violations

Edit `kpi_data.json` to trigger alerts:

```json
{
  "conversions": 5,
  "total_visitors": 1500,
  "errors": 500,
  "total_requests": 5000,
  "latencies_ms": [8000, 9000, 10000]
}
```

Run script - should trigger multiple alerts:
- Low conversion rate (0.0033 < 0.02)
- High error rate (0.10 > 0.05)
- High latency (9000ms > 5000ms)

## Security Considerations

1. **Path Traversal**: Config validation prevents `..` in file paths
2. **Resource Limits**: Memory and file size limits prevent DoS
3. **Input Validation**: All external data is validated and sanitized
4. **Webhook Security**: Use HTTPS webhooks when possible
5. **Database Security**: Use file permissions to protect SQLite database
6. **Secrets**: Store webhook URLs in environment variables or secure config

## Performance Optimization

1. **Database Indexes**: Created on timestamp fields for fast queries
2. **Log Rotation**: Automatic rotation prevents disk exhaustion
3. **Alert Rate Limiting**: Prevents webhook spam
4. **Cleanup Tasks**: Automatic removal of old data
5. **Timeouts**: Prevent hung operations

## License

This KPI monitoring system is part of the ChromeXPIPorter project.
See LICENSE file for details.

## Support

For issues or questions:
1. Check troubleshooting section above
2. Review daemon logs: `kpi_daemon.log`
3. Check database for errors: `SELECT * FROM error_log;`
4. Open an issue on GitHub

## Changelog

### Version 1.0.0 (2024-12-21)
- Initial release
- Python KPI runner with 4+ crash countermeasures
- Tcl daemon with scheduling and webhook support
- SQLite database integration
- Comprehensive error handling and logging
- Auto-recovery and degraded mode
- Alert rate limiting
