const slider = document.getElementById('timeline-slider');
const sliderBar = document.getElementById('slider-bar');
const timelineTrack = document.getElementById('timeline-track');
const sliderLabel = document.getElementById('slider-label');
const eventTitle = document.getElementById('event-title');
const eventSubtitle = document.getElementById('event-subtitle');
const eventDate = document.getElementById('event-date');
const eventDescription = document.getElementById('event-description');
const mapMenuButton = document.getElementById('map-menu-button');
const mapMenuText = document.getElementById('map-menu-text');
const mapMenuPopup = document.getElementById('map-menu-popup');
const languageSwitch = document.getElementById('language-switch');
const languageToggle = document.getElementById('language-toggle');
const overviewButton = document.getElementById('overview-button');
const contactButton = document.getElementById('contact-button');
const neutralColor = '#808080';
const worldZoomInset = 0.35;
let defaultMapView = {
    center: [20, 0],
    zoom: 2
};

const ticksContainer = document.createElement('div');
ticksContainer.className = 'slider-ticks';
timelineTrack.appendChild(ticksContainer);

const popupContainer = document.createElement('div');
popupContainer.className = 'slider-popups';
timelineTrack.appendChild(popupContainer);

const map = L.map('map', {
    zoomControl: true,
    worldCopyJump: false,
    maxBoundsViscosity: 1.0
}).setView([20, 0], 2);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    noWrap: true,
    bounds: [[-90, -180], [90, 180]]
}).addTo(map);

let appData = null;
let geoJsonLayer = null;
let currentLanguage = getStoredLanguage();
let panelMode = 'event';
let labelMarkers = [];
let countryFeatureMeta = new Map();
let automaticCountryNames = new Map();
let labelPathSequence = 0;

const regionNameLookup = typeof Intl.DisplayNames === 'function'
    ? buildRegionNameLookup()
    : new Map();
const regionNameAliases = new Map([
    ['united states of america', 'US'],
    ['usa', 'US'],
    ['uk ireland', 'GB'],
    ['united kingdom of great britain and ireland', 'GB'],
    ['great britain', 'GB'],
    ['german south west africa', 'NA'],
    ['rattanakosin kingdom', 'TH'],
    ['malaya', 'MY'],
    ['abyssinia', 'ET'],
    ['gambia the', 'GM'],
    ['portuguese guinea', 'GW'],
    ['netherlands indies', 'ID'],
    ['persia', 'IR'],
    ['ceylon', 'LK'],
    ['swaziland', 'SZ'],
    ['spanish morocco', 'MA'],
    ['rio de oro', 'EH'],
    ['togoland', 'TG'],
    ['kamerun', 'CM'],
    ['german e africa tanganyika', 'TZ'],
    ['madagascar france', 'MG'],
    ['belgian congo', 'CD'],
    ['manchu empire', 'CN'],
    ['arabia nejd', 'SA'],
    ['xinjiang', 'CN'],
    ['tibet', 'CN'],
    ['korea', 'KR']
]);

function getStoredLanguage() {
    return localStorage.getItem('ww1-language') || document.documentElement.lang || 'en';
}

function parseDate(dateString) {
    return new Date(`${dateString}T00:00:00`);
}

function getSupportedLanguage(languageCode) {
    if (!appData) {
        return languageCode || 'en';
    }

    return appData.languages[languageCode] ? languageCode : 'en';
}

function getLocale(languageCode) {
    return languageCode === 'ro' ? 'ro-RO' : 'en-GB';
}

function getLocalizedText(textByLanguage, languageCode) {
    return textByLanguage[languageCode] || textByLanguage.en || Object.values(textByLanguage)[0] || '';
}

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

function escapeHtml(value) {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function normalizeLookupKey(value) {
    return value
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .replace(/&/g, ' and ')
        .replace(/\+/g, ' and ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function buildRegionNameLookup() {
    const displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
    const lookup = new Map();
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    for (const firstLetter of letters) {
        for (const secondLetter of letters) {
            const regionCode = `${firstLetter}${secondLetter}`;
            let regionName = null;

            try {
                regionName = displayNames.of(regionCode);
            } catch (error) {
                regionName = null;
            }

            if (!regionName || regionName === regionCode) {
                continue;
            }

            lookup.set(normalizeLookupKey(regionName), regionCode);
        }
    }

    return lookup;
}

function resolveRegionCode(countryName, featureMeta = {}) {
    const candidates = [countryName, featureMeta.ABBREVN, featureMeta.SUBJECTO, featureMeta.PARTOF]
        .filter(Boolean);

    for (const candidate of candidates) {
        const normalizedCandidate = normalizeLookupKey(candidate);

        if (regionNameAliases.has(normalizedCandidate)) {
            return regionNameAliases.get(normalizedCandidate);
        }

        if (regionNameLookup.has(normalizedCandidate)) {
            return regionNameLookup.get(normalizedCandidate);
        }
    }

    return null;
}

function registerCountryMetadata(worldData) {
    countryFeatureMeta = new Map(
        worldData.features.map((feature) => [feature.properties.NAME, feature.properties])
    );

    if (typeof Intl.DisplayNames !== 'function') {
        automaticCountryNames = new Map();
        return;
    }

    const englishDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
    const romanianDisplayNames = new Intl.DisplayNames(['ro'], { type: 'region' });

    automaticCountryNames = new Map();

    countryFeatureMeta.forEach((featureMeta, countryName) => {
        const regionCode = resolveRegionCode(countryName, featureMeta);

        if (!regionCode) {
            return;
        }

        automaticCountryNames.set(countryName, {
            en: englishDisplayNames.of(regionCode),
            ro: romanianDisplayNames.of(regionCode)
        });
    });
}

function setMenuOpen(isOpen) {
    mapMenuPopup.hidden = !isOpen;
    mapMenuButton.setAttribute('aria-expanded', String(isOpen));
}

function syncLanguageSwitch() {
    languageToggle.checked = currentLanguage === 'ro';
}

function isMembershipActive(membership, currentDate) {
    const fromDate = parseDate(membership.from);
    const untilDate = membership.until ? parseDate(membership.until) : null;

    if (currentDate < fromDate) {
        return false;
    }

    return !untilDate || currentDate <= untilDate;
}

function getAllianceForCountry(countryName, currentDate) {
    for (const alliance of Object.values(appData.alliances)) {
        const activeMembership = alliance.memberships.find((membership) => {
            return membership.country === countryName && isMembershipActive(membership, currentDate);
        });

        if (activeMembership) {
            return alliance;
        }
    }

    return null;
}

function getCountryStyle(countryName, currentDate) {
    const alliance = getAllianceForCountry(countryName, currentDate);

    return {
        color: '#000000',
        weight: 1,
        fillColor: alliance ? alliance.color : neutralColor,
        fillOpacity: 0.5
    };
}

function getAllianceLabel(countryName, currentDate, languageCode) {
    const alliance = getAllianceForCountry(countryName, currentDate);

    if (!alliance) {
        return appData.languages[languageCode].ui.neutral;
    }

    return getLocalizedText(alliance.name, languageCode);
}

function getActiveEvent(currentTime) {
    let activeEvent = appData.events[0];

    for (const event of appData.events) {
        if (event.timestamp <= currentTime) {
            activeEvent = event;
        }
    }

    return activeEvent;
}

function clearEventPopup() {
    const popup = popupContainer.querySelector('.event-popup');
    if (popup) {
        popup.remove();
    }
}

function setPanelMode(mode) {
    panelMode = mode;
    clearEventPopup();
    renderPanelContent();
}

function renderPanelContent() {
    if (!appData) {
        return;
    }

    const languageConfig = appData.languages[currentLanguage];
    const currentTime = Number.parseInt(slider.value, 10);
    const currentDate = new Date(currentTime);
    const activeEvent = getActiveEvent(currentTime);

    if (panelMode === 'overview') {
        eventTitle.textContent = getLocalizedText(appData.overview.title, currentLanguage);
        eventSubtitle.textContent = getLocalizedText(appData.overview.period, currentLanguage);
        eventDate.textContent = '';
        eventDescription.textContent = getLocalizedText(appData.overview.description, currentLanguage);
        return;
    }

    if (panelMode === 'contact') {
        eventTitle.textContent = languageConfig.ui.contactTitle;
        eventSubtitle.textContent = languageConfig.ui.contactSubtitle || '';
        eventDate.textContent = '';
        eventDescription.textContent = getLocalizedText(appData.contact.description, currentLanguage);
        return;
    }

    eventTitle.textContent = getLocalizedText(activeEvent.title, currentLanguage) || languageConfig.ui.selectDate;
    eventSubtitle.textContent = '';
    eventDate.textContent = sliderLabel.textContent;
    eventDescription.textContent = getLocalizedText(activeEvent.description, currentLanguage) || languageConfig.ui.moveSlider;
}

function updateSliderProgress() {
    const min = Number.parseInt(slider.min, 10);
    const max = Number.parseInt(slider.max, 10);
    const value = Number.parseInt(slider.value, 10);
    const progress = max > min ? ((value - min) / (max - min)) * 100 : 0;
    slider.style.setProperty('--slider-progress', `${progress}%`);
}

function updateSliderTickBackground() {
    const startTime = parseDate(appData.timeline.start).getTime();
    const endTime = parseDate(appData.timeline.end).getTime();
    const tickLayers = appData.events.map((event) => {
        const percent = ((event.timestamp - startTime) / (endTime - startTime)) * 100;
        return `linear-gradient(
            to right,
            transparent calc(${percent}% - 0.07%),
            #e8e0d0 calc(${percent}% - 0.07%),
            #e8e0d0 calc(${percent}% + 0.07%),
            transparent calc(${percent}% + 0.07%)
        )`;
    });

    slider.style.setProperty('--event-ticks', tickLayers.join(','));
}

function positionPopupWithinBounds(popup, percent) {
    const tickRect = ticksContainer.getBoundingClientRect();
    const popupRect = popupContainer.getBoundingClientRect();
    const popupWidth = popup.offsetWidth;
    const centeredLeft = ((percent / 100) * tickRect.width) + (tickRect.left - popupRect.left);
    const minLeft = 8;
    const maxLeft = popupContainer.clientWidth - popupWidth - 8;
    const centeredPopupLeft = centeredLeft - popupWidth / 2;
    const clampedPopupLeft = Math.max(minLeft, Math.min(centeredPopupLeft, maxLeft));
    const fitsCentered = centeredPopupLeft >= minLeft && centeredPopupLeft <= maxLeft;

    if (fitsCentered) {
        popup.classList.remove('edge-popup');
        popup.style.left = `${centeredLeft}px`;
        popup.style.setProperty('--popup-shift', '-50%');
        return;
    }

    popup.classList.add('edge-popup');
    popup.style.left = `${clampedPopupLeft}px`;
    popup.style.removeProperty('--popup-shift');
}

function renderTicks() {
    ticksContainer.innerHTML = '';
    popupContainer.innerHTML = '';

    const startTime = parseDate(appData.timeline.start).getTime();
    const endTime = parseDate(appData.timeline.end).getTime();

    appData.events.forEach((event) => {
        const percent = ((event.timestamp - startTime) / (endTime - startTime)) * 100;
        const tick = document.createElement('div');
        tick.className = 'tick';
        tick.style.left = `${percent}%`;

        if (percent <= 0) {
            tick.dataset.edge = 'start';
        } else if (percent >= 100) {
            tick.dataset.edge = 'end';
        }

        tick.addEventListener('click', (clickEvent) => {
            clickEvent.stopPropagation();
            clearEventPopup();

            const popup = document.createElement('div');
            popup.className = 'event-popup';
            popup.textContent = getLocalizedText(event.title, currentLanguage);
            popupContainer.appendChild(popup);
            positionPopupWithinBounds(popup, percent);
        });

        ticksContainer.appendChild(tick);
    });
}

function updateMapPopups(currentDate) {
    if (!geoJsonLayer) {
        return;
    }

    const allianceLabel = appData.languages[currentLanguage].ui.alliance;

    geoJsonLayer.eachLayer((layer) => {
        const countryName = layer.feature.properties.NAME;
        const displayName = getLocalizedCountryName(countryName);
        const allianceName = getAllianceLabel(countryName, currentDate, currentLanguage);
        layer.bindPopup(`<b>${displayName}</b><br>${allianceLabel}: ${allianceName}`);
    });
}

function updateUi() {
    const currentTime = Number.parseInt(slider.value, 10);
    const currentDate = new Date(currentTime);
    const languageConfig = appData.languages[currentLanguage];

    document.documentElement.lang = currentLanguage;
    sliderLabel.textContent = currentDate.toLocaleDateString(getLocale(currentLanguage), {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
    renderPanelContent();
    overviewButton.textContent = getLocalizedText(appData.overview.title, currentLanguage);
    mapMenuText.textContent = currentLanguage === 'ro' ? 'Meniu hartă' : 'Map Menu';
    contactButton.textContent = currentLanguage === 'ro' ? 'Contact' : 'Contact';
    languageSwitch.setAttribute('aria-label', currentLanguage === 'ro' ? 'Comutator limbă' : 'Language switch');

    const menuOptions = mapMenuPopup.querySelectorAll('.map-menu-option');
    const menuTexts = currentLanguage === 'ro'
        ? ['Resetează vederea', 'Mărește', 'Micșorează']
        : ['Reset View', 'Zoom In', 'Zoom Out'];

    menuOptions.forEach((button, index) => {
        button.textContent = menuTexts[index];
    });

    syncLanguageSwitch();

    clearEventPopup();

    if (geoJsonLayer) {
        geoJsonLayer.setStyle((feature) => getCountryStyle(feature.properties.NAME, currentDate));
        updateMapPopups(currentDate);
    }
}

function initializeMap(worldData) {
    geoJsonLayer = L.geoJSON(worldData, {
        style(feature) {
            return getCountryStyle(feature.properties.NAME, new Date(Number.parseInt(slider.value, 10)));
        },
        onEachFeature(feature, layer) {
            const displayName = getLocalizedCountryName(feature.properties.NAME);
            layer.bindPopup(`<b>${displayName}</b>`);
        }
    }).addTo(map);

    lockMapToWorld();
}

function lockMapToWorld() {
    if (!geoJsonLayer) {
        return;
    }

    const worldBounds = geoJsonLayer.getBounds();
    const fittedZoom = map.getBoundsZoom(worldBounds);
    const minimumZoom = fittedZoom + worldZoomInset;
    const worldCenter = worldBounds.getCenter();

    defaultMapView = {
        center: [worldCenter.lat, worldCenter.lng],
        zoom: minimumZoom
    };

    map.setMaxBounds(worldBounds);
    map.setMinZoom(minimumZoom);
    map.fitBounds(worldBounds, { animate: false, padding: [0, 0] });
}

function getLocalizedCountryName(countryName) {
    if (!appData || !appData.countries) {
        return automaticCountryNames.get(countryName)?.[currentLanguage]
            || countryFeatureMeta.get(countryName)?.ABBREVN
            || countryName;
    }

    const countryData = appData.countries[countryName];

    if (countryData?.label?.[currentLanguage] || countryData?.name?.[currentLanguage]) {
        return countryData.label?.[currentLanguage] || countryData.name?.[currentLanguage];
    }

    return automaticCountryNames.get(countryName)?.[currentLanguage]
        || countryFeatureMeta.get(countryName)?.ABBREVN
        || countryName;
}

function getGeometryExteriorRings(geometry) {
    if (!geometry) {
        return [];
    }

    if (geometry.type === 'Polygon') {
        return geometry.coordinates.length > 0 ? [geometry.coordinates[0]] : [];
    }

    if (geometry.type === 'MultiPolygon') {
        return geometry.coordinates
            .map((polygon) => polygon[0])
            .filter(Boolean);
    }

    return [];
}

function getProjectedRingMetrics(ringCoordinates, zoomLevel) {
    const projectedPoints = ringCoordinates
        .map(([lng, lat]) => {
            const projectedPoint = map.project([lat, lng], zoomLevel);
            return { x: projectedPoint.x, y: projectedPoint.y };
        });

    if (projectedPoints.length > 1) {
        const firstPoint = projectedPoints[0];
        const lastPoint = projectedPoints[projectedPoints.length - 1];

        if (firstPoint.x === lastPoint.x && firstPoint.y === lastPoint.y) {
            projectedPoints.pop();
        }
    }

    if (projectedPoints.length < 3) {
        return null;
    }

    let twiceArea = 0;
    let centroidXAccumulator = 0;
    let centroidYAccumulator = 0;

    for (let index = 0; index < projectedPoints.length; index += 1) {
        const currentPoint = projectedPoints[index];
        const nextPoint = projectedPoints[(index + 1) % projectedPoints.length];
        const cross = (currentPoint.x * nextPoint.y) - (nextPoint.x * currentPoint.y);

        twiceArea += cross;
        centroidXAccumulator += (currentPoint.x + nextPoint.x) * cross;
        centroidYAccumulator += (currentPoint.y + nextPoint.y) * cross;
    }

    const area = twiceArea / 2;
    const absoluteArea = Math.abs(area);

    if (!Number.isFinite(area) || absoluteArea < 150) {
        return null;
    }

    const centroid = {
        x: centroidXAccumulator / (3 * twiceArea),
        y: centroidYAccumulator / (3 * twiceArea)
    };

    let covarianceXX = 0;
    let covarianceYY = 0;
    let covarianceXY = 0;

    projectedPoints.forEach((point) => {
        const dx = point.x - centroid.x;
        const dy = point.y - centroid.y;

        covarianceXX += dx * dx;
        covarianceYY += dy * dy;
        covarianceXY += dx * dy;
    });

    covarianceXX /= projectedPoints.length;
    covarianceYY /= projectedPoints.length;
    covarianceXY /= projectedPoints.length;

    let angleRadians = 0.5 * Math.atan2(2 * covarianceXY, covarianceXX - covarianceYY);
    let axis = {
        x: Math.cos(angleRadians),
        y: Math.sin(angleRadians)
    };

    if (axis.x < 0 || (Math.abs(axis.x) < 0.05 && axis.y < 0)) {
        angleRadians += Math.PI;
        axis = {
            x: Math.cos(angleRadians),
            y: Math.sin(angleRadians)
        };
    }

    const perpendicularAxis = {
        x: -axis.y,
        y: axis.x
    };

    const projections = projectedPoints.map((point) => {
        const dx = point.x - centroid.x;
        const dy = point.y - centroid.y;

        return {
            major: (dx * axis.x) + (dy * axis.y),
            minor: (dx * perpendicularAxis.x) + (dy * perpendicularAxis.y)
        };
    });

    const majorValues = projections.map((projection) => projection.major);
    const minorValues = projections.map((projection) => projection.minor);
    const majorMin = Math.min(...majorValues);
    const majorMax = Math.max(...majorValues);
    const minorMin = Math.min(...minorValues);
    const minorMax = Math.max(...minorValues);
    const majorSpan = majorMax - majorMin;
    const minorSpan = minorMax - minorMin;

    if (majorSpan < 18 || minorSpan < 6) {
        return null;
    }

    const startLimit = majorMin + (majorSpan * 0.25);
    const endLimit = majorMax - (majorSpan * 0.25);
    const startOffsets = projections
        .filter((projection) => projection.major <= startLimit)
        .map((projection) => projection.minor);
    const endOffsets = projections
        .filter((projection) => projection.major >= endLimit)
        .map((projection) => projection.minor);
    const average = (values) => values.length === 0
        ? 0
        : values.reduce((sum, value) => sum + value, 0) / values.length;
    const curveBias = clamp(
        (average(startOffsets) + average(endOffsets)) / Math.max(minorSpan, 1),
        -1,
        1
    );

    let angleDegrees = angleRadians * (180 / Math.PI);

    if (angleDegrees > 90) {
        angleDegrees -= 180;
    }

    if (angleDegrees < -90) {
        angleDegrees += 180;
    }

    return {
        absoluteArea,
        centerLatLng: map.unproject(L.point(centroid.x, centroid.y), zoomLevel),
        majorSpan,
        minorSpan,
        curveBias,
        angleDegrees
    };
}

function getCountryLabelLayout(feature) {
    const displayName = getLocalizedCountryName(feature.properties.NAME);
    const exteriorRings = getGeometryExteriorRings(feature.geometry);
    const zoomLevel = map.getZoom();
    let bestMetrics = null;

    exteriorRings.forEach((ringCoordinates) => {
        const ringMetrics = getProjectedRingMetrics(ringCoordinates, zoomLevel);

        if (!ringMetrics) {
            return;
        }

        if (!bestMetrics || ringMetrics.absoluteArea > bestMetrics.absoluteArea) {
            bestMetrics = ringMetrics;
        }
    });

    if (!bestMetrics) {
        return null;
    }

    const condensedNameLength = displayName.replace(/\s+/g, '').length;
    const availableLength = bestMetrics.majorSpan * 0.72;
    const fontSize = clamp(availableLength / Math.max(condensedNameLength * 0.72, 3), 9, 19);
    const estimatedTextWidth = displayName.length * fontSize * 0.58;

    if (availableLength < Math.max(estimatedTextWidth * 0.62, 42)) {
        return null;
    }

    const pathLength = clamp(Math.max(estimatedTextWidth * 1.08, 48), 48, availableLength);
    const width = Math.round(pathLength + (fontSize * 4));
    const height = Math.round(clamp(
        Math.max(bestMetrics.minorSpan * 1.35, fontSize * 3.1),
        34,
        160
    ));
    const padding = Number((fontSize * 1.35).toFixed(1));
    const baselineY = Number((height / 2).toFixed(1));
    const curveAmount = Number((
        clamp(bestMetrics.minorSpan * 0.2, 4, fontSize * 1.15) * bestMetrics.curveBias
    ).toFixed(1));

    return {
        centerLatLng: bestMetrics.centerLatLng,
        displayName,
        width,
        height,
        padding,
        baselineY,
        fontSize: Number(fontSize.toFixed(1)),
        angleDegrees: Number(bestMetrics.angleDegrees.toFixed(1)),
        curveAmount
    };
}

function createLabelMarkup(labelLayout) {
    labelPathSequence += 1;

    const pathId = `country-label-path-${labelPathSequence}`;
    const pathStart = labelLayout.padding;
    const pathEnd = Number((labelLayout.width - labelLayout.padding).toFixed(1));
    const pathMidX = Number((labelLayout.width / 2).toFixed(1));
    const controlY = Number((labelLayout.baselineY - labelLayout.curveAmount).toFixed(1));
    const pathDefinition = `M ${pathStart} ${labelLayout.baselineY} Q ${pathMidX} ${controlY} ${pathEnd} ${labelLayout.baselineY}`;

    return `
        <div class="country-label-shell" style="width:${labelLayout.width}px;height:${labelLayout.height}px;transform:rotate(${labelLayout.angleDegrees}deg);">
            <svg class="country-label-svg" width="${labelLayout.width}" height="${labelLayout.height}" viewBox="0 0 ${labelLayout.width} ${labelLayout.height}" aria-hidden="true">
                <defs>
                    <path id="${pathId}" d="${pathDefinition}" fill="none"></path>
                </defs>
                <text class="country-label-text" style="font-size:${labelLayout.fontSize}px;">
                    <textPath href="#${pathId}" startOffset="50%" text-anchor="middle">${escapeHtml(labelLayout.displayName)}</textPath>
                </text>
            </svg>
        </div>
    `;
}

function renderLabels() {
    if (!geoJsonLayer || !appData) {
        return;
    }

    labelMarkers.forEach((marker) => map.removeLayer(marker));
    labelMarkers = [];

    geoJsonLayer.eachLayer((layer) => {
        const labelLayout = getCountryLabelLayout(layer.feature);

        if (!labelLayout) {
            return;
        }

        const marker = L.marker(labelLayout.centerLatLng, {
            interactive: false,
            keyboard: false,
            icon: L.divIcon({
                className: 'label-marker',
                html: createLabelMarkup(labelLayout),
                iconSize: [labelLayout.width, labelLayout.height],
                iconAnchor: [labelLayout.width / 2, labelLayout.height / 2]
            })
        }).addTo(map);

        labelMarkers.push(marker);
    });
}

function initializeApp(worldData, data) {
    appData = {
        ...data,
        events: [...data.events]
            .map((event) => ({
                ...event,
                timestamp: parseDate(event.date).getTime()
            }))
            .sort((first, second) => first.timestamp - second.timestamp)
    };

    registerCountryMetadata(worldData);

    currentLanguage = getSupportedLanguage(currentLanguage);

    const startDate = parseDate(appData.timeline.start);
    const endDate = parseDate(appData.timeline.end);

    slider.min = startDate.getTime();
    slider.max = endDate.getTime();
    slider.value = slider.min;

    renderTicks();
    initializeMap(worldData);
    renderLabels();
    updateUi();
    updateSliderProgress();
    updateSliderTickBackground();
    setMenuOpen(false);
}

slider.addEventListener('input', () => {
    updateSliderProgress();
    setPanelMode('event');
    updateUi();
});
sliderBar.addEventListener('click', clearEventPopup);
overviewButton.addEventListener('click', () => {
    setPanelMode('overview');
    updateUi();
});
contactButton.addEventListener('click', () => {
    setPanelMode('contact');
    updateUi();
});
languageToggle.addEventListener('change', () => {
    currentLanguage = languageToggle.checked ? 'ro' : 'en';
    localStorage.setItem('ww1-language', currentLanguage);
    updateUi();
    renderLabels();
});
mapMenuButton.addEventListener('click', (event) => {
    event.stopPropagation();
    setMenuOpen(mapMenuPopup.hidden);
});
mapMenuPopup.addEventListener('click', (event) => {
    const actionButton = event.target.closest('.map-menu-option');
    if (!actionButton) {
        return;
    }

    const action = actionButton.dataset.action;
    if (action === 'reset-view') {
        map.setView(defaultMapView.center, defaultMapView.zoom);
    }
    if (action === 'zoom-in') {
        map.zoomIn();
    }
    if (action === 'zoom-out') {
        map.zoomOut();
    }

    setMenuOpen(false);
});
document.addEventListener('click', (event) => {
    if (!event.target.closest('#map-menu-wrapper')) {
        setMenuOpen(false);
    }
});
window.addEventListener('resize', () => {
    if (!geoJsonLayer) {
        return;
    }

    const worldBounds = geoJsonLayer.getBounds();
    const minimumZoom = map.getBoundsZoom(worldBounds);

    map.setMinZoom(minimumZoom);
    map.setMaxBounds(worldBounds);

    if (map.getZoom() < minimumZoom) {
        map.fitBounds(worldBounds, { animate: false, padding: [0, 0] });
    }

    renderLabels();
});

map.addEventListener('zoomend', () => {
    renderLabels();
});

Promise.all([
    fetch('world_1914.geojson').then((response) => response.json()),
    fetch('ww1-data.json').then((response) => response.json())
])
    .then(([worldData, data]) => {
        initializeApp(worldData, data);
    })
    .catch((error) => {
        console.error('Error loading application data:', error);
        const fallbackLanguage = currentLanguage === 'ro' ? 'ro' : 'en';
        eventTitle.textContent = fallbackLanguage === 'ro' ? 'Datele nu s-au încărcat' : 'Data failed to load';
        eventDescription.textContent = fallbackLanguage === 'ro' ? 'Verifică consola pentru detalii.' : 'Check console for details.';
    });
