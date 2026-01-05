# FORTRESS Security Framework

**Original browser-agnostic security framework for ChromeXPIPorter**
**Defense-only implementation**

## Overview

FORTRESS is a multi-layered security framework designed to harden Chrome extensions during conversion to Firefox XPI format. It provides telemetry blocking, sandbox isolation, and zero-trust validation.

## Architecture

### Core Components

1. **FORTRESS Engine** (`fortress-engine.js`)
   - Zero-trust validation framework
   - Capability-based permission model
   - Security posture management (Paranoid, Hardened, Balanced, Permissive)
   - Real-time threat scoring

2. **REVERSAL System** (`telemetry-reversal.js`)
   - Telemetry detection and neutralization
   - Chrome tracking blocker
   - Runtime protection injection
   - Code pattern analysis

3. **SANDBOX Isolation** (`extension-sandbox.js`)
   - Extension containerization
   - Resource limits enforcement
   - CSP policy generation
   - Permission sanitization

4. **Security Core** (`security-core.js`)
   - Central orchestration layer
   - Pipeline processing
   - Report generation
   - Configuration management

## Features

### ✅ Telemetry Blocking
- Removes Google Analytics (Classic, Universal, gtag)
- Blocks tracking beacons and pixels
- Strips telemetry from manifest and code
- Neutralizes sendBeacon API

### 🔒 Sandbox Isolation
- Strict Content Security Policy
- Permission whitelisting
- Resource usage limits
- Cross-extension blocking

### 🛡️ Zero-Trust Validation
- Manifest integrity checks
- Code pattern analysis
- Network permission validation
- Dangerous API blocking

### 📊 Real-Time Monitoring
- Security event logging
- Telemetry block counting
- Threat detection alerts
- Dashboard interface

## Security Postures

| Posture | Description | Use Case |
|---------|-------------|----------|
| **Paranoid** | Maximum security, minimal trust | High-risk environments |
| **Hardened** | Strict validation, defensive (default) | General use |
| **Balanced** | Reasonable security | Development |
| **Permissive** | Minimal restrictions | Testing only |

## Integration

The security framework is automatically integrated into the extension patching process:

```javascript
// In patchExt.js
import { TelemetryReversal } from "/security/telemetry-reversal.js"
import { ExtensionSandbox } from "/security/extension-sandbox.js"
import { FortressEngine } from "/security/fortress-engine.js"

// Initialize
FortressEngine.initialize('hardened')

// Process extension
ext = await stripTelemetryFromScripts(ext)
manifest = TelemetryReversal.cleanManifest(manifest)
manifest = ExtensionSandbox.sandboxManifest(manifest)
```

## Blocked Telemetry Domains

- google-analytics.com
- googletagmanager.com
- doubleclick.net
- analytics.google.com
- crashreporter.google.com
- clientservices.googleapis.com

## Blocked Permissions

- `debugger`
- `geolocation`
- `nativeMessaging`
- `proxy`
- `privacy`
- `<all_urls>`
- `file:///*`

## Runtime Protection

Two protection scripts are automatically injected:

1. **security-reversal-runtime.js** - Blocks telemetry requests
2. **security-sandbox-monitor.js** - Enforces resource limits

## Security Dashboard

Access the dashboard at `security-dashboard.html` to:
- Monitor processed extensions
- View blocked telemetry
- Check security warnings
- Adjust security posture
- Review event logs

## Validation Process

1. **Scan** - Detect telemetry signatures
2. **Validate** - Check permissions and code patterns
3. **Neutralize** - Remove/block telemetry
4. **Sandbox** - Apply isolation policies
5. **Inject** - Add runtime protection
6. **Report** - Generate security summary

## Security Score

Extensions receive a score (0-100) based on:
- Dangerous permissions (-25 each)
- Telemetry domains (-20 each)
- Wildcard hosts (-30)
- Unsafe code patterns (-15 each)
- Non-HTTPS requests (warning)

## Usage

### Standalone

```javascript
import SecurityCore from './security/security-core.js'

// Initialize
SecurityCore.initialize({ posture: 'hardened' })

// Process extension
const result = await SecurityCore.processExtension({
    manifest: extensionManifest,
    code: extensionCode
})

// Check results
console.log(result.reports.telemetry)
console.log(result.reports.validation)
```

### Quick Check

```javascript
const check = SecurityCore.quickCheck({ manifest })
console.log(check.riskLevel) // HIGH, MEDIUM, LOW
console.log(check.hasTelemetry)
console.log(check.hasDangerousPermissions)
```

## Configuration

Update security posture:

```javascript
SecurityCore.updateConfig({
    posture: 'paranoid',
    blockTelemetry: true,
    sandboxExtensions: true,
    requireValidation: true
})
```

## Browser Compatibility

- ✅ Firefox 115+
- ✅ Firefox-based browsers (Floorp, Librewolf, Zen)
- ✅ Browser-agnostic implementation
- ❌ No vendor-specific dependencies

## Defense-Only Policy

This framework is strictly for **defensive security purposes**:
- ✅ Blocking telemetry and tracking
- ✅ Removing dangerous permissions
- ✅ Enforcing security policies
- ✅ Protecting user privacy
- ❌ NOT for malicious use
- ❌ NOT for evasion techniques
- ❌ NOT for exploitation

## License

Part of ChromeXPIPorter project.
Defense-only implementation for educational and privacy protection purposes.

## Version

FORTRESS v1.0.0
- FORTRESS Engine v1.0.0
- REVERSAL System v1.0.0
- SANDBOX Isolation v1.0.0
