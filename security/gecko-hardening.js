/**
 * Gecko Engine Hardening Layer
 * Firefox-specific security enhancements for ChromeXPIPorter
 * Defense-only implementation
 */

const GeckoHardening = {
  // Firefox-specific security preferences
  firefoxSecurityPreferences: {
    // Disable dangerous APIs
    'dom.webnotifications.enabled': false,
    'geo.enabled': false,
    'media.peerconnection.enabled': false,
    'privacy.resistFingerprinting': true,
    'privacy.trackingprotection.enabled': true,
    'network.http.referer.XOriginPolicy': 2,
    'network.http.referer.XOriginTrimmingPolicy': 2
  },

  // Hardened manifest transformations for Gecko
  hardenManifest(manifest) {
    const hardened = { ...manifest };

    // Add strict CSP
    hardened.content_security_policy = {
      extension_pages: "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none';"
    };

    // Remove update URLs (prevent phoning home)
    delete hardened.update_url;
    delete hardened.update;

    // Sanitize permissions - remove dangerous ones
    if (hardened.permissions) {
      hardened.permissions = this._sanitizePermissions(hardened.permissions);
    }

    // Sanitize host permissions
    if (hardened.host_permissions) {
      hardened.host_permissions = this._sanitizeHostPermissions(hardened.host_permissions);
    }

    // Remove optional permissions that could be abused
    if (hardened.optional_permissions) {
      hardened.optional_permissions = this._sanitizePermissions(hardened.optional_permissions);
    }

    // Add Firefox-specific security settings
    hardened.browser_specific_settings = {
      gecko: {
        id: hardened.browser_specific_settings?.gecko?.id || this._generateSecureId(manifest.name),
        strict_min_version: '109.0' // Modern Firefox for better security
      }
    };

    // Remove externally_connectable to prevent unauthorized access
    delete hardened.externally_connectable;

    // Add web-accessible resources restrictions
    if (hardened.web_accessible_resources) {
      hardened.web_accessible_resources = this._restrictWebAccessibleResources(
        hardened.web_accessible_resources
      );
    }

    return hardened;
  },

  // Sanitize permissions list
  _sanitizePermissions(permissions) {
    const blocked = [
      'debugger',
      'geolocation',
      'nativeMessaging',
      'proxy',
      'privacy'
    ];

    const sanitized = permissions.filter(perm => {
      // Block dangerous permissions
      if (blocked.includes(perm)) {
        console.warn(`[GeckoHardening] Blocked dangerous permission: ${perm}`);
        return false;
      }

      // Block <all_urls>
      if (perm === '<all_urls>') {
        console.warn('[GeckoHardening] Blocked <all_urls> permission');
        return false;
      }

      return true;
    });

    return sanitized;
  },

  // Sanitize host permissions
  _sanitizeHostPermissions(hostPermissions) {
    const sanitized = hostPermissions.filter(host => {
      // Block wildcard all sites
      if (host === '<all_urls>' || host === '*://*/*') {
        console.warn('[GeckoHardening] Blocked wildcard host permission');
        return false;
      }

      // Block file:// access
      if (host.startsWith('file://')) {
        console.warn('[GeckoHardening] Blocked file:// access');
        return false;
      }

      // Only allow https
      if (!host.startsWith('https://') && !host.startsWith('*://')) {
        console.warn(`[GeckoHardening] Blocked non-HTTPS host: ${host}`);
        return false;
      }

      return true;
    });

    return sanitized;
  },

  // Restrict web accessible resources
  _restrictWebAccessibleResources(resources) {
    // Convert to MV3 format if needed
    if (Array.isArray(resources)) {
      return [{
        resources: resources,
        matches: ['https://*/*'],
        use_dynamic_url: true
      }];
    }

    return resources.map(res => ({
      ...res,
      matches: res.matches?.filter(m => m.startsWith('https://')) || ['https://*/*'],
      use_dynamic_url: true
    }));
  },

  // Generate secure extension ID
  _generateSecureId(name) {
    const sanitized = name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    return `${sanitized}@hardened.crxinstaller`;
  },

  // Strip telemetry and tracking from extension code
  stripTelemetryFromCode(code) {
    if (!code || typeof code !== 'string') return code;

    // Patterns to remove/neutralize
    const telemetryPatterns = [
      // Google Analytics
      /ga\s*\([^)]*\)/g,
      /_gaq\.push\([^)]*\)/g,
      /gtag\s*\([^)]*\)/g,

      // Chrome webstore telemetry
      /chrome\.webstore\..*report/gi,
      /chrome\.google\.com\/webstore\/report/gi,

      // Generic analytics
      /\.send\s*\(\s*['"]pageview/gi,
      /\.send\s*\(\s*['"]event/gi,

      // Beacons
      /navigator\.sendBeacon\([^)]*\)/g,

      // Tracking pixels
      /new\s+Image\(\).*\.src\s*=/g
    ];

    let stripped = code;
    telemetryPatterns.forEach(pattern => {
      stripped = stripped.replace(pattern, '/* telemetry removed */');
    });

    return stripped;
  },

  // Remove telemetry URLs from manifest
  removeTelemetryUrls(manifest) {
    const cleaned = { ...manifest };

    const telemetryDomains = [
      'google-analytics.com',
      'googletagmanager.com',
      'doubleclick.net',
      'analytics.google.com',
      'stats.g.doubleclick.net'
    ];

    // Clean host_permissions
    if (cleaned.host_permissions) {
      cleaned.host_permissions = cleaned.host_permissions.filter(host => {
        return !telemetryDomains.some(domain => host.includes(domain));
      });
    }

    // Clean permissions
    if (cleaned.permissions) {
      cleaned.permissions = cleaned.permissions.filter(perm => {
        return !telemetryDomains.some(domain =>
          typeof perm === 'string' && perm.includes(domain)
        );
      });
    }

    // Clean content_scripts matches
    if (cleaned.content_scripts) {
      cleaned.content_scripts = cleaned.content_scripts.map(script => ({
        ...script,
        matches: script.matches?.filter(match =>
          !telemetryDomains.some(domain => match.includes(domain))
        )
      })).filter(script => script.matches?.length > 0);
    }

    return cleaned;
  },

  // Validate extension integrity before installation
  validateExtensionIntegrity(extensionData) {
    const validations = {
      hasManifest: false,
      manifestValid: false,
      noMaliciousPatterns: false,
      permissionsAcceptable: false,
      noTelemetry: false
    };

    try {
      // Check for manifest
      if (extensionData.manifest) {
        validations.hasManifest = true;

        // Validate manifest structure
        if (extensionData.manifest.name && extensionData.manifest.version) {
          validations.manifestValid = true;
        }

        // Check permissions
        const perms = [
          ...(extensionData.manifest.permissions || []),
          ...(extensionData.manifest.host_permissions || [])
        ];

        validations.permissionsAcceptable = !perms.some(p =>
          ['debugger', 'nativeMessaging', '<all_urls>'].includes(p)
        );

        // Check for telemetry in manifest
        const manifestStr = JSON.stringify(extensionData.manifest);
        validations.noTelemetry = !this._containsTelemetryDomains(manifestStr);
      }

      // Scan code for malicious patterns
      if (extensionData.code) {
        const dangerousPatterns = [
          /eval\s*\(/,
          /Function\s*\(/,
          /document\.write\s*\(/,
          /\.innerHTML\s*=/,
          /execCommand/
        ];

        const hasPattern = Object.values(extensionData.code).some(code =>
          dangerousPatterns.some(pattern => pattern.test(code))
        );

        validations.noMaliciousPatterns = !hasPattern;
      }

      // Overall validation
      const passed = Object.values(validations).every(v => v === true);

      return {
        valid: passed,
        validations,
        warnings: this._generateWarnings(validations)
      };

    } catch (error) {
      return {
        valid: false,
        error: error.message,
        validations
      };
    }
  },

  // Check for telemetry domains
  _containsTelemetryDomains(text) {
    const telemetryDomains = [
      'google-analytics',
      'googletagmanager',
      'doubleclick',
      'analytics.google.com'
    ];

    return telemetryDomains.some(domain => text.includes(domain));
  },

  // Generate warning messages
  _generateWarnings(validations) {
    const warnings = [];

    if (!validations.hasManifest) {
      warnings.push('No manifest found');
    }
    if (!validations.manifestValid) {
      warnings.push('Invalid manifest structure');
    }
    if (!validations.noMaliciousPatterns) {
      warnings.push('Potentially dangerous code patterns detected');
    }
    if (!validations.permissionsAcceptable) {
      warnings.push('Dangerous permissions requested');
    }
    if (!validations.noTelemetry) {
      warnings.push('Telemetry domains detected');
    }

    return warnings;
  },

  // Apply runtime security policies
  applyRuntimePolicies() {
    // Inject CSP meta tag if in HTML context
    if (typeof document !== 'undefined') {
      const meta = document.createElement('meta');
      meta.httpEquiv = 'Content-Security-Policy';
      meta.content = "default-src 'self'; script-src 'self'; object-src 'none'";
      document.head?.appendChild(meta);
    }
  },

  // Log security events
  logSecurityEvent(event, details) {
    const timestamp = new Date().toISOString();
    console.log(`[GeckoHardening][${timestamp}] ${event}:`, details);
  }
};

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = GeckoHardening;
}
