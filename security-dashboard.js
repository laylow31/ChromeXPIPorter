/**
 * FORTRESS Security Dashboard
 * Real-time monitoring and control interface
 */

let stats = {
    processed: 0,
    telemetryBlocked: 0,
    warnings: 0,
    posture: 'hardened'
};

let events = [];

// Initialize dashboard
document.addEventListener('DOMContentLoaded', () => {
    loadStats();
    loadEvents();
    setupEventListeners();
    startMonitoring();
});

function loadStats() {
    // Load from browser storage
    if (typeof browser !== 'undefined' && browser.storage) {
        browser.storage.local.get(['securityStats']).then(result => {
            if (result.securityStats) {
                stats = result.securityStats;
                updateDisplay();
            }
        });
    }
}

function saveStats() {
    if (typeof browser !== 'undefined' && browser.storage) {
        browser.storage.local.set({ securityStats: stats });
    }
}

function loadEvents() {
    if (typeof browser !== 'undefined' && browser.storage) {
        browser.storage.local.get(['securityEvents']).then(result => {
            if (result.securityEvents) {
                events = result.securityEvents;
                renderEvents();
            }
        });
    }
}

function saveEvents() {
    if (typeof browser !== 'undefined' && browser.storage) {
        // Keep only last 50 events
        const recentEvents = events.slice(-50);
        browser.storage.local.set({ securityEvents: recentEvents });
    }
}

function updateDisplay() {
    document.getElementById('processedCount').textContent = stats.processed;
    document.getElementById('telemetryBlocked').textContent = stats.telemetryBlocked;
    document.getElementById('warningsCount').textContent = stats.warnings;
    document.getElementById('postureLevel').textContent = stats.posture.toUpperCase();
}

function addEvent(level, message) {
    const event = {
        level,
        message,
        timestamp: new Date().toISOString(),
        time: Date.now()
    };

    events.push(event);
    renderEvents();
    saveEvents();

    // Update warning count
    if (level === 'high' || level === 'medium') {
        stats.warnings++;
        saveStats();
        updateDisplay();
    }
}

function renderEvents() {
    const eventList = document.getElementById('eventList');
    eventList.innerHTML = '';

    const recentEvents = events.slice(-20).reverse();

    recentEvents.forEach(event => {
        const eventDiv = document.createElement('div');
        eventDiv.className = `event-item ${event.level}`;

        const timeDiv = document.createElement('div');
        timeDiv.className = 'event-time';
        timeDiv.textContent = formatTime(event.timestamp);

        const messageDiv = document.createElement('div');
        messageDiv.className = 'event-message';
        messageDiv.textContent = event.message;

        eventDiv.appendChild(timeDiv);
        eventDiv.appendChild(messageDiv);
        eventList.appendChild(eventDiv);
    });
}

function formatTime(isoString) {
    const date = new Date(isoString);
    return date.toLocaleTimeString() + ' - ' + date.toLocaleDateString();
}

function setupEventListeners() {
    document.getElementById('applyPosture').addEventListener('click', () => {
        const newPosture = document.getElementById('posture').value;
        stats.posture = newPosture;
        saveStats();
        updateDisplay();

        addEvent('low', `Security posture changed to ${newPosture.toUpperCase()}`);

        // Notify background script
        if (typeof browser !== 'undefined' && browser.runtime) {
            browser.runtime.sendMessage({
                type: 'updatePosture',
                posture: newPosture
            });
        }
    });

    document.getElementById('clearEvents').addEventListener('click', () => {
        events = [];
        saveEvents();
        renderEvents();
        addEvent('low', 'Event log cleared');
    });
}

function startMonitoring() {
    // Listen for messages from background script
    if (typeof browser !== 'undefined' && browser.runtime) {
        browser.runtime.onMessage.addListener((message) => {
            if (message.type === 'securityEvent') {
                addEvent(message.level || 'low', message.message);
            }

            if (message.type === 'telemetryBlocked') {
                stats.telemetryBlocked += message.count || 1;
                saveStats();
                updateDisplay();
            }

            if (message.type === 'extensionProcessed') {
                stats.processed++;
                saveStats();
                updateDisplay();
            }
        });
    }

    // Simulate updates for demo
    setInterval(() => {
        updateDisplay();
    }, 1000);
}

// Export for testing
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        addEvent,
        stats
    };
}
