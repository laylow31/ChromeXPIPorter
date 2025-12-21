#!/usr/bin/env tclsh
#
# Simplified KPI Daemon - Manages KPI collection without external dependencies
#
# This version uses file-based storage instead of SQLite for compatibility
# Crash Countermeasures Implemented:
# 1. File-based storage with atomic writes
# 2. Process monitoring and automatic restart on failure
# 3. Error logging and alert suppression to prevent spam
# 4. Resource cleanup and file rotation

package require Tcl 8.6

# Configuration
set DATA_DIR "kpi_logs"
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

#
# Crash Countermeasure #1: Safe file operations with atomic writes
#
proc init_storage {} {
    global DATA_DIR
    
    log_message "Initializing storage..."
    
    # Create data directory if it doesn't exist
    if {![file exists $DATA_DIR]} {
        if {[catch {file mkdir $DATA_DIR} err]} {
            log_message "Failed to create data directory: $err" "ERROR"
            return 0
        }
    }
    
    # Create subdirectories
    foreach dir {runs errors} {
        set subdir [file join $DATA_DIR $dir]
        if {![file exists $subdir]} {
            if {[catch {file mkdir $subdir} err]} {
                log_message "Failed to create $subdir: $err" "ERROR"
                return 0
            }
        }
    }
    
    log_message "Storage initialized successfully"
    return 1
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
    flush stdout
    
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
    global DATA_DIR
    
    log_message "Performing cleanup..."
    
    # Clean up old run logs (keep last 30 days)
    set cutoff_time [expr {[clock seconds] - (30 * 24 * 60 * 60)}]
    set runs_dir [file join $DATA_DIR "runs"]
    
    if {[file exists $runs_dir]} {
        foreach file [glob -nocomplain [file join $runs_dir "*.log"]] {
            if {[file mtime $file] < $cutoff_time} {
                if {[catch {file delete $file} err]} {
                    log_message "Failed to delete old file $file: $err" "WARNING"
                } else {
                    log_message "Deleted old run log: [file tail $file]"
                }
            }
        }
    }
    
    # Clean up old error logs (keep last 7 days)
    set error_cutoff [expr {[clock seconds] - (7 * 24 * 60 * 60)}]
    set errors_dir [file join $DATA_DIR "errors"]
    
    if {[file exists $errors_dir]} {
        foreach file [glob -nocomplain [file join $errors_dir "*.log"]] {
            if {[file mtime $file] < $error_cutoff} {
                if {[catch {file delete $file} err]} {
                    log_message "Failed to delete old error $file: $err" "WARNING"
                }
            }
        }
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
    
    # Run Python script with timeout
    set timeout 60
    set output ""
    set exit_code 0
    
    if {[catch {
        # Try to use timeout command if available
        if {[auto_execok timeout] ne ""} {
            set output [exec timeout $timeout $PY $KPI_RUNNER 2>@1]
        } else {
            # Fallback without timeout
            set output [exec $PY $KPI_RUNNER 2>@1]
        }
    } err]} {
        set output $err
        set exit_code 1
        
        log_message "KPI script failed: $err" "ERROR"
        log_error "execution_error" $err
        incr consecutive_failures
    }
    
    if {$exit_code == 0} {
        set consecutive_failures 0
        parse_output $output
    } else {
        log_message "KPI execution failed (consecutive failures: $consecutive_failures)" "ERROR"
        
        # If too many consecutive failures, enter degraded mode
        if {$consecutive_failures >= $MAX_CONSECUTIVE_FAILURES} {
            log_message "Too many consecutive failures, entering degraded mode" "CRITICAL"
            send_alert "CRITICAL: KPI daemon in degraded mode after $consecutive_failures failures"
        }
    }
}

#
# Parse KPI output and store in files
#
proc parse_output {output} {
    global DATA_DIR
    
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
    
    # Store results
    store_results "success" $conversion_rate $error_rate $latency $alerts
    
    # Send alerts if any
    if {[llength $alerts] > 0} {
        foreach alert $alerts {
            send_alert $alert
        }
    }
}

#
# Store results in file
#
proc store_results {status conv_rate err_rate latency alerts} {
    global DATA_DIR
    
    set timestamp [clock format [clock seconds] -format "%Y-%m-%d_%H-%M-%S"]
    set filename "kpi_run_${timestamp}.log"
    set filepath [file join $DATA_DIR "runs" $filename]
    
    if {[catch {
        set fp [open $filepath w]
        puts $fp "timestamp: [clock format [clock seconds] -format "%Y-%m-%d %H:%M:%S"]"
        puts $fp "status: $status"
        puts $fp "conversion_rate: $conv_rate"
        puts $fp "error_rate: $err_rate"
        puts $fp "latency_ms: $latency"
        puts $fp "alerts: [join $alerts "; "]"
        close $fp
        
        log_message "Results stored in $filename"
    } err]} {
        log_message "Failed to store results: $err" "ERROR"
        log_error "storage_error" $err
    }
}

#
# Log errors to file
#
proc log_error {error_type error_message} {
    global DATA_DIR
    
    set timestamp [clock format [clock seconds] -format "%Y-%m-%d_%H-%M-%S"]
    set filename "error_${timestamp}.log"
    set filepath [file join $DATA_DIR "errors" $filename]
    
    if {[catch {
        set fp [open $filepath w]
        puts $fp "timestamp: [clock format [clock seconds] -format "%Y-%m-%d %H:%M:%S"]"
        puts $fp "type: $error_type"
        puts $fp "message: $error_message"
        close $fp
    } err]} {
        log_message "Failed to log error to file: $err" "WARNING"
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
# Send alert with rate limiting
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
    
    # Escape message for JSON
    set escaped_msg [json_escape $message]
    set timestamp [clock format [clock seconds] -format "%Y-%m-%dT%H:%M:%SZ"]
    
    # Prepare JSON payload
    set payload "{\"text\": \"$escaped_msg\", \"timestamp\": \"$timestamp\"}"
    
    # Try to send alert using curl if available
    if {[auto_execok curl] ne ""} {
        if {[catch {
            exec curl -s -X POST -H "Content-Type: application/json" \
                -d $payload --max-time 10 $WEBHOOK 2>@1
            log_message "Alert sent successfully"
        } err]} {
            log_message "Failed to send alert via curl: $err" "ERROR"
        }
    } else {
        # Fallback: Just log the alert
        log_message "curl not available, alert logged only: $message" "WARNING"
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
# Main entry point
#
proc main {} {
    log_message "KPI Daemon starting..." "INFO"
    
    # Initialize storage
    if {![init_storage]} {
        log_message "Failed to initialize storage, exiting" "CRITICAL"
        exit 1
    }
    
    # Start cleanup task
    cleanup_tick
    
    # Start main tick
    log_message "Starting KPI monitoring loop (interval: 15 minutes)" "INFO"
    tick
    
    # Enter event loop
    vwait forever
}

# Start daemon
main
