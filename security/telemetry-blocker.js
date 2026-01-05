/**
 * Chrome Telemetry Blocker & Reversal
 * Defense-only implementation to strip tracking and telemetry from Chrome extensions
 */

const TelemetryBlocker = {
  // Known Chrome telemetry and tracking endpoints
  telemetryEndpoints: [
    // Google Analytics
    'google-analytics.com',
    'ssl.google-analytics.com',
    'www.google-analytics.com',

    // Google Tag Manager
    'googletagmanager.com',
    'www.googletagmanager.com',

    // DoubleClick (Google Ad tracking)
    'doubleclick.net',
    'stats.g.doubleclick.net',
    'ad.doubleclick.net',

    // Chrome-specific telemetry
    'clients2.google.com/tbproxy',
    'chrome.google.com/webstore/report',
    'clients4.google.com/chrome-sync',

    // Generic tracking
    'analytics.google.com',
    'crash.google.com',
    'clientservices.googleapis.com/chrome-variations',

    // Metrics collection
    'play.google.com/log',
    'safebrowsing.googleapis.com'
  ],

  // Telemetry API patterns to neutralize
  telemetryAPIs: {
    // Chrome-specific telemetry APIs
    'chrome.metricsPrivate': 'blocked',
    'chrome.crash': 'blocked',
    'chrome.webstorePrivate': 'blocked',

    // Analytics functions
    'ga': 'noop',
    '_gaq': 'noop',
    'gtag': 'noop',
    'GoogleAnalyticsObject': 'noop',

    // Beacon API
    'navigator.sendBeacon': 'noop',

    // Tracking pixels
    'Image': 'monitored'
  },

  // Block telemetry in manifest
  cleanManifest(manifest) {
    const cleaned = { ...manifest };

    // Remove update_url (prevents Chrome Web Store reporting)
    delete cleaned.update_url;

    // Remove Chrome Web Store keys
    delete cleaned.key;
    delete cleaned.differential_fingerprint;

    // Clean permissions
    if (cleaned.permissions) {
      cleaned.permissions = cleaned.permissions.filter(perm => {
        // Block telemetry-related permissions
        if (perm === 'metricsPrivate' || perm === 'crash') {
          console.log(`[TelemetryBlocker] Removed telemetry permission: ${perm}`);
          return false;
        }
        return true;
      });
    }

    // Clean host_permissions - remove telemetry domains
    if (cleaned.host_permissions) {
      cleaned.host_permissions = cleaned.host_permissions.filter(host => {
        const isTelemetry = this.telemetryEndpoints.some(endpoint =>
          host.includes(endpoint)
        );

        if (isTelemetry) {
          console.log(`[TelemetryBlocker] Removed telemetry host: ${host}`);
          return false;
        }
        return true;
      });
    }

    // Clean optional_host_permissions
    if (cleaned.optional_host_permissions) {
      cleaned.optional_host_permissions = cleaned.optional_host_permissions.filter(host => {
        const isTelemetry = this.telemetryEndpoints.some(endpoint =>
          host.includes(endpoint)
        );

        if (isTelemetry) {
          console.log(`[TelemetryBlocker] Removed optional telemetry host: ${host}`);
          return false;
        }
        return true;
      });
    }

    // Remove telemetry from content_scripts
    if (cleaned.content_scripts) {
      cleaned.content_scripts = cleaned.content_scripts.map(script => {
        const cleanedMatches = script.matches?.filter(match => {
          const isTelemetry = this.telemetryEndpoints.some(endpoint =>
            match.includes(endpoint)
          );

          if (isTelemetry) {
            console.log(`[TelemetryBlocker] Removed telemetry content script match: ${match}`);
            return false;
          }
          return true;
        }) || [];

        return { ...script, matches: cleanedMatches };
      }).filter(script => script.matches.length > 0);
    }

    // Remove externally_connectable to prevent external tracking
    if (cleaned.externally_connectable) {
      console.log('[TelemetryBlocker] Removed externally_connectable to prevent tracking');
      delete cleaned.externally_connectable;
    }

    return cleaned;
  },

  // Strip telemetry from JavaScript code
  stripTelemetryCode(code, filename = 'unknown') {
    if (!code || typeof code !== 'string') return code;

    let strippedCode = code;
    const removals = [];

    // Remove Google Analytics initialization
    const gaPatterns = [
      {
        name: 'GA Classic',
        pattern: /var\s+_gaq\s*=\s*_gaq\s*\|\|\s*\[\];[\s\S]*?_gaq\.push\([^)]*\);/g
      },
      {
        name: 'GA Universal',
        pattern: /\(function\(i,s,o,g,r,a,m\)[\s\S]*?GoogleAnalyticsObject[\s\S]*?\}\)\([^)]*\);/g
      },
      {
        name: 'GA gtag',
        pattern: /gtag\s*\(\s*['"]config['"],\s*['"][^'"]+['"]/g
      },
      {
        name: 'GA function calls',
        pattern: /ga\s*\(\s*['"](?:send|create|set|require)['"]/g
      }
    ];

    gaPatterns.forEach(({ name, pattern }) => {
      if (pattern.test(strippedCode)) {
        strippedCode = strippedCode.replace(pattern, '/* [REMOVED] ' + name + ' */');
        removals.push(name);
      }
    });

    // Remove tracking event calls
    const trackingPatterns = [
      {
        name: 'sendBeacon',
        pattern: /navigator\.sendBeacon\s*\([^)]*\)/g
      },
      {
        name: 'Analytics events',
        pattern: /(?:ga|gtag|_gaq)\s*\.\s*(?:push|send)\s*\([^)]*\)/g
      },
      {
        name: 'Tracking pixels',
        pattern: /new\s+Image\(\)\s*;\s*\w+\.src\s*=\s*['"][^'"]*(?:google-analytics|doubleclick|analytics)[^'"]*['"]/g
      },
      {
        name: 'Chrome metrics',
        pattern: /chrome\.metricsPrivate\.\w+\([^)]*\)/g
      }
    ];

    trackingPatterns.forEach(({ name, pattern }) => {
      if (pattern.test(strippedCode)) {
        strippedCode = strippedCode.replace(pattern, '/* [BLOCKED] ' + name + ' */');
        removals.push(name);
      }
    });

    // Remove external script loading for analytics
    const scriptLoadPatterns = [
      {
        name: 'External analytics scripts',
        pattern: /(?:document\.createElement\(['"]script['"]\)[\s\S]*?\.src\s*=\s*['"][^'"]*(?:google-analytics|googletagmanager|doubleclick)[^'"]*['"][\s\S]*?appendChild)/g
      }
    ];

    scriptLoadPatterns.forEach(({ name, pattern }) => {
      if (pattern.test(strippedCode)) {
        strippedCode = strippedCode.replace(pattern, '/* [BLOCKED] ' + name + ' */');
        removals.push(name);
      }
    });

    // Neutralize telemetry object initialization
    const objectPatterns = [
      {
        name: 'GA object',
        pattern: /window\.GoogleAnalyticsObject\s*=\s*['"]ga['"]/g
      },
      {
        name: '_gaq array',
        pattern: /var\s+_gaq\s*=\s*\[\]/g
      }
    ];

    objectPatterns.forEach(({ name, pattern }) => {
      if (pattern.test(strippedCode)) {
        strippedCode = strippedCode.replace(pattern, '/* [NEUTRALIZED] ' + name + ' */');
        removals.push(name);
      }
    });

    if (removals.length > 0) {
      console.log(`[TelemetryBlocker] Stripped from ${filename}:`, removals.join(', '));
    }

    return strippedCode;
  },

  // Generate anti-telemetry injection script
  generateAntiTelemetryScript() {
    return `
/**
 * Anti-Telemetry Defense Layer
 * Injected by ChromeXPIPorter Security Hardening
 */
(function() {
  'use strict';

  // Neutralize Google Analytics
  window.ga = window.ga || function() {
    console.debug('[Anti-Telemetry] Blocked GA call');
  };
  window.ga.q = [];
  window.ga.l = Date.now();

  // Neutralize GTM
  window.gtag = window.gtag || function() {
    console.debug('[Anti-Telemetry] Blocked gtag call');
  };

  // Neutralize _gaq
  window._gaq = window._gaq || [];
  window._gaq.push = function() {
    console.debug('[Anti-Telemetry] Blocked _gaq.push');
    return 0;
  };

  // Override sendBeacon
  const originalSendBeacon = navigator.sendBeacon;
  navigator.sendBeacon = function(url, data) {
    const telemetryDomains = [
      'google-analytics.com',
      'googletagmanager.com',
      'doubleclick.net',
      'analytics.google.com'
    ];

    const isTelemetry = telemetryDomains.some(domain => url.includes(domain));

    if (isTelemetry) {
      console.debug('[Anti-Telemetry] Blocked sendBeacon to:', url);
      return true; // Pretend it succeeded
    }

    return originalSendBeacon.call(navigator, url, data);
  };

  // Block Chrome metrics API (if present)
  if (typeof chrome !== 'undefined' && chrome.metricsPrivate) {
    chrome.metricsPrivate = new Proxy({}, {
      get: function() {
        console.debug('[Anti-Telemetry] Blocked chrome.metricsPrivate call');
        return function() {};
      }
    });
  }

  // Monitor Image creation for tracking pixels
  const OriginalImage = window.Image;
  window.Image = function() {
    const img = new OriginalImage();
    const originalSrcSetter = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src').set;

    Object.defineProperty(img, 'src', {
      set: function(value) {
        const telemetryDomains = [
          'google-analytics.com',
          'doubleclick.net',
          'analytics.google.com'
        ];

        const isTelemetry = telemetryDomains.some(domain => value.includes(domain));

        if (isTelemetry) {
          console.debug('[Anti-Telemetry] Blocked tracking pixel:', value);
          return;
        }

        originalSrcSetter.call(this, value);
      },
      get: function() {
        return Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src').get.call(this);
      }
    });

    return img;
  };

  console.log('[Anti-Telemetry] Defense layer initialized');
})();
`;
  },

  // Check if URL is telemetry endpoint
  isTelemetryUrl(url) {
    try {
      const urlObj = new URL(url);
      return this.telemetryEndpoints.some(endpoint =>
        urlObj.hostname.includes(endpoint) || urlObj.href.includes(endpoint)
      );
    } catch {
      return false;
    }
  },

  // Block telemetry network requests
  blockTelemetryRequest(url) {
    if (this.isTelemetryUrl(url)) {
      console.log('[TelemetryBlocker] Blocked telemetry request:', url);
      return true;
    }
    return false;
  },

  // Scan entire extension for telemetry
  scanExtensionForTelemetry(files) {
    const findings = {
      manifest: [],
      scripts: [],
      total: 0
    };

    // Scan manifest
    if (files.manifest) {
      const manifestStr = JSON.stringify(files.manifest);
      this.telemetryEndpoints.forEach(endpoint => {
        if (manifestStr.includes(endpoint)) {
          findings.manifest.push(endpoint);
          findings.total++;
        }
      });
    }

    // Scan JavaScript files
    Object.entries(files).forEach(([filename, content]) => {
      if (typeof content === 'string' && filename.endsWith('.js')) {
        this.telemetryEndpoints.forEach(endpoint => {
          if (content.includes(endpoint)) {
            findings.scripts.push({ file: filename, endpoint });
            findings.total++;
          }
        });
      }
    });

    return findings;
  },

  // Generate telemetry report
  generateTelemetryReport(findings) {
    if (findings.total === 0) {
      return '✓ No telemetry detected';
    }

    let report = `⚠ Telemetry detected (${findings.total} instances):\n\n`;

    if (findings.manifest.length > 0) {
      report += `Manifest:\n`;
      findings.manifest.forEach(endpoint => {
        report += `  - ${endpoint}\n`;
      });
    }

    if (findings.scripts.length > 0) {
      report += `\nScript files:\n`;
      findings.scripts.forEach(({ file, endpoint }) => {
        report += `  - ${file}: ${endpoint}\n`;
      });
    }

    return report;
  }
};

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TelemetryBlocker;
}
