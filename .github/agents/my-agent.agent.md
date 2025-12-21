
```
tcl
#!/usr/bin/env tclsh
package require Tcl 8.6
package require sqlite3
package require http

set DB "events.db"
set PY "python3"
set KPI_RUNNER "kpi_runner.py"
set INTERVAL_MS [expr {15 * 60 * 1000}]
set WEBHOOK "https://example.com/webhook"

proc tick {} {
  exec $PY $KPI_RUNNER
  after $INTERVAL_MS tick
}

tick
vwait forever
```
*Example Python code:*
```
import pandas as pd

# Calculate KPIs
kpi1 = pd.DataFrame({'value': [1, 2, 3]}).mean().value
if kpi1 < 0.5:
    print('THRESHOLD: kpi1 is low')
```
Your task is to implement the Python script and Tcl daemon to meet these requirements.
