/**
 * SECURITY CORE - Central Integration Module
 * Orchestrates FORTRESS, REVERSAL, and SANDBOX systems
 * Original browser-agnostic security framework
 */

// Import security modules (will be bundled together)
const FortressEngine = typeof require !== 'undefined' ? require('./fortress-engine.js') : null;
const TelemetryReversal = typeof require !== 'undefined' ? require('./telemetry-reversal.js') : null;
const ExtensionSandbox = typeof require !== 'undefined' ? require('./extension-sandbox.js') : null;

const SecurityCore = {
  version: '1.0.0',
  initialized: false,

  // Security systems
  fortress: FortressEngine,
  reversal: TelemetryReversal,
  sandbox: ExtensionSandbox,

  // Configuration
  config: {
    enabled: true,
    posture: 'hardened', // paranoid, hardened, balanced, permissive
    blockTelemetry: true,
    sandboxExtensions: true,
    requireValidation: true,
    logEvents: true
  },

  // Initialize security core
  initialize(config = {}) {
    this.config = { ...this.config, ...config };

    if (this.fortress) {
      this.fortress.initialize(this.config.posture);
    }

    this.initialized = true;
    this._log('INFO', 'Security Core initialized', this.config);
  },

  // Process extension through security pipeline
  async processExtension(extensionData, options = {}) {
    if (!this.initialized) {
      this.initialize();
    }

    const result = {
      success: false,
      originalData: extensionData,
      securedData: null,
      reports: {
        validation: null,
        telemetry: null,
        sandbox: null
      },
      timeline: []
    };

    try {
      // Step 1: Scan for telemetry
      if (this.config.blockTelemetry && this.reversal) {
        result.timeline.push({ step: 'telemetry_scan', time: Date.now() });
        const scanFindings = this.reversal.scanExtension(extensionData);
        result.reports.telemetry = this.reversal.generateReport(scanFindings);

        this._log('INFO', 'Telemetry scan complete', {
          total: scanFindings.total,
          severity: scanFindings.severity
        });
      }

      // Step 2: Validate with FORTRESS
      if (this.config.requireValidation && this.fortress) {
        result.timeline.push({ step: 'fortress_validation', time: Date.now() });
        const validation = this.fortress.validateExtension(extensionData);
        result.reports.validation = validation;

        if (!validation.passed && this.config.posture === 'paranoid') {
          throw new Error(`Security validation failed: ${validation.violations.join(', ')}`);
        }

        this._log(validation.passed ? 'INFO' : 'WARNING', 'Validation complete', {
          score: validation.score,
          violations: validation.violations.length
        });
      }

      // Step 3: Neutralize telemetry
      let processedData = { ...extensionData };

      if (this.config.blockTelemetry && this.reversal) {
        result.timeline.push({ step: 'telemetry_neutralization', time: Date.now() });
        const neutralized = this.reversal.neutralizeExtension(processedData);
        processedData = {
          manifest: neutralized.manifest,
          code: neutralized.code
        };

        this._log('INFO', 'Telemetry neutralized', {
          removed: neutralized.removed.length
        });
      }

      // Step 4: Apply sandbox
      if (this.config.sandboxExtensions && this.sandbox) {
        result.timeline.push({ step: 'sandbox_application', time: Date.now() });

        // Sandbox manifest
        processedData.manifest = this.sandbox.sandboxManifest(processedData.manifest);

        // Validate size limits
        const sizeValidation = this.sandbox.validateSizeLimits(processedData);
        result.reports.sandbox = sizeValidation;

        if (!sizeValidation.passed && this.config.posture === 'paranoid') {
          throw new Error(`Sandbox validation failed: ${sizeValidation.violations.join(', ')}`);
        }

        this._log('INFO', 'Sandbox applied', {
          validated: sizeValidation.passed
        });
      }

      // Step 5: Inject runtime protection
      if (this.config.blockTelemetry && this.reversal && processedData.code) {
        const runtimeScript = this.reversal.generateRuntimeProtection();
        processedData.code['crx_reversal_runtime.js'] = runtimeScript;

        // Add to manifest
        if (!processedData.manifest.content_scripts) {
          processedData.manifest.content_scripts = [];
        }
      }

      if (this.config.sandboxExtensions && this.sandbox && processedData.code) {
        const monitorScript = this.sandbox.applyRuntimeMonitoring();
        processedData.code['crx_sandbox_monitor.js'] = monitorScript;
      }

      result.success = true;
      result.securedData = processedData;
      result.timeline.push({ step: 'complete', time: Date.now() });

      this._log('INFO', 'Extension processed successfully', {
        steps: result.timeline.length
      });

    } catch (error) {
      result.success = false;
      result.error = error.message;
      this._log('ERROR', 'Processing failed', { error: error.message });
    }

    return result;
  },

  // Quick security check (lightweight)
  quickCheck(extensionData) {
    const checks = {
      hasDangerousPermissions: false,
      hasTelemetry: false,
      hasWildcardHosts: false,
      hasUpdateUrl: false,
      riskLevel: 'LOW'
    };

    const manifest = extensionData.manifest;
    if (!manifest) return checks;

    // Check permissions
    const allPerms = [
      ...(manifest.permissions || []),
      ...(manifest.optional_permissions || [])
    ];

    const dangerous = ['debugger', 'nativeMessaging', 'proxy', '<all_urls>'];
    checks.hasDangerousPermissions = allPerms.some(p => dangerous.includes(p));

    // Check hosts
    const allHosts = [
      ...(manifest.host_permissions || []),
      ...(manifest.optional_host_permissions || [])
    ];

    checks.hasWildcardHosts = allHosts.some(h =>
      h === '<all_urls>' || h === '*://*/*'
    );

    // Check telemetry
    if (this.reversal) {
      const telemetryDomains = this.reversal.signatures.beacons;
      const manifestStr = JSON.stringify(manifest);
      checks.hasTelemetry = telemetryDomains.some(domain =>
        manifestStr.includes(domain)
      );
    }

    // Check update URL
    checks.hasUpdateUrl = !!manifest.update_url;

    // Calculate risk
    let riskScore = 0;
    if (checks.hasDangerousPermissions) riskScore += 3;
    if (checks.hasTelemetry) riskScore += 2;
    if (checks.hasWildcardHosts) riskScore += 3;
    if (checks.hasUpdateUrl) riskScore += 1;

    if (riskScore >= 5) checks.riskLevel = 'HIGH';
    else if (riskScore >= 3) checks.riskLevel = 'MEDIUM';
    else checks.riskLevel = 'LOW';

    return checks;
  },

  // Generate comprehensive security report
  generateSecurityReport(processResult) {
    const report = {
      timestamp: new Date().toISOString(),
      version: this.version,
      config: this.config,
      extensionName: processResult.originalData.manifest?.name || 'Unknown',
      success: processResult.success,
      reports: processResult.reports,
      timeline: processResult.timeline,
      summary: null
    };

    // Generate summary
    const summary = {
      validationScore: processResult.reports.validation?.score || 0,
      telemetryFound: processResult.reports.telemetry?.total || 0,
      telemetrySeverity: processResult.reports.telemetry?.severity || 'NONE',
      sandboxApplied: !!processResult.reports.sandbox,
      overallRisk: 'UNKNOWN'
    };

    // Calculate overall risk
    if (summary.validationScore < 50 || summary.telemetrySeverity === 'CRITICAL') {
      summary.overallRisk = 'HIGH';
    } else if (summary.validationScore < 75 || summary.telemetrySeverity === 'HIGH') {
      summary.overallRisk = 'MEDIUM';
    } else {
      summary.overallRisk = 'LOW';
    }

    report.summary = summary;

    return report;
  },

  // Get current security status
  getStatus() {
    return {
      initialized: this.initialized,
      config: this.config,
      systems: {
        fortress: this.fortress ? 'loaded' : 'unavailable',
        reversal: this.reversal ? 'loaded' : 'unavailable',
        sandbox: this.sandbox ? 'loaded' : 'unavailable'
      },
      version: this.version
    };
  },

  // Update configuration
  updateConfig(newConfig) {
    this.config = { ...this.config, ...newConfig };

    if (this.initialized && this.fortress && newConfig.posture) {
      this.fortress.loadSecurityProfile(newConfig.posture);
    }

    this._log('INFO', 'Configuration updated', this.config);
  },

  // Log security event
  _log(level, message, details = {}) {
    if (!this.config.logEvents) return;

    const timestamp = new Date().toISOString();
    const logEntry = `[SecurityCore][${timestamp}][${level}] ${message}`;

    if (Object.keys(details).length > 0) {
      console.log(logEntry, details);
    } else {
      console.log(logEntry);
    }
  }
};

// Browser-compatible export
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SecurityCore;
} else if (typeof window !== 'undefined') {
  window.SecurityCore = SecurityCore;
}

// Auto-initialize in browser context
if (typeof window !== 'undefined' && typeof browser !== 'undefined') {
  SecurityCore.initialize();
}
