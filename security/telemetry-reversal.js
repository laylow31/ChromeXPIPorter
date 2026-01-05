/**
 * REVERSAL - Telemetry Neutralization Engine
 * Original implementation for defensive telemetry blocking
 * Works across all browsers - vendor agnostic
 */

const TelemetryReversal = {
  version: '1.0.0',
  name: 'REVERSAL',

  // Telemetry signature database
  signatures: {
    // Network beacons
    beacons: [
      'google-analytics.com',
      'googletagmanager.com',
      'doubleclick.net',
      'analytics.google.com',
      'stats.g.doubleclick.net',
      'crashreporter.google.com',
      'clientservices.googleapis.com',
      'safebrowsing.googleapis.com',
      'accounts.google.com/o/oauth2',
      'www.googleapis.com/chromewebstore'
    ],

    // Code patterns (regex)
    codePatterns: [
      { id: 'GA_CLASSIC', pattern: /_gaq\.push/, severity: 'HIGH' },
      { id: 'GA_UNIVERSAL', pattern: /GoogleAnalyticsObject/, severity: 'HIGH' },
      { id: 'GTAG', pattern: /gtag\s*\(/, severity: 'HIGH' },
      { id: 'BEACON_API', pattern: /navigator\.sendBeacon/, severity: 'MEDIUM' },
      { id: 'TRACKING_PIXEL', pattern: /new\s+Image\(\).*\.src\s*=/, severity: 'MEDIUM' },
      { id: 'EXTERNAL_ANALYTICS', pattern: /analytics\.js|gtag\.js/, severity: 'HIGH' },
      { id: 'FINGERPRINTING', pattern: /canvas\.toDataURL|audioContext/, severity: 'MEDIUM' },
      { id: 'METRICS_API', pattern: /chrome\.metricsPrivate/, severity: 'HIGH' }
    ],

    // Manifest indicators
    manifestIndicators: [
      'update_url',
      'key',
      'differential_fingerprint'
    ]
  },

  // Scan for telemetry
  scanExtension(extensionData) {
    const findings = {
      total: 0,
      severity: 'NONE',
      manifest: [],
      network: [],
      code: [],
      timestamp: Date.now()
    };

    // Scan manifest
    if (extensionData.manifest) {
      findings.manifest = this._scanManifest(extensionData.manifest);
      findings.total += findings.manifest.length;
    }

    // Scan code files
    if (extensionData.code) {
      findings.code = this._scanCode(extensionData.code);
      findings.total += findings.code.length;
    }

    // Calculate severity
    findings.severity = this._calculateSeverity(findings);

    this._logScan(findings);
    return findings;
  },

  // Scan manifest for telemetry
  _scanManifest(manifest) {
    const found = [];

    // Check for beacon domains in permissions
    const allHosts = [
      ...(manifest.host_permissions || []),
      ...(manifest.optional_host_permissions || []),
      ...(manifest.permissions || []).filter(p => typeof p === 'string' && p.includes('://'))
    ];

    allHosts.forEach(host => {
      this.signatures.beacons.forEach(beacon => {
        if (host.includes(beacon)) {
          found.push({
            type: 'NETWORK_PERMISSION',
            location: 'manifest.json',
            beacon,
            severity: 'HIGH'
          });
        }
      });
    });

    // Check for telemetry indicators
    this.signatures.manifestIndicators.forEach(indicator => {
      if (manifest[indicator]) {
        found.push({
          type: 'MANIFEST_INDICATOR',
          location: 'manifest.json',
          indicator,
          value: manifest[indicator],
          severity: 'MEDIUM'
        });
      }
    });

    // Check content scripts for analytics domains
    if (manifest.content_scripts) {
      manifest.content_scripts.forEach((script, idx) => {
        script.matches?.forEach(match => {
          this.signatures.beacons.forEach(beacon => {
            if (match.includes(beacon)) {
              found.push({
                type: 'CONTENT_SCRIPT_MATCH',
                location: `manifest.json:content_scripts[${idx}]`,
                beacon,
                severity: 'HIGH'
              });
            }
          });
        });
      });
    }

    return found;
  },

  // Scan code for telemetry patterns
  _scanCode(codeFiles) {
    const found = [];

    Object.entries(codeFiles).forEach(([filename, content]) => {
      if (typeof content !== 'string') return;

      // Check for code patterns
      this.signatures.codePatterns.forEach(({ id, pattern, severity }) => {
        const matches = content.match(new RegExp(pattern, 'g'));
        if (matches) {
          found.push({
            type: 'CODE_PATTERN',
            location: filename,
            patternId: id,
            occurrences: matches.length,
            severity
          });
        }
      });

      // Check for beacon URLs in code
      this.signatures.beacons.forEach(beacon => {
        if (content.includes(beacon)) {
          found.push({
            type: 'HARDCODED_BEACON',
            location: filename,
            beacon,
            severity: 'HIGH'
          });
        }
      });
    });

    return found;
  },

  // Calculate overall severity
  _calculateSeverity(findings) {
    const highCount = [...findings.manifest, ...findings.code]
      .filter(f => f.severity === 'HIGH').length;
    const mediumCount = [...findings.manifest, ...findings.code]
      .filter(f => f.severity === 'MEDIUM').length;

    if (highCount >= 3) return 'CRITICAL';
    if (highCount >= 1) return 'HIGH';
    if (mediumCount >= 2) return 'MEDIUM';
    if (findings.total > 0) return 'LOW';
    return 'NONE';
  },

  // Neutralize telemetry in extension
  neutralizeExtension(extensionData) {
    const neutralized = {
      manifest: { ...extensionData.manifest },
      code: { ...extensionData.code },
      removed: []
    };

    // Neutralize manifest
    const manifestResult = this._neutralizeManifest(neutralized.manifest);
    neutralized.manifest = manifestResult.manifest;
    neutralized.removed.push(...manifestResult.removed);

    // Neutralize code
    const codeResult = this._neutralizeCode(neutralized.code);
    neutralized.code = codeResult.code;
    neutralized.removed.push(...codeResult.removed);

    this._logNeutralization(neutralized.removed);
    return neutralized;
  },

  // Neutralize manifest
  _neutralizeManifest(manifest) {
    const cleaned = { ...manifest };
    const removed = [];

    // Remove update URLs
    this.signatures.manifestIndicators.forEach(indicator => {
      if (cleaned[indicator]) {
        removed.push({ type: 'manifest', key: indicator, value: cleaned[indicator] });
        delete cleaned[indicator];
      }
    });

    // Clean permissions
    if (cleaned.permissions) {
      cleaned.permissions = cleaned.permissions.filter(perm => {
        const isBeacon = this.signatures.beacons.some(beacon =>
          typeof perm === 'string' && perm.includes(beacon)
        );
        if (isBeacon) {
          removed.push({ type: 'permission', value: perm });
          return false;
        }
        return true;
      });
    }

    // Clean host permissions
    ['host_permissions', 'optional_host_permissions'].forEach(key => {
      if (cleaned[key]) {
        cleaned[key] = cleaned[key].filter(host => {
          const isBeacon = this.signatures.beacons.some(beacon => host.includes(beacon));
          if (isBeacon) {
            removed.push({ type: key, value: host });
            return false;
          }
          return true;
        });
      }
    });

    // Clean content scripts
    if (cleaned.content_scripts) {
      cleaned.content_scripts = cleaned.content_scripts.map(script => ({
        ...script,
        matches: script.matches?.filter(match => {
          const isBeacon = this.signatures.beacons.some(beacon => match.includes(beacon));
          if (isBeacon) {
            removed.push({ type: 'content_script_match', value: match });
            return false;
          }
          return true;
        }) || []
      })).filter(script => script.matches.length > 0);
    }

    // Remove externally_connectable
    if (cleaned.externally_connectable) {
      removed.push({ type: 'externally_connectable', value: 'removed' });
      delete cleaned.externally_connectable;
    }

    return { manifest: cleaned, removed };
  },

  // Neutralize code
  _neutralizeCode(codeFiles) {
    const cleaned = {};
    const removed = [];

    Object.entries(codeFiles).forEach(([filename, content]) => {
      if (typeof content !== 'string') {
        cleaned[filename] = content;
        return;
      }

      let neutralizedCode = content;

      // Neutralize code patterns
      this.signatures.codePatterns.forEach(({ id, pattern }) => {
        const regex = new RegExp(pattern, 'g');
        const matches = neutralizedCode.match(regex);
        if (matches) {
          neutralizedCode = neutralizedCode.replace(regex, `/* [REVERSAL:${id}] */`);
          removed.push({
            type: 'code_pattern',
            file: filename,
            patternId: id,
            count: matches.length
          });
        }
      });

      // Remove analytics initialization blocks
      const analyticsBlocks = [
        // GA classic init
        /var\s+_gaq\s*=\s*_gaq\s*\|\|\s*\[\];[\s\S]*?_gaq\.push\([^)]*\);?/g,
        // GA universal init
        /\(function\(i,s,o,g,r,a,m\)[\s\S]*?GoogleAnalyticsObject[\s\S]*?\}\)\([^)]*\);?/g,
        // GTM init
        /\(function\(w,d,s,l,i\)[\s\S]*?gtm\.js[\s\S]*?\}\)\([^)]*\);?/g
      ];

      analyticsBlocks.forEach((pattern, idx) => {
        const matches = neutralizedCode.match(pattern);
        if (matches) {
          neutralizedCode = neutralizedCode.replace(pattern, `/* [REVERSAL:ANALYTICS_BLOCK_${idx}] */`);
          removed.push({
            type: 'analytics_block',
            file: filename,
            blockId: idx,
            count: matches.length
          });
        }
      });

      // Neutralize hardcoded beacon URLs
      this.signatures.beacons.forEach(beacon => {
        if (neutralizedCode.includes(beacon)) {
          const regex = new RegExp(
            `['"\`]https?://[^'"\`]*${beacon.replace(/\./g, '\\.')}[^'"\`]*['"\`]`,
            'g'
          );
          const matches = neutralizedCode.match(regex);
          if (matches) {
            neutralizedCode = neutralizedCode.replace(regex, '"about:blank" /* [REVERSAL:BEACON] */');
            removed.push({
              type: 'beacon_url',
              file: filename,
              beacon,
              count: matches.length
            });
          }
        }
      });

      cleaned[filename] = neutralizedCode;
    });

    return { code: cleaned, removed };
  },

  // Generate anti-telemetry runtime script
  generateRuntimeProtection() {
    return `
/**
 * REVERSAL Runtime Protection
 * Injected telemetry defense layer
 */
(function() {
  'use strict';

  const REVERSAL = {
    blocked: 0,
    beacons: ${JSON.stringify(this.signatures.beacons)}
  };

  // Intercept fetch
  const originalFetch = window.fetch;
  window.fetch = function(resource, init) {
    const url = typeof resource === 'string' ? resource : resource.url;

    if (REVERSAL.beacons.some(b => url.includes(b))) {
      REVERSAL.blocked++;
      console.debug('[REVERSAL] Blocked fetch:', url);
      return Promise.resolve(new Response('', { status: 200 }));
    }

    return originalFetch.apply(this, arguments);
  };

  // Intercept XMLHttpRequest
  const XHROpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    if (REVERSAL.beacons.some(b => url.includes(b))) {
      REVERSAL.blocked++;
      console.debug('[REVERSAL] Blocked XHR:', url);
      this._reversalBlocked = true;
    }
    return XHROpen.apply(this, arguments);
  };

  const XHRSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function() {
    if (this._reversalBlocked) {
      return;
    }
    return XHRSend.apply(this, arguments);
  };

  // Intercept sendBeacon
  const originalBeacon = navigator.sendBeacon;
  navigator.sendBeacon = function(url, data) {
    if (REVERSAL.beacons.some(b => url.includes(b))) {
      REVERSAL.blocked++;
      console.debug('[REVERSAL] Blocked beacon:', url);
      return true;
    }
    return originalBeacon.call(navigator, url, data);
  };

  // Neutralize analytics globals
  window.ga = window.ga || function() { REVERSAL.blocked++; };
  window.gtag = window.gtag || function() { REVERSAL.blocked++; };
  window._gaq = { push: function() { REVERSAL.blocked++; } };

  console.log('[REVERSAL] Runtime protection active');
})();
`;
  },

  // Log scan results
  _logScan(findings) {
    console.log(`[REVERSAL] Scan complete: ${findings.total} telemetry signatures found (${findings.severity})`);
  },

  // Log neutralization
  _logNeutralization(removed) {
    console.log(`[REVERSAL] Neutralized ${removed.length} telemetry components`);
  },

  // Generate telemetry report
  generateReport(scanFindings) {
    const summary = {
      engine: this.name,
      version: this.version,
      total: scanFindings.total,
      severity: scanFindings.severity,
      breakdown: {
        manifest: scanFindings.manifest.length,
        code: scanFindings.code.length
      },
      details: scanFindings,
      timestamp: scanFindings.timestamp
    };

    return summary;
  }
};

// Export
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TelemetryReversal;
}
