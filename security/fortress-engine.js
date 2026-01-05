/**
 * FORTRESS Security Engine
 * Original browser-agnostic security framework for ChromeXPIPorter
 * Zero-trust architecture - Defense only
 */

const FortressEngine = {
  version: '1.0.0',
  name: 'FORTRESS',

  // Security posture levels
  POSTURE: {
    PARANOID: 'paranoid',    // Maximum security, minimal trust
    HARDENED: 'hardened',    // Strict validation, defensive
    BALANCED: 'balanced',    // Reasonable security
    PERMISSIVE: 'permissive' // Minimal restrictions
  },

  currentPosture: 'hardened',

  // Core security rules - original zero-trust model
  securityRules: {
    // Network isolation rules
    network: {
      allowedProtocols: ['https:', 'wss:', 'data:', 'blob:'],
      blockedDomains: [
        'google-analytics.com',
        'googletagmanager.com',
        'doubleclick.net',
        'analytics.google.com',
        'stats.g.doubleclick.net',
        'crashreporter.google.com',
        'clientservices.googleapis.com'
      ],
      requireHttps: true,
      blockThirdPartyTracking: true
    },

    // Code execution rules
    execution: {
      blockDynamicEval: true,
      blockInlineScripts: true,
      blockUnsafeConstructors: ['Function', 'eval', 'setTimeout', 'setInterval'],
      requireCodeSignature: false, // Set true for paranoid mode
      isolateExtensionContext: true
    },

    // Permission model - capability-based security
    permissions: {
      blocked: [
        'debugger',
        'geolocation',
        'nativeMessaging',
        'proxy',
        'privacy',
        'system.cpu',
        'system.memory',
        'system.storage'
      ],
      requireApproval: [
        'cookies',
        'history',
        'webRequest',
        'webRequestBlocking',
        'clipboardWrite',
        'downloads'
      ],
      restricted: {
        '<all_urls>': 'Never allow wildcard host permissions',
        'file:///*': 'Block file system access'
      }
    },

    // Data flow rules
    dataFlow: {
      preventDataExfiltration: true,
      blockCrossOriginLeaks: true,
      sanitizeExternalInputs: true,
      encryptSensitiveStorage: false // Future: implement encryption
    }
  },

  // Initialize security engine
  initialize(posture = 'hardened') {
    this.currentPosture = posture;
    this.loadSecurityProfile(posture);
    this.setupDefenseMonitoring();
    console.log(`[FORTRESS] Initialized with ${posture} posture`);
  },

  // Load security profile based on posture
  loadSecurityProfile(posture) {
    switch(posture) {
      case this.POSTURE.PARANOID:
        this.securityRules.execution.requireCodeSignature = true;
        this.securityRules.dataFlow.encryptSensitiveStorage = true;
        this.securityRules.network.allowedProtocols = ['https:', 'wss:'];
        break;

      case this.POSTURE.HARDENED:
        // Default hardened rules
        break;

      case this.POSTURE.BALANCED:
        this.securityRules.execution.blockInlineScripts = false;
        break;

      case this.POSTURE.PERMISSIVE:
        this.securityRules.network.requireHttps = false;
        this.securityRules.execution.blockDynamicEval = false;
        break;
    }
  },

  // Validate extension against security rules
  validateExtension(extensionData) {
    const validation = {
      passed: true,
      score: 100,
      violations: [],
      warnings: [],
      timestamp: Date.now()
    };

    // Rule 1: Network validation
    const networkCheck = this._validateNetwork(extensionData);
    if (!networkCheck.passed) {
      validation.violations.push(...networkCheck.violations);
      validation.score -= networkCheck.penalty;
      validation.passed = false;
    }
    validation.warnings.push(...networkCheck.warnings);

    // Rule 2: Permissions validation
    const permCheck = this._validatePermissions(extensionData);
    if (!permCheck.passed) {
      validation.violations.push(...permCheck.violations);
      validation.score -= permCheck.penalty;
      validation.passed = false;
    }
    validation.warnings.push(...permCheck.warnings);

    // Rule 3: Code execution validation
    const execCheck = this._validateExecution(extensionData);
    if (!execCheck.passed) {
      validation.violations.push(...execCheck.violations);
      validation.score -= execCheck.penalty;
      validation.passed = false;
    }

    // Rule 4: Data flow validation
    const dataCheck = this._validateDataFlow(extensionData);
    validation.warnings.push(...dataCheck.warnings);

    validation.score = Math.max(0, validation.score);

    this._logValidation(validation);
    return validation;
  },

  // Validate network rules
  _validateNetwork(ext) {
    const result = { passed: true, violations: [], warnings: [], penalty: 0 };

    const allHosts = [
      ...(ext.manifest?.host_permissions || []),
      ...(ext.manifest?.optional_host_permissions || []),
      ...(ext.manifest?.permissions || []).filter(p => p.includes('://'))
    ];

    // Check for blocked domains
    allHosts.forEach(host => {
      this.securityRules.network.blockedDomains.forEach(blocked => {
        if (host.includes(blocked)) {
          result.violations.push(`Blocked telemetry domain: ${blocked}`);
          result.passed = false;
          result.penalty += 20;
        }
      });

      // Check HTTPS requirement
      if (this.securityRules.network.requireHttps &&
          host.startsWith('http://') &&
          !host.includes('localhost')) {
        result.warnings.push(`Non-HTTPS host detected: ${host}`);
      }

      // Check for wildcards
      if (host === '<all_urls>' || host === '*://*/*') {
        result.violations.push('Wildcard host permission not allowed');
        result.passed = false;
        result.penalty += 30;
      }
    });

    return result;
  },

  // Validate permissions
  _validatePermissions(ext) {
    const result = { passed: true, violations: [], warnings: [], penalty: 0 };

    const allPerms = [
      ...(ext.manifest?.permissions || []),
      ...(ext.manifest?.optional_permissions || [])
    ];

    // Check blocked permissions
    allPerms.forEach(perm => {
      if (this.securityRules.permissions.blocked.includes(perm)) {
        result.violations.push(`Blocked permission: ${perm}`);
        result.passed = false;
        result.penalty += 25;
      }

      if (this.securityRules.permissions.requireApproval.includes(perm)) {
        result.warnings.push(`Sensitive permission requires review: ${perm}`);
      }
    });

    return result;
  },

  // Validate code execution patterns
  _validateExecution(ext) {
    const result = { passed: true, violations: [], penalty: 0 };

    if (!ext.code) return result;

    Object.entries(ext.code).forEach(([filename, code]) => {
      if (typeof code !== 'string') return;

      // Check for dangerous patterns
      if (this.securityRules.execution.blockDynamicEval) {
        const dangerousPatterns = [
          { pattern: /\beval\s*\(/, name: 'eval()' },
          { pattern: /new\s+Function\s*\(/, name: 'Function constructor' },
          { pattern: /setTimeout\s*\(\s*["'`]/, name: 'String setTimeout' },
          { pattern: /setInterval\s*\(\s*["'`]/, name: 'String setInterval' }
        ];

        dangerousPatterns.forEach(({ pattern, name }) => {
          if (pattern.test(code)) {
            result.violations.push(`${filename}: Unsafe ${name} detected`);
            result.passed = false;
            result.penalty += 15;
          }
        });
      }

      // Check for inline scripts (innerHTML with script tags)
      if (this.securityRules.execution.blockInlineScripts) {
        if (/\.innerHTML\s*=.*<script/i.test(code)) {
          result.violations.push(`${filename}: Inline script injection via innerHTML`);
          result.passed = false;
          result.penalty += 20;
        }
      }
    });

    return result;
  },

  // Validate data flow patterns
  _validateDataFlow(ext) {
    const result = { warnings: [] };

    if (!ext.code) return result;

    Object.entries(ext.code).forEach(([filename, code]) => {
      if (typeof code !== 'string') return;

      // Check for potential data exfiltration
      const exfilPatterns = [
        /fetch\s*\(/g,
        /XMLHttpRequest/g,
        /\.postMessage\s*\(/g,
        /WebSocket\s*\(/g
      ];

      exfilPatterns.forEach(pattern => {
        const matches = code.match(pattern);
        if (matches && matches.length > 5) {
          result.warnings.push(
            `${filename}: High network activity detected (${matches.length} instances)`
          );
        }
      });
    });

    return result;
  },

  // Setup defense monitoring
  setupDefenseMonitoring() {
    this.monitoringEnabled = true;
    this.eventLog = [];
    this.threatCount = 0;
  },

  // Log security event
  logSecurityEvent(level, event, details) {
    const entry = {
      timestamp: Date.now(),
      level,
      event,
      details,
      posture: this.currentPosture
    };

    this.eventLog.push(entry);

    if (level === 'CRITICAL' || level === 'HIGH') {
      this.threatCount++;
    }

    console.log(`[FORTRESS][${level}] ${event}`, details);
  },

  // Log validation results
  _logValidation(validation) {
    const level = validation.passed ? 'INFO' : 'WARNING';
    this.logSecurityEvent(level, 'Extension Validation', {
      score: validation.score,
      violations: validation.violations.length,
      warnings: validation.warnings.length
    });
  },

  // Generate security report
  generateSecurityReport() {
    return {
      engine: this.name,
      version: this.version,
      posture: this.currentPosture,
      threatCount: this.threatCount,
      eventCount: this.eventLog.length,
      recentEvents: this.eventLog.slice(-10),
      timestamp: Date.now()
    };
  }
};

// Export
if (typeof module !== 'undefined' && module.exports) {
  module.exports = FortressEngine;
}
