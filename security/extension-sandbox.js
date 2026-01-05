/**
 * SANDBOX - Extension Isolation System
 * Original browser-agnostic sandboxing for enhanced security
 * Defense-only implementation
 */

const ExtensionSandbox = {
  version: '1.0.0',
  name: 'SANDBOX',

  // Sandbox policies
  policies: {
    // Execution isolation
    isolation: {
      separateContext: true,
      restrictDOM: true,
      limitAPIs: true,
      blockCrossExtension: true
    },

    // Resource limits
    limits: {
      maxMemory: 100 * 1024 * 1024, // 100MB
      maxScriptSize: 5 * 1024 * 1024, // 5MB per script
      maxManifestSize: 100 * 1024, // 100KB
      maxNetworkRequests: 1000, // Per minute
      maxStorageSize: 10 * 1024 * 1024 // 10MB
    },

    // Content Security Policy
    csp: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: true
    }
  },

  // Create sandboxed manifest
  sandboxManifest(manifest) {
    const sandboxed = { ...manifest };

    // Apply CSP
    sandboxed.content_security_policy = this._generateCSP();

    // Isolate extension ID
    if (!sandboxed.browser_specific_settings) {
      sandboxed.browser_specific_settings = {};
    }

    const originalName = manifest.name || 'unknown';
    const uniqueId = this._generateIsolatedId(originalName);

    sandboxed.browser_specific_settings.gecko = {
      id: uniqueId,
      strict_min_version: '115.0' // Modern browser requirement
    };

    // Add sandbox indicator to name
    sandboxed.name = `[SANDBOXED] ${originalName}`;
    sandboxed.description = (manifest.description || '') +
      ' | Secured by ChromeXPIPorter SANDBOX';

    // Restrict permissions to allowed set
    sandboxed.permissions = this._sanitizePermissions(manifest.permissions || []);
    sandboxed.host_permissions = this._sanitizeHostPermissions(manifest.host_permissions || []);
    sandboxed.optional_permissions = this._sanitizePermissions(manifest.optional_permissions || []);

    // Remove dangerous keys
    delete sandboxed.externally_connectable;
    delete sandboxed.update_url;
    delete sandboxed.key;

    // Add web accessible resources protection
    if (sandboxed.web_accessible_resources) {
      sandboxed.web_accessible_resources = this._protectWebResources(
        sandboxed.web_accessible_resources
      );
    }

    return sandboxed;
  },

  // Generate Content Security Policy
  _generateCSP() {
    const directives = [];

    for (const [key, values] of Object.entries(this.policies.csp)) {
      if (key === 'upgradeInsecureRequests') {
        if (values) directives.push('upgrade-insecure-requests');
      } else {
        const directive = key.replace(/([A-Z])/g, '-$1').toLowerCase();
        directives.push(`${directive} ${values.join(' ')}`);
      }
    }

    return {
      extension_pages: directives.join('; ')
    };
  },

  // Generate isolated extension ID
  _generateIsolatedId(name) {
    const sanitized = name
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .substring(0, 20);

    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 7);

    return `${sanitized}.${timestamp}${random}@sandboxed.crxporter`;
  },

  // Sanitize permissions
  _sanitizePermissions(permissions) {
    const blacklist = [
      'debugger',
      'geolocation',
      'nativeMessaging',
      'proxy',
      'privacy',
      'system.cpu',
      'system.memory',
      'system.storage',
      'experimental'
    ];

    return permissions.filter(perm => {
      if (blacklist.includes(perm)) {
        console.warn(`[SANDBOX] Blocked permission: ${perm}`);
        return false;
      }
      return true;
    });
  },

  // Sanitize host permissions
  _sanitizeHostPermissions(hosts) {
    return hosts.filter(host => {
      // Block wildcard all
      if (host === '<all_urls>' || host === '*://*/*') {
        console.warn('[SANDBOX] Blocked wildcard host permission');
        return false;
      }

      // Block file access
      if (host.startsWith('file:')) {
        console.warn('[SANDBOX] Blocked file:// access');
        return false;
      }

      // Require HTTPS for specific hosts
      if (host.startsWith('http://') && !host.includes('localhost')) {
        console.warn(`[SANDBOX] Blocked non-HTTPS host: ${host}`);
        return false;
      }

      return true;
    });
  },

  // Protect web accessible resources
  _protectWebResources(resources) {
    // Convert to array format if needed
    if (!Array.isArray(resources)) return resources;

    return [{
      resources: resources,
      matches: ['https://*/*'],
      use_dynamic_url: true,
      extension_ids: [] // No external extensions
    }];
  },

  // Validate extension size limits
  validateSizeLimits(extensionData) {
    const validation = {
      passed: true,
      violations: []
    };

    // Check manifest size
    const manifestSize = JSON.stringify(extensionData.manifest).length;
    if (manifestSize > this.policies.limits.maxManifestSize) {
      validation.passed = false;
      validation.violations.push(
        `Manifest exceeds size limit: ${manifestSize} > ${this.policies.limits.maxManifestSize}`
      );
    }

    // Check script sizes
    if (extensionData.code) {
      Object.entries(extensionData.code).forEach(([filename, content]) => {
        if (typeof content === 'string') {
          const size = content.length;
          if (size > this.policies.limits.maxScriptSize) {
            validation.passed = false;
            validation.violations.push(
              `${filename} exceeds size limit: ${size} > ${this.policies.limits.maxScriptSize}`
            );
          }
        }
      });
    }

    return validation;
  },

  // Generate runtime sandbox wrapper
  generateRuntimeWrapper(scriptContent, scriptName) {
    return `
/**
 * SANDBOX Runtime Wrapper
 * Isolates: ${scriptName}
 */
(function() {
  'use strict';

  // Create isolated scope
  const SANDBOX = {
    violations: 0,
    allowed: true,
    scriptName: '${scriptName}'
  };

  // Monitor dangerous globals
  const dangerousGlobals = ['eval', 'Function'];
  dangerousGlobals.forEach(name => {
    try {
      const original = window[name];
      window[name] = function() {
        SANDBOX.violations++;
        console.warn(\`[SANDBOX] Blocked \${name} in \${SANDBOX.scriptName}\`);
        throw new Error('Operation blocked by SANDBOX');
      };
    } catch (e) {
      // Some browsers prevent overriding
    }
  });

  // Execute sandboxed code
  try {
    ${scriptContent}
  } catch (error) {
    console.error(\`[SANDBOX] Error in \${SANDBOX.scriptName}:\`, error);
  }

  // Report violations
  if (SANDBOX.violations > 0) {
    console.warn(\`[SANDBOX] \${SANDBOX.violations} violations in \${SANDBOX.scriptName}\`);
  }
})();
`;
  },

  // Apply runtime monitoring
  applyRuntimeMonitoring() {
    return `
/**
 * SANDBOX Runtime Monitor
 * Active protection layer
 */
(function() {
  'use strict';

  const monitor = {
    networkRequests: 0,
    storageWrites: 0,
    lastMinute: Date.now()
  };

  // Monitor network requests
  const originalFetch = window.fetch;
  window.fetch = function() {
    monitor.networkRequests++;

    // Check rate limit
    const now = Date.now();
    if (now - monitor.lastMinute > 60000) {
      monitor.networkRequests = 1;
      monitor.lastMinute = now;
    }

    if (monitor.networkRequests > ${this.policies.limits.maxNetworkRequests}) {
      console.error('[SANDBOX] Network request rate limit exceeded');
      return Promise.reject(new Error('Rate limit exceeded'));
    }

    return originalFetch.apply(this, arguments);
  };

  // Monitor storage
  if (typeof browser !== 'undefined' && browser.storage) {
    const originalSet = browser.storage.local.set;
    browser.storage.local.set = function(items) {
      monitor.storageWrites++;

      const size = JSON.stringify(items).length;
      if (size > ${this.policies.limits.maxStorageSize}) {
        console.error('[SANDBOX] Storage size limit exceeded');
        return Promise.reject(new Error('Storage limit exceeded'));
      }

      return originalSet.apply(this, arguments);
    };
  }

  console.log('[SANDBOX] Runtime monitoring active');
})();
`;
  },

  // Log sandbox event
  logEvent(level, event, details) {
    const timestamp = new Date().toISOString();
    console.log(`[SANDBOX][${timestamp}][${level}] ${event}:`, details);
  }
};

// Export
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ExtensionSandbox;
}
