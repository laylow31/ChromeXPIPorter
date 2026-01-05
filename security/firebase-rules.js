/**
 * Firebase-Style Security Rules for ChromeXPIPorter
 * Defense-only implementation for extension hardening
 */

const FirebaseSecurityRules = {
  // Content Security Policy - Firebase-style strict validation
  contentSecurityPolicy: {
    "default-src": ["'self'"],
    "script-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "connect-src": [
      "'self'",
      "https://services.addons.mozilla.org",
      "https://addons.mozilla.org"
    ],
    "img-src": ["'self'", "data:", "https:"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    "upgrade-insecure-requests": true
  },

  // Validation rules for extension operations
  validateOperation(operation, context) {
    const rules = {
      install: {
        requireSource: true,
        allowedSources: ['chromewebstore.google.com', 'addons.mozilla.org'],
        requireUserAction: true,
        validateManifest: true
      },
      download: {
        requireHttps: true,
        allowedDomains: [
          'clients2.google.com',
          'clients2.googleusercontent.com',
          'services.addons.mozilla.org'
        ],
        blockTelemetry: true
      },
      execute: {
        requireSignature: false, // Firefox dev mode
        validatePermissions: true,
        blockDangerousAPIs: true
      }
    };

    return this._enforceRule(rules[operation], context);
  },

  // Enforce security rule
  _enforceRule(rule, context) {
    if (!rule) return { allowed: false, reason: 'Unknown operation' };

    const checks = [];

    if (rule.requireSource && !this._isValidSource(context.source, rule.allowedSources)) {
      return { allowed: false, reason: 'Invalid source domain' };
    }

    if (rule.requireHttps && !context.url?.startsWith('https://')) {
      return { allowed: false, reason: 'HTTPS required' };
    }

    if (rule.allowedDomains && !this._isDomainAllowed(context.url, rule.allowedDomains)) {
      return { allowed: false, reason: 'Domain not in allowlist' };
    }

    if (rule.blockTelemetry && this._containsTelemetry(context.data)) {
      return { allowed: false, reason: 'Telemetry detected and blocked' };
    }

    if (rule.validatePermissions && !this._validatePermissions(context.permissions)) {
      return { allowed: false, reason: 'Dangerous permissions detected' };
    }

    return { allowed: true };
  },

  // Source validation
  _isValidSource(source, allowedSources) {
    if (!source) return false;
    try {
      const url = new URL(source);
      return allowedSources.some(allowed => url.hostname.endsWith(allowed));
    } catch {
      return false;
    }
  },

  // Domain allowlist validation
  _isDomainAllowed(url, allowedDomains) {
    if (!url) return false;
    try {
      const urlObj = new URL(url);
      return allowedDomains.some(domain => urlObj.hostname === domain);
    } catch {
      return false;
    }
  },

  // Telemetry detection
  _containsTelemetry(data) {
    if (!data) return false;
    const telemetryPatterns = [
      /google-analytics/i,
      /googletagmanager/i,
      /doubleclick\.net/i,
      /analytics\.google\.com/i,
      /stats\.g\.doubleclick\.net/i,
      /www\.google-analytics\.com/i,
      /ssl\.google-analytics\.com/i,
      /chrome\.google\.com\/webstore\/report/i,
      /clients\d+\.google\.com\/tbproxy/i,
      /update_url.*chrome\.google\.com/i
    ];

    const dataStr = typeof data === 'string' ? data : JSON.stringify(data);
    return telemetryPatterns.some(pattern => pattern.test(dataStr));
  },

  // Dangerous permissions check
  _validatePermissions(permissions) {
    if (!permissions) return true;

    const dangerousPerms = [
      'debugger',
      'geolocation',
      'nativeMessaging',
      '<all_urls>',
      'proxy'
    ];

    const warned = [
      'cookies',
      'history',
      'webRequest',
      'webRequestBlocking'
    ];

    const hasBlocked = permissions.some(p => dangerousPerms.includes(p));
    const hasWarned = permissions.some(p => warned.includes(p));

    if (hasBlocked) {
      console.warn('[FirebaseSec] Blocked dangerous permission:', permissions);
      return false;
    }

    if (hasWarned) {
      console.warn('[FirebaseSec] Warning - sensitive permission detected:', permissions);
    }

    return true;
  },

  // Generate CSP header string
  getCSPHeader() {
    const directives = [];
    for (const [key, value] of Object.entries(this.contentSecurityPolicy)) {
      if (key === 'upgrade-insecure-requests') {
        if (value) directives.push('upgrade-insecure-requests');
      } else {
        directives.push(`${key} ${value.join(' ')}`);
      }
    }
    return directives.join('; ');
  },

  // Sanitize external input
  sanitizeInput(input, type = 'string') {
    if (type === 'url') {
      try {
        const url = new URL(input);
        // Only allow https and blob URLs
        if (!['https:', 'blob:'].includes(url.protocol)) {
          throw new Error('Invalid protocol');
        }
        return url.href;
      } catch {
        return null;
      }
    }

    if (type === 'string') {
      // Remove potential script injection
      return String(input)
        .replace(/[<>'"]/g, '')
        .substring(0, 1000); // Max length
    }

    if (type === 'extensionId') {
      // Validate extension ID format
      return /^[a-z]{32}$/.test(input) ? input : null;
    }

    return null;
  },

  // Log security events
  logSecurityEvent(event, details) {
    const timestamp = new Date().toISOString();
    console.log(`[FirebaseSec][${timestamp}] ${event}:`, details);
  }
};

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = FirebaseSecurityRules;
}
