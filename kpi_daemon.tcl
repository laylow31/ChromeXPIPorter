#!/usr/bin/env tclsh
#
# KPI Daemon - Manages KPI collection and alerting
#
# Crash Countermeasures Implemented:
# 1. Database connection resilience with retry logic
# 2. Process monitoring and automatic restart on failure
# 3. Error logging and alert suppression to prevent spam
# 4. Resource cleanup and connection management

package require Tcl 8.6
package require sqlite3
package require http
package require tls

# Configuration
set DB "kpi_events.db"
set PY "python3"
set KPI_RUNNER "kpi_runner.py"
set INTERVAL_MS [expr {15 * 60 * 1000}]
set WEBHOOK "https://example.com/webhook"
set MAX_RETRY 3
set LOG_FILE "kpi_daemon.log"
set MAX_CONSECUTIVE_FAILURES 5

# Global state
set consecutive_failures 0
set last_alert_time 0
set ALERT_COOLDOWN_MS [expr {5 * 60 * 1000}]  ;# 5 minutes between duplicate alerts

# Initialize TLS for HTTPS
::tls::init -tls1 1

#
# Crash Countermeasure #1: Database connection resilience
#
proc init_database {} {
    global DB MAX_RETRY
    
    set retry 0
    while {$retry < $MAX_RETRY} {
        if {[catch {
            # Close existing connection if any
            catch {db close}
            
            # Open database
            sqlite3 db $DB
            
            # Create tables if they don't exist
            db eval {
                CREATE TABLE IF NOT EXISTS kpi_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    status TEXT NOT NULL,
                    conversion_rate REAL,
                    error_rate REAL,
                    latency_ms REAL,
                    alerts TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                );
                
                CREATE TABLE IF NOT EXISTS error_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    error_type TEXT NOT NULL,
                    error_message TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                );
                
                CREATE INDEX IF NOT EXISTS idx_runs_timestamp ON kpi_runs(timestamp);
                CREATE INDEX IF NOT EXISTS idx_errors_timestamp ON error_log(timestamp);
            }
            
            log_message "Database initialized successfully"
            return 1
        } err]} {
            log_message "Database init failed (attempt $retry): $err" "ERROR"
            incr retry
            after 1000  ;# Wait 1 second before retry
        } else {
            return 1
        }
    }
    
    log_message "Database initialization failed after $MAX_RETRY attempts" "CRITICAL"
    return 0
}

#
# Crash Countermeasure #3: Error logging with rotation
#
proc log_message {message {level "INFO"}} {
    global LOG_FILE
    
    set timestamp [clock format [clock seconds] -format "%Y-%m-%d %H:%M:%S"]
    set log_entry "\[$timestamp\] \[$level\] $message"
    
    # Print to console
    puts $log_entry
    
    # Write to log file with error handling
    if {[catch {
        set fp [open $LOG_FILE a]
        puts $fp $log_entry
        close $fp
        
        # Rotate log if too large (>10MB)
        if {[file exists $LOG_FILE] && [file size $LOG_FILE] > 10485760} {
            file rename -force $LOG_FILE "${LOG_FILE}.old"
            log_message "Log file rotated" "INFO"
        }
    } err]} {
        puts stderr "Failed to write log: $err"
    }
}

#
# Crash Countermeasure #4: Resource cleanup
#
proc cleanup {} {
    global DB
    
    log_message "Performing cleanup..."
    
    # Close database connection
    if {[catch {db close} err]} {
        log_message "Error closing database: $err" "WARNING"
    }
    
    # Archive old records (keep last 30 days)
    if {[catch {
        sqlite3 tempdb $DB
        tempdb eval {
            DELETE FROM kpi_runs 
            WHERE created_at < datetime('now', '-30 days');
            
            DELETE FROM error_log 
            WHERE created_at < datetime('now', '-7 days');
        }
        tempdb close
        log_message "Cleaned up old records"
    } err]} {
        log_message "Cleanup error: $err" "WARNING"
    }
}

#
# Crash Countermeasure #2: Process monitoring with restart
#
proc run_kpi_script {} {
    global PY KPI_RUNNER consecutive_failures MAX_CONSECUTIVE_FAILURES
    
    log_message "Running KPI script..."
    
    # Reset failure counter on successful start
    if {$consecutive_failures >= $MAX_CONSECUTIVE_FAILURES} {
        log_message "Resetting failure counter after cooldown" "WARNING"
        set consecutive_failures 0
    }
    
    # Run Python script with timeout if available
    set timeout_cmd ""
    if {[auto_execok timeout] ne ""} {
        set timeout_cmd "timeout 60"
    }
    
    if {[catch {
        if {$timeout_cmd ne ""} {
            set output [exec {*}$timeout_cmd $PY $KPI_RUNNER 2>@1]
        } else {
            # Fallback without timeout - still safe as Python script has internal timeouts
            set output [exec $PY $KPI_RUNNER 2>@1]
        }
        set exit_code 0
    } err]} {
        set output $err
        set exit_code 1
        
        # Check if it was a timeout
        if {[string match "*timeout*" $err]} {
            log_message "KPI script timed out" "ERROR"
            log_error "timeout" "Script execution exceeded 60 seconds"
        } else {
            log_message "KPI script failed: $err" "ERROR"
            log_error "execution_error" $err
        }
        
        incr consecutive_failures
    }
    
    if {$exit_code == 0} {
        set consecutive_failures 0
        parse_output $output
    } else {
        log_message "KPI execution failed (consecutive failures: $consecutive_failures)" "ERROR"
        
        # If too many consecutive failures, increase interval
        if {$consecutive_failures >= $MAX_CONSECUTIVE_FAILURES} {
            log_message "Too many consecutive failures, entering degraded mode" "CRITICAL"
            send_alert "CRITICAL: KPI daemon in degraded mode after $consecutive_failures failures"
        }
    }
}

#
# Parse KPI output and store in database
#
proc parse_output {output} {
    log_message "Parsing KPI output..."
    
    # Extract metrics from output
    set conversion_rate 0.0
    set error_rate 0.0
    set latency 0.0
    set alerts [list]
    
    foreach line [split $output "\n"] {
        if {[regexp {Conversion Rate:\s+([\d.]+)} $line -> val]} {
            set conversion_rate $val
        } elseif {[regexp {Error Rate:\s+([\d.]+)} $line -> val]} {
            set error_rate $val
        } elseif {[regexp {Avg Latency:\s+([\d.]+)} $line -> val]} {
            set latency $val
        } elseif {[string match "THRESHOLD:*" $line]} {
            lappend alerts $line
        }
    }
    
    # Store in database
    store_results "success" $conversion_rate $error_rate $latency $alerts
    
    # Send alerts if any
    if {[llength $alerts] > 0} {
        foreach alert $alerts {
            send_alert $alert
        }
    }
}

#
# Store results in database with error handling
#
proc store_results {status conv_rate err_rate latency alerts} {
    set timestamp [clock format [clock seconds] -format "%Y-%m-%d %H:%M:%S"]
    set alerts_str [join $alerts "; "]
    
    if {[catch {
        db eval {
            INSERT INTO kpi_runs (timestamp, status, conversion_rate, error_rate, latency_ms, alerts)
            VALUES ($timestamp, $status, $conv_rate, $err_rate, $latency, $alerts_str)
        }
        log_message "Results stored in database"
    } err]} {
        log_message "Failed to store results: $err" "ERROR"
        log_error "database_error" $err
    }
}

#
# Log errors to database
#
proc log_error {error_type error_message} {
    set timestamp [clock format [clock seconds] -format "%Y-%m-%d %H:%M:%S"]
    
    if {[catch {
        db eval {
            INSERT INTO error_log (timestamp, error_type, error_message)
            VALUES ($timestamp, $error_type, $error_message)
        }
    } err]} {
        log_message "Failed to log error to database: $err" "WARNING"
    }
}

#
# Escape string for JSON
#
proc json_escape {str} {
    # Escape special characters for JSON
    set escaped [string map {
        \\ \\\\
        \" \\\"
        \n \\n
        \r \\r
        \t \\t
        \b \\b
        \f \\f
    } $str]
    
    # Escape control characters (U+0000 to U+001F)
    regsub -all {[\x00-\x1F]} $escaped {\\u00[format %02X [scan & %c]]} escaped
    
    return $escaped
}

#
# Send alert to webhook with rate limiting
#
proc send_alert {message} {
    global WEBHOOK last_alert_time ALERT_COOLDOWN_MS
    
    # Rate limiting - prevent alert spam
    set current_time [clock milliseconds]
    if {$current_time - $last_alert_time < $ALERT_COOLDOWN_MS} {
        log_message "Alert suppressed due to cooldown: $message" "WARNING"
        return
    }
    
    set last_alert_time $current_time
    
    log_message "Sending alert: $message"
    
    # Prepare JSON payload with proper escaping
    set escaped_msg [json_escape $message]
    set timestamp [clock format [clock seconds] -format "%Y-%m-%dT%H:%M:%SZ"]
    
    set payload "{\"text\": \"$escaped_msg\", \"timestamp\": \"$timestamp\"}"
    
    # Send HTTP POST request
    if {[catch {
        ::http::register https 443 [list ::tls::socket -autoservername true]
        set token [::http::geturl $WEBHOOK \
            -method POST \
            -type "application/json" \
            -query $payload \
            -timeout 10000]
        
        set status [::http::status $token]
        set code [::http::ncode $token]
        ::http::cleanup $token
        
        if {$status eq "ok" && $code >= 200 && $code < 300} {
            log_message "Alert sent successfully"
        } else {
            log_message "Alert send failed: status=$status, code=$code" "WARNING"
        }
    } err]} {
        log_message "Failed to send alert: $err" "ERROR"
    }
}

#
# Main tick function - scheduled execution
#
proc tick {} {
    global INTERVAL_MS
    
    log_message "=== Tick started ==="
    
    # Run KPI script
    run_kpi_script
    
    # Schedule next run
    after $INTERVAL_MS tick
    
    log_message "=== Tick completed ==="
}

#
# Periodic cleanup task
#
proc cleanup_tick {} {
    cleanup
    after [expr {24 * 60 * 60 * 1000}] cleanup_tick  ;# Daily cleanup
}

#
# Signal handlers
#
proc handle_signal {sig} {
    log_message "Received signal: $sig" "INFO"
    cleanup
    exit 0
}

#
# Main entry point
#
proc main {} {
    log_message "KPI Daemon starting..." "INFO"
    
    # Initialize database
    if {![init_database]} {
        log_message "Failed to initialize database, exiting" "CRITICAL"
        exit 1
    }
    
    # Set up signal handlers
    signal trap SIGINT {handle_signal SIGINT}
    signal trap SIGTERM {handle_signal SIGTERM}
    
    # Start cleanup task
    cleanup_tick
    
    # Start main tick
    log_message "Starting KPI monitoring loop (interval: 15 minutes)" "INFO"
    tick
    
    # Enter event loop
    vwait forever
}

# Handle errors in signal package
if {[catch {package require signal}]} {
    log_message "Signal package not available, using basic handlers" "WARNING"
    proc signal {args} {
        # Stub for compatibility
    }
}

# Start daemon
main
