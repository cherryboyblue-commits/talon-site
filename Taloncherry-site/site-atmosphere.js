(function () {
    var SKY_DIR = '/Images/';
    /* Last resort only, when the browser cannot name a time zone. */
    var HOME = { lat: 32.45, lon: -99.73, zone: 'America/Chicago' };
    var CACHE_KEY = 'talon-site-weather-v3';
    var CACHE_MS = 20 * 60 * 1000;
    var FETCH_MS = 8000;
    var LOCATE_SOFT_MS = 1800;
    var CLOCK_HOLD_MS = 420;
    var FADE_MS = 720;
    /* 18 minutes each side of sunrise and sunset: a 36 minute blend. */
    var TWILIGHT_MS = 18 * 60 * 1000;
    var lastObs = null;
    var sunTimer = null;
    var clockTimer = null;
    var live = false;
    var skyHold = false;
    var demoLock = false;
    var bootAt = 0;
    var loadToken = 0;
    var committedToken = 0;
    var pendingLoads = 0;
    var idleResolvers = [];
    var shownKey = '';
    var paneIndex = 0;
    var activePrecip = null;
    var activeTouch = null;
    var stormOn = false;
    var stormTimer = null;
    var burstTimer = null;
    var lateFixToken = 0;
    var dawnToken = 0;
    var clockShift = null;

    /*
     * Representative city for a time zone, used only when the visitor has not
     * shared a precise location. Coordinates are rounded to 2 decimals.
     * To add a zone, append one line. Unknown zones fall back to the UTC offset.
     */
    var TZ_PLACES = {
        'America/New_York': [40.71, -74.01],
        'America/Detroit': [42.33, -83.05],
        'America/Kentucky/Louisville': [38.25, -85.76],
        'America/Indiana/Indianapolis': [39.77, -86.16],
        'America/Chicago': [41.88, -87.63],
        'America/Menominee': [45.11, -87.61],
        'America/Denver': [39.74, -104.99],
        'America/Boise': [43.62, -116.21],
        'America/Phoenix': [33.45, -112.07],
        'America/Los_Angeles': [34.05, -118.24],
        'America/Anchorage': [61.22, -149.90],
        'America/Juneau': [58.30, -134.42],
        'America/Nome': [64.50, -165.41],
        'America/Adak': [51.88, -176.66],
        'America/Honolulu': [21.31, -157.86],
        'Pacific/Honolulu': [21.31, -157.86],
        'America/Puerto_Rico': [18.47, -66.11],
        'America/Toronto': [43.65, -79.38],
        'America/Vancouver': [49.28, -123.12],
        'America/Edmonton': [53.55, -113.49],
        'America/Winnipeg': [49.90, -97.14],
        'America/Halifax': [44.65, -63.57],
        'America/St_Johns': [47.56, -52.71],
        'America/Mexico_City': [19.43, -99.13],
        'America/Cancun': [21.16, -86.85],
        'America/Tijuana': [32.51, -117.04],
        'America/Sao_Paulo': [-23.55, -46.63],
        'America/Argentina/Buenos_Aires': [-34.60, -58.38],
        'America/Bogota': [4.71, -74.07],
        'America/Lima': [-12.05, -77.04],
        'America/Santiago': [-33.45, -70.67],
        'America/Caracas': [10.48, -66.90],
        'Europe/London': [51.51, -0.13],
        'Europe/Dublin': [53.35, -6.26],
        'Europe/Lisbon': [38.72, -9.14],
        'Europe/Madrid': [40.42, -3.70],
        'Europe/Paris': [48.86, 2.35],
        'Europe/Brussels': [50.85, 4.35],
        'Europe/Amsterdam': [52.37, 4.90],
        'Europe/Berlin': [52.52, 13.41],
        'Europe/Zurich': [47.38, 8.54],
        'Europe/Vienna': [48.21, 16.37],
        'Europe/Rome': [41.90, 12.50],
        'Europe/Warsaw': [52.23, 21.01],
        'Europe/Athens': [37.98, 23.73],
        'Europe/Helsinki': [60.17, 24.94],
        'Europe/Stockholm': [59.33, 18.07],
        'Europe/Oslo': [59.91, 10.75],
        'Europe/Copenhagen': [55.68, 12.57],
        'Europe/Moscow': [55.76, 37.62],
        'Europe/Istanbul': [41.01, 28.98],
        'Atlantic/Reykjavik': [64.15, -21.94],
        'Africa/Cairo': [30.04, 31.24],
        'Africa/Johannesburg': [-26.20, 28.05],
        'Africa/Lagos': [6.52, 3.38],
        'Africa/Nairobi': [-1.29, 36.82],
        'Africa/Casablanca': [33.57, -7.59],
        'Asia/Jerusalem': [31.77, 35.21],
        'Asia/Dubai': [25.20, 55.27],
        'Asia/Karachi': [24.86, 67.01],
        'Asia/Kolkata': [22.57, 88.36],
        'Asia/Calcutta': [22.57, 88.36],
        'Asia/Dhaka': [23.81, 90.41],
        'Asia/Kathmandu': [27.72, 85.32],
        'Asia/Yangon': [16.87, 96.20],
        'Asia/Bangkok': [13.76, 100.50],
        'Asia/Jakarta': [-6.21, 106.85],
        'Asia/Singapore': [1.35, 103.82],
        'Asia/Manila': [14.60, 120.98],
        'Asia/Hong_Kong': [22.32, 114.17],
        'Asia/Taipei': [25.03, 121.57],
        'Asia/Shanghai': [31.23, 121.47],
        'Asia/Seoul': [37.57, 126.98],
        'Asia/Tokyo': [35.68, 139.65],
        'Australia/Perth': [-31.95, 115.86],
        'Australia/Darwin': [-12.46, 130.84],
        'Australia/Adelaide': [-34.93, 138.60],
        'Australia/Brisbane': [-27.47, 153.03],
        'Australia/Sydney': [-33.87, 151.21],
        'Australia/Melbourne': [-37.81, 144.96],
        'Pacific/Auckland': [-36.85, 174.76],
        'Pacific/Fiji': [-18.14, 178.44],
        'Pacific/Guam': [13.44, 144.79],
        'Pacific/Pago_Pago': [-14.28, -170.70],
        'UTC': [51.48, 0],
        'Etc/UTC': [51.48, 0]
    };

    /*
     * Holiday scenes. First match wins, so the birthday stays above every
     * other rule and owns September 26 even if a window ever reached it.
     * To add another later:
     *   1. Put a lake photograph in Images/.
     *   2. Add an object here with id, file, label, preview, presetOrder,
     *      window (a sentence), touch (bats, harvest, fireworks, hearts,
     *      shamrocks, sparkles, or ''), and match(now).
     *      The preview dock and sky-preview.html pick it up.
     *   3. A brand-new touch name also needs a small renderer in syncTouch.
     *
     * Windows (local time):
     *   New Year      Dec 31 from 6:00 PM through Jan 5
     *   Valentine     Feb 14
     *   St. Patrick   Mar 17
     *   Easter        Good Friday through Easter Sunday
     *   Fourth        Jun 28–Jul 6
     *   Birthday      Sep 26
     *   Halloween     Oct 15–31
     *   Thanksgiving  11 days before the US 4th Thursday of November, through that day
     *                 (2026: Nov 15–26)
     *   Christmas     Dec 1–30
     */
    var HOLIDAYS = [
        {
            id: 'birthday',
            file: 'lake birthday.jpg',
            label: 'Birthday',
            preview: 'birthday',
            presetOrder: 6,
            touch: 'sparkles',
            window: 'September 26',
            match: function (now) {
                return now.getMonth() === 8 && now.getDate() === 26;
            }
        },
        {
            id: 'new-year',
            file: 'lake new year.jpg',
            label: 'New Year',
            preview: 'new-year',
            presetOrder: 1,
            touch: 'fireworks',
            window: 'December 31 from 6:00 PM through January 5',
            match: function (now) {
                var month = now.getMonth();
                var day = now.getDate();
                if (month === 11 && day === 31 && now.getHours() >= 18) return true;
                return month === 0 && day >= 1 && day <= 5;
            }
        },
        {
            id: 'christmas',
            file: 'lake christmas.jpg',
            label: 'Christmas',
            preview: 'christmas',
            presetOrder: 9,
            touch: '',
            window: 'December 1–30',
            match: function (now) {
                return now.getMonth() === 11 && now.getDate() >= 1 && now.getDate() <= 30;
            }
        },
        {
            id: 'halloween',
            file: 'lake halloween.jpg',
            label: 'Halloween',
            preview: 'halloween',
            presetOrder: 7,
            touch: 'bats',
            window: 'October 15–31',
            match: function (now) {
                return now.getMonth() === 9 && now.getDate() >= 15;
            }
        },
        {
            id: 'thanksgiving',
            file: 'lake thanksgiving.jpg',
            label: 'Thanksgiving',
            preview: 'thanksgiving',
            presetOrder: 8,
            touch: 'harvest',
            window: '11 days before US Thanksgiving through Thanksgiving Day',
            match: function (now) {
                var tg = usThanksgiving(now.getFullYear());
                var start = new Date(tg.getFullYear(), tg.getMonth(), tg.getDate() - 11);
                start.setHours(0, 0, 0, 0);
                var end = new Date(tg.getFullYear(), tg.getMonth(), tg.getDate(), 23, 59, 59, 999);
                return now >= start && now <= end;
            }
        },
        {
            id: 'fourth',
            file: 'lake fourth.jpg',
            label: 'Fourth of July',
            preview: 'fourth',
            presetOrder: 5,
            touch: 'fireworks',
            window: 'June 28–July 6',
            match: function (now) {
                var month = now.getMonth();
                var day = now.getDate();
                return (month === 5 && day >= 28) || (month === 6 && day <= 6);
            }
        },
        {
            id: 'easter',
            file: 'lake easter.jpg',
            label: 'Easter',
            preview: 'easter',
            presetOrder: 4,
            touch: '',
            window: 'Good Friday through Easter Sunday',
            match: function (now) {
                var easter = easterSunday(now.getFullYear());
                var start = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2);
                start.setHours(0, 0, 0, 0);
                var end = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate(), 23, 59, 59, 999);
                return now >= start && now <= end;
            }
        },
        {
            id: 'valentine',
            file: 'lake valentines.jpg',
            label: "Valentine's Day",
            preview: 'valentine',
            presetOrder: 2,
            touch: 'hearts',
            window: 'February 14',
            match: function (now) {
                return now.getMonth() === 1 && now.getDate() === 14;
            }
        },
        {
            id: 'st-patrick',
            file: 'lake st patricks.jpg',
            label: "St. Patrick's Day",
            preview: 'st-patrick',
            presetOrder: 3,
            touch: 'shamrocks',
            window: 'March 17',
            match: function (now) {
                return now.getMonth() === 2 && now.getDate() === 17;
            }
        }
    ];

    var WEATHER_PRESETS = [
        { key: 'day', label: 'Clear day' },
        { key: 'night', label: 'Clear night' },
        { key: 'rain-day', label: 'Rainy day' },
        { key: 'rain-night', label: 'Rainy night' },
        { key: 'snow-day', label: 'Snowy day' },
        { key: 'snow-night', label: 'Snowy night' }
    ];

    var SKY_PRESETS = WEATHER_PRESETS.concat(
        HOLIDAYS.slice().sort(function (a, b) { return a.presetOrder - b.presetOrder; }).map(function (holiday) {
            return { key: holiday.preview, label: holiday.label };
        })
    );

    var PREVIEW_PAGES = [
        { href: 'index.html', label: 'Home' },
        { href: 'music.html', label: 'Radio' },
        { href: 'studio.html', label: 'Studio' },
        { href: 'writings.html', label: 'Writings' },
        { href: 'life.html', label: 'The Life' },
        { href: 'login.html', label: 'Parlor door' },
        { href: 'signup.html', label: 'Sign up' },
        { href: 'forum.html', label: 'Parlor' }
    ];

    var HOLIDAY_KEYS = HOLIDAYS.map(function (holiday) { return holiday.id; });

    function nowDate() {
        return clockShift == null ? new Date() : new Date(clockShift);
    }

    function clamp01(n) {
        if (n < 0) return 0;
        if (n > 1) return 1;
        return n;
    }

    function round2(n) {
        return Math.round(Number(n) * 100) / 100;
    }

    function easterSunday(year) {
        var a = year % 19;
        var b = Math.floor(year / 100);
        var c = year % 100;
        var d = Math.floor(b / 4);
        var e = b % 4;
        var f = Math.floor((b + 8) / 25);
        var g = Math.floor((b - f + 1) / 3);
        var h = (19 * a + b - d - g + 15) % 30;
        var i = Math.floor(c / 4);
        var k = c % 4;
        var l = (32 + 2 * e + 2 * i - h - k) % 7;
        var m = Math.floor((a + 11 * h + 22 * l) / 451);
        var month = Math.floor((h + l - 7 * m + 114) / 31);
        var day = ((h + l - 7 * m + 114) % 31) + 1;
        return new Date(year, month - 1, day);
    }

    function nthWeekday(year, monthIndex, weekday, n) {
        var first = new Date(year, monthIndex, 1);
        var delta = (weekday - first.getDay() + 7) % 7;
        return new Date(year, monthIndex, 1 + delta + (n - 1) * 7);
    }

    function usThanksgiving(year) {
        return nthWeekday(year, 10, 4, 4);
    }

    function sameCalendarDay(a, b) {
        return a.getFullYear() === b.getFullYear() &&
            a.getMonth() === b.getMonth() &&
            a.getDate() === b.getDate();
    }

    function clockDaytime(now) {
        var hour = now.getHours();
        return hour >= 6 && hour < 19;
    }

    function unixMs(value) {
        var n = Number(value);
        if (!n) return 0;
        return n < 1e12 ? n * 1000 : n;
    }

    function matchHoliday(now) {
        for (var i = 0; i < HOLIDAYS.length; i++) {
            if (HOLIDAYS[i].match(now)) return HOLIDAYS[i];
        }
        return null;
    }

    function holidayById(id) {
        for (var i = 0; i < HOLIDAYS.length; i++) {
            if (HOLIDAYS[i].id === id || HOLIDAYS[i].preview === id) return HOLIDAYS[i];
        }
        return null;
    }

    /* Yesterday's sunrise/sunset must not keep the lake dark all of today. */
    function usableSun(obs, now) {
        if (!obs || !obs.sunrise || !obs.sunset) return null;
        if (!(obs.sunset > obs.sunrise)) return null;
        var t = now.getTime();
        if (obs.nextSunrise && t >= obs.nextSunrise) return null;
        var sunriseToday = sameCalendarDay(new Date(obs.sunrise), now);
        var sunsetToday = sameCalendarDay(new Date(obs.sunset), now);
        if (sunriseToday || sunsetToday) return obs;
        var yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        if (sameCalendarDay(new Date(obs.sunset), yesterday)) {
            if (obs.nextSunrise && t < obs.nextSunrise) return obs;
            if (!obs.nextSunrise && now.getHours() < 6 && t < obs.sunset + 18 * 60 * 60 * 1000) return obs;
        }
        return null;
    }

    function sunPhase(now, obs) {
        var sun = usableSun(obs, now);
        var t = now.getTime();
        if (!sun) {
            var day = clockDaytime(now);
            return { day: day ? 1 : 0, glow: 0, twilight: false, name: day ? 'day' : 'night', source: 'clock' };
        }
        var w = TWILIGHT_MS;
        if (t < sun.sunrise - w) return { day: 0, glow: 0, twilight: false, name: 'night', source: 'sun' };
        if (t < sun.sunrise + w) {
            var dawn = clamp01((t - (sun.sunrise - w)) / (2 * w));
            return { day: dawn, glow: Math.sin(dawn * Math.PI), twilight: true, name: 'dawn', source: 'sun' };
        }
        if (t < sun.sunset - w) return { day: 1, glow: 0, twilight: false, name: 'day', source: 'sun' };
        if (t < sun.sunset + w) {
            var dusk = clamp01((t - (sun.sunset - w)) / (2 * w));
            return { day: clamp01(1 - dusk), glow: Math.sin(dusk * Math.PI), twilight: true, name: 'dusk', source: 'sun' };
        }
        return { day: 0, glow: 0, twilight: false, name: 'night', source: 'sun' };
    }

    function weatherKind(code) {
        var n = Number(code);
        if ([71, 73, 75, 77, 85, 86].indexOf(n) !== -1) return 'snow';
        if ([95, 96, 99].indexOf(n) !== -1) return 'thunder';
        if ([45, 48].indexOf(n) !== -1) return 'fog';
        if (n === 3) return 'overcast';
        if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].indexOf(n) !== -1) return 'rain';
        return 'clear';
    }

    function imageKind(kind) {
        if (kind === 'thunder') return 'rain';
        if (kind === 'fog' || kind === 'overcast') return 'clear';
        return kind === 'rain' || kind === 'snow' ? kind : 'clear';
    }

    function weatherFile(kind, day) {
        if (kind === 'rain') return day ? 'lake rainy day.jpg' : 'lake rainy night.jpg';
        if (kind === 'snow') return day ? 'lake snowy day.jpg' : 'lake snowy night.jpg';
        return day ? 'lake day.jpg' : 'lake night.jpg';
    }

    function skyUrl(fileName) {
        return SKY_DIR + encodeURIComponent(fileName);
    }

    function fallbacksFor(fileName) {
        var list = [];
        if (fileName === 'lake easter.jpg') list.push('easter.jpg');
        if (fileName.indexOf('rainy') === -1 && fileName.indexOf('snowy') === -1) {
            list.push('lake night.jpg', 'lake day.jpg');
        }
        return list;
    }

    function holidayPrecip(holiday, kind) {
        if (holiday.id === 'christmas') {
            if (kind === 'rain' || kind === 'thunder') return 'rain';
            return 'snow';
        }
        if (kind === 'rain' || kind === 'thunder') return 'rain';
        if (kind === 'snow') return 'snow';
        return null;
    }

    function describeSky(now, obs) {
        var holiday = matchHoliday(now);
        var phase = sunPhase(now, obs);
        var kind = (obs && typeof obs.code === 'number') ? weatherKind(obs.code) : 'clear';
        var veil = (kind === 'fog' || kind === 'overcast') ? kind : '';
        if (holiday) {
            return {
                baseFile: holiday.file,
                blendFile: '',
                blendOpacity: 0,
                glow: 0,
                veil: veil,
                precip: holidayPrecip(holiday, kind),
                storm: kind === 'thunder',
                touch: holiday.touch || '',
                holiday: holiday.id,
                tone: 'holiday',
                bright: holiday.id === 'easter' || holiday.id === 'st-patrick',
                phase: 'holiday',
                sunSource: phase.source,
                kind: kind
            };
        }
        var pictured = imageKind(kind);
        var dayFile = weatherFile(pictured, true);
        var nightFile = weatherFile(pictured, false);
        var dayish = phase.day >= 0.5;
        var bright = phase.twilight ? phase.day > 0.35 : dayish;
        return {
            baseFile: phase.twilight ? nightFile : (dayish ? dayFile : nightFile),
            blendFile: phase.twilight ? dayFile : '',
            blendOpacity: phase.twilight ? phase.day : 0,
            glow: phase.twilight ? phase.glow : 0,
            veil: veil,
            precip: (kind === 'rain' || kind === 'thunder') ? 'rain' : (kind === 'snow' ? 'snow' : null),
            storm: kind === 'thunder',
            touch: '',
            holiday: '',
            tone: dayish ? 'day' : 'night',
            bright: bright,
            phase: phase.name,
            sunSource: phase.source,
            kind: kind
        };
    }

    function sceneFromOverride(parsed) {
        if (parsed.holiday) {
            var holiday = parsed.holiday;
            return {
                baseFile: holiday.file,
                blendFile: '',
                blendOpacity: 0,
                glow: 0,
                veil: '',
                precip: holiday.id === 'christmas' ? 'snow' : null,
                storm: false,
                touch: holiday.touch || '',
                holiday: holiday.id,
                tone: 'holiday',
                bright: holiday.id === 'easter' || holiday.id === 'st-patrick',
                phase: 'holiday',
                sunSource: 'preview',
                kind: 'holiday'
            };
        }
        var day = parsed.file.indexOf('night') === -1;
        return {
            baseFile: parsed.file,
            blendFile: '',
            blendOpacity: 0,
            glow: 0,
            veil: '',
            precip: parsed.weather === 'rain' ? 'rain' : (parsed.weather === 'snow' ? 'snow' : null),
            storm: false,
            touch: '',
            holiday: '',
            tone: day ? 'day' : 'night',
            bright: day,
            phase: day ? 'day' : 'night',
            sunSource: 'preview',
            kind: parsed.weather
        };
    }

    function liteMode() {
        return window.innerWidth <= 768;
    }

    function reducedMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function whenIdle() {
        if (pendingLoads === 0 && loadToken === committedToken) return Promise.resolve();
        return new Promise(function (resolve) { idleResolvers.push(resolve); });
    }

    function markIdle() {
        if (pendingLoads !== 0) return;
        var waiters = idleResolvers;
        idleResolvers = [];
        waiters.forEach(function (fn) { fn(); });
    }

    var warmImages = {};

    function loadImage(url) {
        if (warmImages[url]) return Promise.resolve(true);
        return new Promise(function (resolve) {
            var img = new Image();
            var settled = false;
            function finish(ok) {
                if (settled) return;
                settled = true;
                if (ok) warmImages[url] = img;
                resolve(ok);
            }
            img.onload = function () {
                if (typeof img.decode === 'function') {
                    img.decode().then(function () { finish(true); }, function () { finish(true); });
                } else {
                    finish(true);
                }
            };
            img.onerror = function () { finish(false); };
            img.src = url;
            setTimeout(function () { finish(false); }, FETCH_MS);
        });
    }

    function resolveFile(fileName) {
        var queue = [fileName].concat(fallbacksFor(fileName));
        var seen = {};
        queue = queue.filter(function (name) {
            if (!name || seen[name]) return false;
            seen[name] = true;
            return true;
        });
        function tryAt(i) {
            if (i >= queue.length) return Promise.resolve('');
            return loadImage(skyUrl(queue[i])).then(function (ok) {
                if (ok) return queue[i];
                return tryAt(i + 1);
            });
        }
        return tryAt(0);
    }

    function ensureStage() {
        var sky = document.querySelector('.lake-background');
        if (!sky) return null;
        if (sky.querySelector('.lake-pane')) return sky;
        sky.classList.add('lake-stage');
        sky.style.backgroundImage = 'none';
        var html = '' +
            '<div class="lake-pane" data-pane="0">' +
                '<div class="lake-shot"></div><div class="lake-shot lake-shot-top"></div>' +
            '</div>' +
            '<div class="lake-pane" data-pane="1">' +
                '<div class="lake-shot"></div><div class="lake-shot lake-shot-top"></div>' +
            '</div>';
        sky.insertAdjacentHTML('beforeend', html);
        if (!document.getElementById('sky-veil')) {
            var veil = document.createElement('div');
            veil.id = 'sky-veil';
            veil.className = 'sky-veil';
            veil.setAttribute('aria-hidden', 'true');
            document.body.appendChild(veil);
        }
        if (!document.getElementById('sky-glow')) {
            var glow = document.createElement('div');
            glow.id = 'sky-glow';
            glow.className = 'sky-glow';
            glow.setAttribute('aria-hidden', 'true');
            document.body.appendChild(glow);
        }
        return sky;
    }

    function paintShot(shot, fileName, opacity) {
        if (!shot) return;
        if (!fileName) {
            shot.style.backgroundImage = 'none';
            shot.style.opacity = '0';
            shot.removeAttribute('data-sky-file');
            return;
        }
        shot.dataset.skyFile = fileName;
        shot.style.backgroundImage = 'url("' + skyUrl(fileName) + '")';
        shot.style.opacity = String(opacity);
    }

    function updateBlendOpacity(opacity) {
        var pane = document.querySelector('.lake-background .lake-pane.is-on');
        if (!pane) return;
        var top = pane.querySelectorAll('.lake-shot')[1];
        if (top) top.style.opacity = String(opacity);
    }

    function revealPane(pane, prev, token) {
        function apply() {
            if (token !== loadToken) return;
            pane.classList.add('is-on');
            if (prev && prev !== pane) prev.classList.remove('is-on');
        }
        if (reducedMotion()) {
            pane.style.transition = 'none';
            apply();
            return;
        }
        // The JPEG is already decoded. Paint it once while this pane is
        // still invisible so that upload does not fall inside the crossfade.
        pane.style.transition = 'none';
        pane.style.opacity = '0.001';
        pane.getBoundingClientRect();
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                if (token !== loadToken) {
                    pane.style.transition = '';
                    pane.style.opacity = '';
                    return;
                }
                pane.style.transition = '';
                pane.style.opacity = '0';
                pane.getBoundingClientRect();
                apply();
                pane.style.opacity = '';
            });
        });
    }

    function renderScene(scene) {
        var sky = ensureStage();
        if (!sky) {
            markIdle();
            return;
        }
        var requested = (scene.baseFile || '') + '|' + (scene.blendFile || '');
        if (requested === shownKey && sky.querySelector('.lake-pane.is-on')) {
            if (scene.blendFile) updateBlendOpacity(scene.blendOpacity);
            applyOverlays(scene, scene.baseFile);
            return;
        }
        pendingLoads++;
        var token = ++loadToken;
        var files = [scene.baseFile];
        if (scene.blendFile) files.push(scene.blendFile);
        Promise.all(files.map(resolveFile)).then(function (names) {
            pendingLoads = Math.max(0, pendingLoads - 1);
            if (token !== loadToken) {
                markIdle();
                return;
            }
            var baseName = names[0] || '';
            var blendName = scene.blendFile ? (names[1] || '') : '';
            var key = baseName + '|' + blendName;
            if (key === shownKey && sky.querySelector('.lake-pane.is-on')) {
                if (blendName) updateBlendOpacity(scene.blendOpacity);
                applyOverlays(scene, baseName);
                committedToken = token;
                markIdle();
                return;
            }
            var nextPane = shownKey ? (1 - paneIndex) : 0;
            var pane = sky.querySelector('.lake-pane[data-pane="' + nextPane + '"]');
            var shots = pane.querySelectorAll('.lake-shot');
            paintShot(shots[0], baseName, baseName ? 1 : 0);
            paintShot(shots[1], blendName, blendName ? scene.blendOpacity : 0);
            var prev = sky.querySelector('.lake-pane.is-on');
            revealPane(pane, prev, token);
            paneIndex = nextPane;
            shownKey = key;
            applyOverlays(scene, baseName);
            committedToken = token;
            markIdle();
        }).catch(function () {
            pendingLoads = Math.max(0, pendingLoads - 1);
            if (token === loadToken) committedToken = token;
            markIdle();
        });
    }

    function applyOverlays(scene, fileName) {
        var root = document.documentElement;
        root.setAttribute('data-sky-file', fileName || scene.baseFile || '');
        root.setAttribute('data-sky-weather', scene.kind || '');
        root.setAttribute('data-sky-tone', scene.tone || '');
        root.setAttribute('data-sky-phase', scene.phase || '');
        root.setAttribute('data-sky-sun', scene.sunSource || '');
        root.setAttribute('data-sky-bright', scene.bright ? '1' : '0');
        root.setAttribute('data-sky-veil', scene.veil || '');
        root.setAttribute('data-holiday', scene.holiday || '');
        var veil = document.getElementById('sky-veil');
        if (veil) {
            veil.classList.toggle('is-fog', scene.veil === 'fog');
            veil.classList.toggle('is-overcast', scene.veil === 'overcast');
        }
        var glow = document.getElementById('sky-glow');
        if (glow && !demoLock) glow.style.opacity = reducedMotion() ? '0' : String(scene.glow || 0);
        setCabinHoliday(scene.holiday || null);
        var glass = scene.precip === 'rain' ? 'rain' : (scene.precip === 'snow' ? 'snow' : 'clear');
        setWindowGlass(glass);
        syncPrecip(scene.precip);
        syncStorm(!!scene.storm);
        syncTouch(scene.touch || '');
    }

    var rippleTimer = null;

    function clearWeather() {
        var box = document.getElementById('rain-container');
        if (box) box.replaceChildren();
        if (rippleTimer) {
            clearInterval(rippleTimer);
            rippleTimer = null;
        }
    }

    function weatherLayer() {
        var box = document.getElementById('rain-container');
        if (box) {
            box.style.position = 'fixed';
            box.style.inset = '0';
            box.style.zIndex = '4';
            box.style.width = '100%';
            box.style.height = '100%';
            box.style.overflow = 'hidden';
            box.style.pointerEvents = 'none';
        }
        return box;
    }

    function spawnLayer(container, count, className, durationMin, durationSpan) {
        for (var i = 0; i < count; i++) {
            var drop = document.createElement('div');
            var duration = durationMin + Math.random() * durationSpan;
            drop.classList.add(className);
            drop.style.left = (Math.random() * 100) + '%';
            drop.style.top = '-10%';
            drop.style.animationDuration = duration + 's';
            drop.style.animationDelay = (-Math.random() * duration) + 's';
            container.appendChild(drop);
        }
    }

    function startRain() {
        var rainContainer = weatherLayer();
        if (!rainContainer) return;
        clearWeather();
        var rainLite = liteMode();
        spawnLayer(rainContainer, rainLite ? 28 : 70, 'rain-deep-bg', 0.8, 0.7);
        spawnLayer(rainContainer, rainLite ? 22 : 55, 'rain-mid', 0.5, 0.4);
        spawnLayer(rainContainer, rainLite ? 14 : 36, 'rain-fg', 0.28, 0.25);
        if (reducedMotion()) return;
        rippleTimer = setInterval(function () {
            var ripple = document.createElement('div');
            ripple.classList.add('perspective-ripple');
            ripple.style.left = (Math.random() * 100) + '%';
            var topPosition = 50 + (Math.random() * 50);
            ripple.style.top = topPosition + '%';
            var normalizedDepth = (topPosition - 50) / 50;
            var width = 8 + (normalizedDepth * 50);
            ripple.style.width = width + 'px';
            ripple.style.height = (width / (2.2 + normalizedDepth * 1.8)) + 'px';
            if (topPosition < 62) {
                ripple.style.opacity = '0.5';
                ripple.style.filter = 'blur(0.5px)';
            } else {
                ripple.style.opacity = '0.85';
                ripple.style.filter = 'none';
            }
            rainContainer.appendChild(ripple);
            setTimeout(function () { ripple.remove(); }, 650);
        }, rainLite ? 280 : 80);
    }

    function startSnow() {
        var rainContainer = weatherLayer();
        if (!rainContainer) return;
        clearWeather();
        if (reducedMotion()) return;
        var rainLite = liteMode();
        function flakes(count, className, durationMin, durationSpan) {
            for (var i = 0; i < count; i++) {
                var flake = document.createElement('div');
                var duration = durationMin + Math.random() * durationSpan;
                flake.classList.add(className);
                flake.style.left = (Math.random() * 100) + '%';
                flake.style.top = '-8%';
                flake.style.setProperty('--snow-drift', (Math.random() * 48 - 24) + 'px');
                flake.style.animationDuration = duration + 's';
                flake.style.animationDelay = (-Math.random() * duration) + 's';
                rainContainer.appendChild(flake);
            }
        }
        flakes(rainLite ? 40 : 90, 'snow-deep-bg', 9, 6);
        flakes(rainLite ? 28 : 70, 'snow-mid', 6, 5);
        flakes(rainLite ? 16 : 40, 'snow-fg', 4, 3);
    }

    function syncPrecip(mode) {
        var next = mode || '';
        if (next === activePrecip) return;
        activePrecip = next;
        if (next === 'rain') startRain();
        else if (next === 'snow') startSnow();
        else clearWeather();
    }

    function setCabinHoliday(key) {
        var cabin = document.getElementById('cabin-window');
        var wash = document.getElementById('window-holiday');
        document.documentElement.setAttribute('data-holiday', key || '');
        if (cabin) {
            HOLIDAY_KEYS.forEach(function (name) {
                cabin.classList.toggle('is-' + name, name === key);
            });
        }
        if (wash) {
            HOLIDAY_KEYS.forEach(function (name) {
                wash.classList.toggle('is-' + name, name === key);
            });
            wash.classList.toggle('is-on', Boolean(key));
        }
    }

    function setWindowGlass(kind) {
        var pane = document.getElementById('window-glass');
        if (!pane) return;
        pane.classList.remove('is-rain', 'is-frost', 'is-clear');
        if (kind === 'rain') pane.classList.add('is-rain');
        else if (kind === 'snow') pane.classList.add('is-frost');
        else pane.classList.add('is-clear');
    }

    function flashEl() {
        var el = document.getElementById('sky-flash');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'sky-flash';
        el.setAttribute('aria-hidden', 'true');
        document.body.appendChild(el);
        return el;
    }

    function bolt() {
        var flash = flashEl();
        flash.style.transition = 'opacity 100ms ease-out';
        flash.style.opacity = '0.38';
        setTimeout(function () {
            flash.style.transition = 'opacity 320ms ease-in';
            flash.style.opacity = '0.04';
        }, 140);
        setTimeout(function () {
            flash.style.transition = 'opacity 90ms ease-out';
            flash.style.opacity = '0.2';
        }, 480);
        setTimeout(function () {
            flash.style.transition = 'opacity 560ms ease-in';
            flash.style.opacity = '0';
        }, 640);
    }

    function syncStorm(on) {
        if (!on || reducedMotion()) {
            stormOn = false;
            if (stormTimer) {
                clearTimeout(stormTimer);
                stormTimer = null;
            }
            var flash = document.getElementById('sky-flash');
            if (flash) flash.style.opacity = '0';
            return;
        }
        if (stormOn) return;
        stormOn = true;
        function arm(delay) {
            stormTimer = setTimeout(function () {
                if (!stormOn || reducedMotion()) return;
                bolt();
                arm(12000 + Math.random() * 14000);
            }, delay);
        }
        arm(1600);
    }

    function touchLayer() {
        var el = document.getElementById('sky-touches');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'sky-touches';
        el.setAttribute('aria-hidden', 'true');
        document.body.appendChild(el);
        return el;
    }

    function stopBursts() {
        if (burstTimer) {
            clearTimeout(burstTimer);
            burstTimer = null;
        }
    }

    function clearTouches() {
        stopBursts();
        var box = document.getElementById('sky-touches');
        if (box) box.replaceChildren();
    }

    function spawnBats() {
        var box = touchLayer();
        var count = liteMode() ? 3 : 5;
        for (var i = 0; i < count; i++) {
            var bat = document.createElement('div');
            bat.className = 'sky-bat';
            bat.style.top = (8 + Math.random() * 26) + '%';
            bat.style.animationDuration = (18 + Math.random() * 14) + 's';
            bat.style.animationDelay = (-Math.random() * 22) + 's';
            bat.style.setProperty('--bat-y', (Math.random() * 36 - 18) + 'px');
            box.appendChild(bat);
        }
    }

    function spawnLeaves() {
        var box = touchLayer();
        var colors = ['#c4622d', '#d4a054', '#8d3b2a', '#e0b15a', '#a24b28'];
        var count = liteMode() ? 8 : 14;
        for (var i = 0; i < count; i++) {
            var leaf = document.createElement('div');
            leaf.className = 'sky-leaf';
            leaf.style.left = (Math.random() * 100) + '%';
            leaf.style.background = colors[i % colors.length];
            leaf.style.animationDuration = (12 + Math.random() * 10) + 's';
            leaf.style.animationDelay = (-Math.random() * 14) + 's';
            leaf.style.setProperty('--leaf-x', (Math.random() * 90 - 45) + 'px');
            box.appendChild(leaf);
        }
    }

    function spawnFireflies() {
        var box = touchLayer();
        var count = liteMode() ? 6 : 10;
        for (var i = 0; i < count; i++) {
            var fly = document.createElement('div');
            fly.className = 'sky-firefly';
            fly.style.left = (8 + Math.random() * 84) + '%';
            fly.style.top = (48 + Math.random() * 40) + '%';
            fly.style.animationDuration = (5 + Math.random() * 6) + 's';
            fly.style.animationDelay = (-Math.random() * 6) + 's';
            box.appendChild(fly);
        }
    }

    function spawnBurst() {
        var box = touchLayer();
        var x = 20 + Math.random() * 60;
        var y = 8 + Math.random() * 28;
        var colors = ['#f3d48a', '#f0a8ae', '#c5d7f2', '#f7f3e4'];
        var core = document.createElement('div');
        core.className = 'sky-burst';
        core.style.left = x + '%';
        core.style.top = y + '%';
        box.appendChild(core);
        setTimeout(function () { core.remove(); }, 1000);
        var n = 12;
        for (var i = 0; i < n; i++) {
            var spark = document.createElement('div');
            var ang = (Math.PI * 2 * i) / n;
            var dist = 26 + Math.random() * 42;
            spark.className = 'sky-spark';
            spark.style.left = x + '%';
            spark.style.top = y + '%';
            spark.style.background = colors[i % colors.length];
            spark.style.setProperty('--dx', (Math.cos(ang) * dist) + 'px');
            spark.style.setProperty('--dy', (Math.sin(ang) * dist) + 'px');
            box.appendChild(spark);
            (function (el) { setTimeout(function () { el.remove(); }, 1300); })(spark);
        }
    }

    function startFireworks() {
        stopBursts();
        function arm(first) {
            burstTimer = setTimeout(function () {
                if (activeTouch !== 'fireworks' || reducedMotion()) return;
                spawnBurst();
                arm(false);
            }, first ? 1400 : (9000 + Math.random() * 8000));
        }
        arm(true);
    }

    function syncTouch(name) {
        var next = name || '';
        if (next === activeTouch) return;
        activeTouch = next;
        clearTouches();
        if (reducedMotion() || !next) return;
        if (next === 'bats') spawnBats();
        else if (next === 'harvest') {
            spawnLeaves();
            spawnFireflies();
        } else if (next === 'fireworks') startFireworks();
        else if (next === 'hearts') spawnHearts();
        else if (next === 'shamrocks') spawnShamrocks();
        else if (next === 'sparkles') spawnSparkles();
    }

    function spawnHearts() {
        var box = touchLayer();
        var count = liteMode() ? 5 : 9;
        for (var i = 0; i < count; i++) {
            var floater = document.createElement('div');
            floater.className = 'sky-heart-float';
            floater.style.left = (8 + Math.random() * 84) + '%';
            floater.style.animationDuration = (14 + Math.random() * 10) + 's';
            floater.style.animationDelay = (-Math.random() * 16) + 's';
            floater.style.setProperty('--heart-x', (Math.random() * 36 - 18) + 'px');
            var heart = document.createElement('div');
            heart.className = 'sky-heart';
            heart.style.transform = 'rotate(45deg) scale(' + (0.7 + Math.random() * 0.6) + ')';
            floater.appendChild(heart);
            box.appendChild(floater);
        }
    }

    function spawnShamrocks() {
        var box = touchLayer();
        var count = liteMode() ? 6 : 11;
        for (var i = 0; i < count; i++) {
            var clover = document.createElement('div');
            clover.className = 'sky-shamrock';
            clover.style.left = (Math.random() * 100) + '%';
            clover.style.animationDuration = (16 + Math.random() * 12) + 's';
            clover.style.animationDelay = (-Math.random() * 18) + 's';
            clover.style.setProperty('--clover-x', (Math.random() * 50 - 25) + 'px');
            box.appendChild(clover);
        }
    }

    function spawnSparkles() {
        var box = touchLayer();
        var glow = document.createElement('div');
        glow.className = 'sky-birthday-glow';
        box.appendChild(glow);
        var count = liteMode() ? 8 : 14;
        for (var i = 0; i < count; i++) {
            var bit = document.createElement('div');
            bit.className = 'sky-sparkle';
            bit.style.left = (6 + Math.random() * 88) + '%';
            bit.style.top = (8 + Math.random() * 70) + '%';
            bit.style.animationDuration = (3.5 + Math.random() * 4) + 's';
            bit.style.animationDelay = (-Math.random() * 5) + 's';
            box.appendChild(bit);
        }
    }

    function placeForZone(tz) {
        if (tz && TZ_PLACES[tz]) {
            return { lat: TZ_PLACES[tz][0], lon: TZ_PLACES[tz][1], zone: tz };
        }
        return null;
    }

    function visitorZone() {
        try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        } catch (err) {
            return '';
        }
    }

    function visitorPlace() {
        var tz = visitorZone();
        var known = placeForZone(tz);
        if (known) return known;
        if (!tz) return { lat: HOME.lat, lon: HOME.lon, zone: HOME.zone };
        var offsetHours = -new Date().getTimezoneOffset() / 60;
        var lon = Math.max(-180, Math.min(180, Math.round(offsetHours * 15)));
        return { lat: 39.5, lon: lon, zone: tz };
    }

    function readCache() {
        try {
            var parsed = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
            if (!parsed || typeof parsed.code !== 'number' || !parsed.at) return null;
            if (Date.now() - parsed.at > CACHE_MS) return null;
            return parsed;
        } catch (err) {
            return null;
        }
    }

    function writeCache(obs) {
        try {
            sessionStorage.setItem(CACHE_KEY, JSON.stringify(obs));
        } catch (err) {}
    }

    function parseObservation(data) {
        var current = data && data.current;
        var daily = data && data.daily;
        var code = current && current.weather_code;
        if (typeof code !== 'number') throw new Error('weather');
        var sunrises = (daily && daily.sunrise) || [];
        var sunsets = (daily && daily.sunset) || [];
        var isDay = typeof current.is_day === 'number' ? current.is_day === 1 : null;
        return {
            code: code,
            isDay: isDay,
            sunrise: unixMs(sunrises[0]),
            sunset: unixMs(sunsets[0]),
            nextSunrise: unixMs(sunrises[1]),
            at: Date.now()
        };
    }

    function weatherUrl(lat, lon) {
        return 'https://api.open-meteo.com/v1/forecast?latitude=' +
            round2(lat).toFixed(2) + '&longitude=' + round2(lon).toFixed(2) +
            '&current=weather_code,is_day&daily=sunrise,sunset&forecast_days=2' +
            '&timeformat=unixtime&timezone=auto';
    }

    function fetchWeather(lat, lon, precise) {
        var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = setTimeout(function () {
            if (ctrl) ctrl.abort();
        }, FETCH_MS);
        var options = ctrl ? { signal: ctrl.signal } : undefined;
        return fetch(weatherUrl(lat, lon), options).then(function (res) {
            clearTimeout(timer);
            if (!res.ok) throw new Error('weather');
            return res.json();
        }).then(function (data) {
            var obs = parseObservation(data);
            obs.lat = round2(lat);
            obs.lon = round2(lon);
            obs.precise = !!precise;
            obs.zone = precise ? '' : visitorPlace().zone;
            if (!precise && lastObs && lastObs.precise && (Date.now() - lastObs.at) < CACHE_MS) {
                return lastObs;
            }
            obs.at = Date.now();
            writeCache(obs);
            return obs;
        }).catch(function (err) {
            clearTimeout(timer);
            throw err;
        });
    }

    function permissionState() {
        return new Promise(function (resolve) {
            var done = false;
            function finish(value) {
                if (done) return;
                done = true;
                resolve(value);
            }
            setTimeout(function () { finish('unknown'); }, 800);
            if (!navigator.permissions || !navigator.permissions.query) {
                finish('unknown');
                return;
            }
            navigator.permissions.query({ name: 'geolocation' }).then(function (status) {
                finish((status && status.state) || 'unknown');
            }).catch(function () { finish('unknown'); });
        });
    }

    function notePlace(place, precise) {
        var root = document.documentElement;
        root.setAttribute('data-sky-place', precise ? 'precise' : (place && place.zone) || '');
        if (place) {
            root.setAttribute('data-sky-lat', String(round2(place.lat)));
            root.setAttribute('data-sky-lon', String(round2(place.lon)));
        }
    }

    function hideLocateButton() {
        var button = document.getElementById('sky-locate');
        if (button) button.remove();
    }

    function showLocateButton() {
        if (document.getElementById('sky-locate')) return;
        if (isAdmin() || skyHold) return;
        var button = document.createElement('button');
        button.type = 'button';
        button.id = 'sky-locate';
        button.textContent = 'Use my location';
        if (!document.querySelector('header.sub-head')) button.classList.add('is-top');
        button.addEventListener('click', function () {
            if (!navigator.geolocation) {
                button.textContent = 'Location unavailable';
                return;
            }
            button.disabled = true;
            button.textContent = 'Finding you…';
            requestFix(true);
        });
        document.body.appendChild(button);
    }

    function locateFailed(err) {
        var button = document.getElementById('sky-locate');
        if (!button) return;
        button.disabled = false;
        button.textContent = err && err.code === 1 ? 'Location blocked' : 'Location unavailable';
    }

    function paintFetched(obs) {
        if (!obs || skyHold || demoLock) return;
        if (!obs.precise && lastObs && lastObs.precise) return;
        notePlace({ lat: obs.lat, lon: obs.lon, zone: obs.zone }, !!obs.precise);
        paintLiveSky(obs);
    }

    function useZoneWeather() {
        var place = visitorPlace();
        notePlace(place, false);
        var cached = readCache();
        if (cached && !cached.precise && cached.zone === place.zone) {
            paintLiveSky(cached);
            return;
        }
        fetchWeather(place.lat, place.lon, false).then(paintFetched).catch(function () {
            paintLiveSky(lastObs);
        });
    }

    function requestFix(fromClick) {
        if (!navigator.geolocation) {
            if (fromClick) locateFailed();
            else useZoneWeather();
            return;
        }
        var myToken = ++lateFixToken;
        var softDone = false;
        var timer = null;
        if (!fromClick) {
            timer = setTimeout(function () {
                softDone = true;
                if (myToken !== lateFixToken) return;
                if (lastObs && lastObs.precise) return;
                useZoneWeather();
            }, LOCATE_SOFT_MS);
        }
        navigator.geolocation.getCurrentPosition(function (pos) {
            if (timer) clearTimeout(timer);
            if (myToken !== lateFixToken) return;
            fetchWeather(pos.coords.latitude, pos.coords.longitude, true).then(function (obs) {
                if (myToken !== lateFixToken) return;
                hideLocateButton();
                paintFetched(obs);
            }).catch(function () {
                if (fromClick) locateFailed();
                else if (!softDone) useZoneWeather();
            });
        }, function (err) {
            if (timer) clearTimeout(timer);
            if (myToken !== lateFixToken) return;
            if (fromClick) locateFailed(err);
            else if (!softDone) useZoneWeather();
        }, { enableHighAccuracy: false, timeout: 10000, maximumAge: fromClick ? 0 : 5 * 60 * 1000 });
    }

    function beginLocation() {
        if (skyHold || isAdmin()) return;
        permissionState().then(function (state) {
            if (skyHold) return;
            if (state === 'granted' && navigator.geolocation) {
                hideLocateButton();
                var cached = readCache();
                if (cached && cached.precise) {
                    paintLiveSky(cached);
                    if (!usableSun(cached, nowDate())) requestFix(false);
                    return;
                }
                requestFix(false);
                return;
            }
            showLocateButton();
            useZoneWeather();
        });
    }

    function refreshWeather() {
        if (!live || skyHold || demoLock) return;
        permissionState().then(function (state) {
            if (skyHold || demoLock) return;
            if (state === 'granted' && navigator.geolocation) requestFix(false);
            else useZoneWeather();
        });
    }

    function nextClockBoundary(now) {
        var hour = now.getHours();
        var next = new Date(now.getTime());
        next.setSeconds(1, 0);
        if (hour < 6) next.setHours(6);
        else if (hour < 19) next.setHours(19);
        else {
            next.setDate(next.getDate() + 1);
            next.setHours(6);
        }
        return next.getTime();
    }

    function scheduleWake(scene) {
        if (sunTimer) {
            clearTimeout(sunTimer);
            sunTimer = null;
        }
        if (!live || skyHold) return;
        var now = nowDate();
        var t = now.getTime();
        var candidates = [];
        var midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
        candidates.push(midnight.getTime());
        candidates.push(nextClockBoundary(now));
        if (now.getMonth() === 11 && now.getDate() === 31 && now.getHours() < 18) {
            candidates.push(new Date(now.getFullYear(), 11, 31, 18, 0, 1).getTime());
        }
        var sun = usableSun(lastObs, now);
        if (sun) {
            [sun.sunrise - TWILIGHT_MS, sun.sunrise, sun.sunrise + TWILIGHT_MS,
                sun.sunset - TWILIGHT_MS, sun.sunset, sun.sunset + TWILIGHT_MS,
                sun.nextSunrise].forEach(function (stamp) {
                if (stamp && stamp > t) candidates.push(stamp + 400);
            });
        }
        var upcoming = candidates.filter(function (stamp) { return stamp > t + 400; });
        upcoming.sort(function (a, b) { return a - b; });
        var wait = (upcoming[0] || (t + 30 * 60 * 1000)) - t;
        if (scene && (scene.phase === 'dawn' || scene.phase === 'dusk')) {
            wait = Math.min(wait, 45000);
        }
        wait = Math.max(1000, Math.min(wait, 6 * 60 * 60 * 1000));
        sunTimer = setTimeout(function () {
            if (!live || skyHold || demoLock) return;
            paintLiveSky(lastObs);
            if (!usableSun(lastObs, nowDate())) refreshWeather();
        }, wait);
    }

    function paintLiveSky(obs) {
        if (clockTimer) {
            clearTimeout(clockTimer);
            clockTimer = null;
        }
        if (obs) lastObs = obs;
        if (skyHold || demoLock) return;
        var scene = describeSky(nowDate(), lastObs);
        renderScene(scene);
        scheduleWake(scene);
    }

    function wakeUp() {
        if (!live || skyHold || demoLock) return;
        paintLiveSky(lastObs);
        var cache = readCache();
        var weatherOld = !cache || (Date.now() - cache.at > 2 * 60 * 1000);
        if (weatherOld || !usableSun(lastObs, nowDate())) refreshWeather();
    }

    function parseOverride(raw) {
        if (!raw) return null;
        var key = String(raw).toLowerCase().replace(/\s+/g, '-');
        var map = {
            'rain-day': { file: 'lake rainy day.jpg', weather: 'rain' },
            'rain-night': { file: 'lake rainy night.jpg', weather: 'rain' },
            'snow-day': { file: 'lake snowy day.jpg', weather: 'snow' },
            'snow-night': { file: 'lake snowy night.jpg', weather: 'snow' },
            day: { file: 'lake day.jpg', weather: 'clear' },
            night: { file: 'lake night.jpg', weather: 'clear' }
        };
        if (map[key]) return map[key];
        var holiday = holidayById(key);
        if (holiday) return { file: holiday.file, weather: 'holiday', holiday: holiday };
        return null;
    }

    function currentSkyKey() {
        return new URLSearchParams(location.search).get('sky') || '';
    }

    function skyHref(page, key) {
        return page + '?preview=1&sky=' + encodeURIComponent(key);
    }

    function holdForPreview() {
        skyHold = true;
        live = false;
        demoLock = false;
        dawnToken++;
        if (sunTimer) {
            clearTimeout(sunTimer);
            sunTimer = null;
        }
        if (clockTimer) {
            clearTimeout(clockTimer);
            clockTimer = null;
        }
        hideLocateButton();
    }

    function showOverride(parsed) {
        holdForPreview();
        renderScene(sceneFromOverride(parsed));
    }

    function animateDawn() {
        holdForPreview();
        demoLock = true;
        var myDawn = dawnToken;
        var scene = {
            baseFile: 'lake night.jpg',
            blendFile: 'lake day.jpg',
            blendOpacity: 0,
            glow: 0,
            veil: '',
            precip: null,
            storm: false,
            touch: '',
            holiday: '',
            tone: 'night',
            bright: false,
            phase: 'dawn',
            sunSource: 'preview',
            kind: 'clear'
        };
        renderScene(scene);
        whenIdle().then(function () {
            var start = performance.now();
            var dur = reducedMotion() ? 0 : 4800;
            function step(t) {
                if (myDawn !== dawnToken) return;
                var p = dur === 0 ? 1 : Math.min(1, (t - start) / dur);
                var eased = p * p * (3 - 2 * p);
                updateBlendOpacity(eased);
                var glow = document.getElementById('sky-glow');
                if (glow) glow.style.opacity = reducedMotion() ? '0' : String(Math.sin(eased * Math.PI) * 0.9);
                document.documentElement.setAttribute('data-sky-phase', p < 1 ? 'dawn' : 'day');
                document.documentElement.setAttribute('data-sky-bright', eased > 0.35 ? '1' : '0');
                if (p < 1) requestAnimationFrame(step);
                else demoLock = false;
            }
            requestAnimationFrame(step);
        });
    }

    function mountPreviewDock() {
        var params = new URLSearchParams(location.search);
        if (!params.has('preview') && !params.has('sky')) return;
        if (document.getElementById('sky-preview-dock')) return;

        var current = currentSkyKey();
        var dock = document.createElement('div');
        dock.id = 'sky-preview-dock';
        dock.setAttribute('role', 'navigation');
        dock.setAttribute('aria-label', 'Sky preview');

        var select = document.createElement('select');
        select.setAttribute('aria-label', 'Sky');
        SKY_PRESETS.forEach(function (preset) {
            var option = document.createElement('option');
            option.value = preset.key;
            option.textContent = preset.label;
            if (preset.key === current) option.selected = true;
            select.appendChild(option);
        });

        var pages = document.createElement('div');
        pages.className = 'sky-preview-pages';
        function paintLinks(key) {
            pages.replaceChildren();
            PREVIEW_PAGES.forEach(function (page) {
                var link = document.createElement('a');
                var file = location.pathname.split('/').pop() || 'index.html';
                link.href = skyHref(page.href, key || 'day');
                link.textContent = page.label;
                if (file === page.href) link.setAttribute('aria-current', 'page');
                pages.appendChild(link);
            });
        }
        paintLinks(current || 'day');

        function goSky(key) {
            var parsed = parseOverride(key);
            if (!parsed) return;
            try {
                var url = new URL(location.href);
                url.searchParams.set('preview', '1');
                url.searchParams.set('sky', key);
                history.replaceState(null, '', url);
            } catch (err) {}
            select.value = key;
            paintLinks(key);
            showOverride(parsed);
        }
        select.addEventListener('change', function () { goSky(select.value); });

        var prev = document.createElement('button');
        prev.type = 'button';
        prev.textContent = 'Prev';
        var next = document.createElement('button');
        next.type = 'button';
        next.textContent = 'Next';
        function step(dir) {
            var i = SKY_PRESETS.findIndex(function (p) { return p.key === (select.value || current); });
            if (i < 0) i = 0;
            goSky(SKY_PRESETS[(i + dir + SKY_PRESETS.length) % SKY_PRESETS.length].key);
        }
        prev.addEventListener('click', function () { step(-1); });
        next.addEventListener('click', function () { step(1); });

        var dawn = document.createElement('button');
        dawn.type = 'button';
        dawn.textContent = 'Play dawn';
        dawn.addEventListener('click', animateDawn);

        dock.append(prev, select, next, dawn, pages);
        document.body.appendChild(dock);
    }

    function isAdmin() {
        return /\/admin(\/|$)/.test(location.pathname);
    }

    function bindWakeEvents() {
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState !== 'visible') return;
            if (Date.now() - bootAt < 1500) return;
            wakeUp();
        });
        window.addEventListener('pageshow', function () {
            if (Date.now() - bootAt < 1500) return;
            wakeUp();
        });
    }

    function boot() {
        bootAt = Date.now();
        var override = parseOverride(new URLSearchParams(location.search).get('sky'));
        if (override) {
            showOverride(override);
            mountPreviewDock();
            return;
        }
        live = true;
        mountPreviewDock();
        var cached = readCache();
        if (cached) paintLiveSky(cached);
        else {
            clockTimer = setTimeout(function () {
                clockTimer = null;
                if (loadToken === committedToken) paintLiveSky(null);
            }, CLOCK_HOLD_MS);
        }
        beginLocation();
        bindWakeEvents();
    }

    window.easterSunday = easterSunday;
    window.TalonSky = {
        presets: SKY_PRESETS,
        windows: HOLIDAYS.map(function (holiday) {
            return { id: holiday.id, window: holiday.window, file: holiday.file, touch: holiday.touch || '' };
        }),
        holidayOn: function (date) {
            var when = date instanceof Date ? date : new Date(date);
            var holiday = matchHoliday(when);
            return holiday ? holiday.id : '';
        },
        easterSunday: easterSunday,
        thanksgiving: usThanksgiving,
        weatherKind: weatherKind,
        sunPhase: sunPhase,
        placeForZone: placeForZone,
        visitorPlace: visitorPlace,
        whenIdle: whenIdle,
        preview: function (key) {
            var parsed = parseOverride(key);
            if (!parsed) return Promise.resolve();
            showOverride(parsed);
            return whenIdle();
        },
        setClock: function (ms) {
            clockShift = ms == null ? null : Number(ms);
            if (!skyHold) paintLiveSky(lastObs);
        },
        playDawn: animateDawn
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
