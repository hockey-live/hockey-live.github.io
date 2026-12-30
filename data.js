(function (root) {
    'use strict';
    var base = String.fromCharCode(104,116,116,112,115,58,47,47,111,110,104,111,99,107,101,121,46,116,118,47);
    // Google serves the live schedule; GitHub Pages keeps a backup copy.
    var githubPages = /(^|\.)github\.io$/i.test(window.location.hostname);
    var googleSchedule = 'https://script.google.com/macros/s/AKfycbzw-28vq5iRmMn-6Kv-70lz4mqya6H_JFJIxfyEOouVmWiF6W2h814w63rx9NaI48Do/exec';
    var scheduleRequestId = 0;
    var khlTrial = /(?:^|[?&])khl-test=matchora(?:&|$)/.test(window.location.search || '');
    function clean(value) { return (value || '').replace(/\s+/g, ' ').trim(); }
    function sourceGroupLabel(value) {
        var group = clean(value).replace(/:$/, '');
        if (!group) { return 'Other'; }
        return group.replace(/\b[a-z]/g, function (letter) { return letter.toUpperCase(); });
    }
    // Hidden at the user's request after playback checks: plytvme, alieztv, mtchor, sportpl, fluidtv, tvkaista.
    // Checked, not working: freestr, hlsst, xstream, streamc, ddlive, ppvst, timstr (no video or audio).
    // Checked: lovecdn, kscope, and vidcdn play video without sound; hidden pending investigation.
    // Not checked yet (no available broadcasts): asiria, rutube; try again next time.
    // Other providers below were previously blocked after playback failures.
    var temporarilyDisabledSource = /(?:^|[^a-z0-9])(?:freestr|hlsst|xstream|streamc|plytvme|alieztv|mtchor|sportpl|fluidtv|tvkaista|ddlive|ppvst|timstr|lovecdn|kscope|vidcdn|asiria|rutube|vertex|nexast|korast|streamd|streammd|strmfr|xyzstr|embdm|spguru|tiesraides)(?:$|[^a-z0-9])/i;
    var reedstrSource = /(?:^|[^a-z0-9])reedstr(?:$|[^a-z0-9])/i;
    function androidRemoteDevice(nav) {
        var ua = nav.userAgent || '';
        return /Android/i.test(ua) && (/android[ -]?tv|google[ -]?tv|\bAFT[A-Z0-9]+\b|\b(?:MiTV|MiBox|MiStick|MDZ-\d\w*|Xiaomi TV Stick)\b/i.test(ua) ||
            (!/Tablet/i.test(ua) && nav.maxTouchPoints === 0));
    }
    var isAndroid = /Android/i.test((window.navigator || {}).userAgent || '');
    var isAndroidRemote = androidRemoteDevice(window.navigator || {});
    function recognizedTelevision(ua) {
        return !!(window.tizen || isAndroidRemote || /tizen|smart[- ]?tv|android[ -]?tv|google[ -]?tv|web[o0]s|netcast|hbbtv|bravia|crkey|shield android tv|\bAFT[A-Z0-9]+\b/i.test(ua));
    }
    function recognizedPhone() {
        var nav = window.navigator || {};
        var ua = nav.userAgent || '';
        if (recognizedTelevision(ua)) { return false; }
        if (/\b(iPhone|iPad|iPod)\b/i.test(ua)) { return true; }
        if (/Macintosh/i.test(ua) && (nav.maxTouchPoints || 0) > 1) { return true; }
        return /\bAndroid\b/i.test(ua) && (nav.maxTouchPoints || 0) > 0;
    }
    var allowReedstr = recognizedPhone();
    var isTelevision = recognizedTelevision((window.navigator || {}).userAgent || '');
    var developerModeAvailable = allowReedstr || isTelevision;
    var phoneSourceTrial = allowReedstr && /(?:^|[?&])phone-test=1(?:&|$)/.test(window.location.search || '');
    var phoneApprovedLabels = /^(?:mtchor|lovecdn|vidcdn)$/i;
    var mobilePlayerOverrides = /^(?:rutube|slevel)$/i;
    function mobileTrialTarget(label, url) {
        if (!allowReedstr || !phoneSourceTrial || !mobilePlayerOverrides.test(label) || url.indexOf(base) !== 0) { return null; }
        var target = playerFromLink(url);
        if (!target || target.type !== 'embedded') { return null; }
        if (/^slevel$/i.test(label) && /^https:\/\/embedded\.slevel\.ru\/translations\//i.test(target.url)) { return target; }
        if (/^rutube$/i.test(label)) {
            var rutube = /^https:\/\/(?:www\.)?rutube\.ru\/(?:play\/embed|video)\/([a-f0-9]{32})(?:[/?#]|$)/i.exec(target.url);
            if (rutube) { return {type:'embedded', url:'https://rutube.ru/play/embed/' + rutube[1] + '/'}; }
        }
        return null;
    }
    function requiresServer(url) {
        if (!githubPages || /\.(?:m3u8|mp4|mpd)(?:\?|$)/i.test(url)) { return false; }
        var target = playerFromLink(url);
        return !target || (target.type !== 'direct' && hasDirectAdapter(target.url));
    }
    function normallyVisibleSource(regularLink, label, identity) {
        if (!regularLink || (!allowReedstr && reedstrSource.test(identity))) { return false; }
        var mobileApproved = allowReedstr && phoneApprovedLabels.test(label) && !/\bspguru\b/i.test(identity);
        return mobileApproved || !temporarilyDisabledSource.test(identity);
    }
    function localTime(value) {
        var match = /^(\d{1,2}):(\d{2})$/.exec(clean(value));
        if (!match) { return clean(value); }
        var total = parseInt(match[1], 10) * 60 + parseInt(match[2], 10) - new Date().getTimezoneOffset();
        total = ((total % 1440) + 1440) % 1440;
        var hours = Math.floor(total / 60);
        var minutes = total % 60;
        return (hours < 10 ? '0' : '') + hours + ':' + (minutes < 10 ? '0' : '') + minutes;
    }
    function timezoneLabel() {
        var offset = -new Date().getTimezoneOffset();
        var sign = offset >= 0 ? '+' : '-';
        var absoluteOffset = Math.abs(offset);
        var hours = Math.floor(absoluteOffset / 60);
        var minutes = absoluteOffset % 60;
        return 'UTC' + sign + hours + (minutes ? ':' + (minutes < 10 ? '0' : '') + minutes : '');
    }
    function decodeSchedule(bytes) {
        var upper = '\u0402\u0403\u201a\u0453\u201e\u2026\u2020\u2021\u20ac\u2030\u0409\u2039\u040a\u040c\u040b\u040f\u0452\u2018\u2019\u201c\u201d\u2022\u2013\u2014\ufffd\u2122\u0459\u203a\u045a\u045c\u045b\u045f\u00a0\u040e\u045e\u0408\u00a4\u0490\u00a6\u00a7\u0401\u00a9\u0404\u00ab\u00ac\u00ad\u00ae\u0407\u00b0\u00b1\u0406\u0456\u0491\u00b5\u00b6\u00b7\u0451\u2116\u0454\u00bb\u0458\u0405\u0455\u0457';
        var decoded = [];
        for (var byteIndex = 0; byteIndex < bytes.length; byteIndex += 1) {
            var value = bytes[byteIndex];
            decoded.push(value < 128 ? String.fromCharCode(value) : value < 192 ? upper.charAt(value - 128) : String.fromCharCode(1040 + value - 192));
        }
        return decoded.join('');
    }
    function absolute(value, origin) {
        if (!value || /^(javascript|data|file):/i.test(value)) { return ''; }
        // MSX on older Tizen models sometimes creates an <a> element but
        // never resolves its relative href against <base>. Resolve ordinary
        // schedule links ourselves before using the DOM fallback.
        var raw = String(value).replace(/&amp;/gi, '&').replace(/^\s+|\s+$/g, '');
        if (/^https?:\/\//i.test(raw)) { return raw; }
        if (/^\/\//.test(raw)) { return 'https:' + raw; }
        var baseUrl = origin || base;
        var host = /^(https?:\/\/[^/]+)/i.exec(baseUrl);
        if (!host) { return ''; }
        if (raw.charAt(0) === '/') { return host[1] + raw; }
        if (/^[^?#]+(?:\?[^#]*)?(?:#.*)?$/.test(raw)) {
            return baseUrl.replace(/[^/]*$/, '') + raw;
        }
        var doc = document.implementation.createHTMLDocument('');
        var baseNode = doc.createElement('base');
        baseNode.href = baseUrl;
        doc.head.appendChild(baseNode);
        var anchor = doc.createElement('a');
        anchor.href = raw;
        return /^https?:/.test(anchor.href) ? anchor.href : '';
    }
    function playerFromLink(url) {
        if (/^https:\/\/sportplus\.watch\/hockey\//i.test(url)) {
            return {type:'embedded', url:url};
        }
        var youtube = new RegExp(String.fromCharCode(94,104,116,116,112,115,58,92,47,92,47,111,110,104,111,99,107,101,121,92,46,116,118,92,47,110,112,95,121,111,117,116,117,98,101,92,46,112,104,112,92,63,99,104,97,110,110,101,108,61,40,91,65,45,90,97,45,122,48,45,57,95,45,93,123,49,49,125,41,36),"i").exec(url);
        if (youtube) {
            return {type:'embedded', url:'https://www.youtube-nocookie.com/embed/' + youtube[1] + '?autoplay=1&playsinline=1&controls=1&rel=0&enablejsapi=1&mute=0'};
        }
        var vk = new RegExp(String.fromCharCode(94,104,116,116,112,115,58,92,47,92,47,111,110,104,111,99,107,101,121,92,46,116,118,92,47,110,112,95,118,107,92,46,112,104,112,92,63,99,104,97,110,110,101,108,61,40,91,94,35,93,43,41,36),"i").exec(url);
        if (vk) {
            var vkChannel;
            try { vkChannel = decodeURIComponent(vk[1]); } catch (error) { return null; }
            var vkParts = /^(-?\d+)&id=(\d+)$/.exec(vkChannel);
            if (vkParts) {
                return {type:'embedded', url:'https://vk.com/video_ext.php?oid=' + vkParts[1] + '&id=' + vkParts[2] + '&hd=2&autoplay=1'};
            }
        }
        var webcaster = new RegExp(String.fromCharCode(94,104,116,116,112,115,58,92,47,92,47,111,110,104,111,99,107,101,121,92,46,116,118,92,47,110,112,95,119,101,98,99,97,115,116,101,114,92,46,112,104,112,92,63,99,104,97,110,110,101,108,61,40,91,94,35,93,43,41,36),"i").exec(url);
        if (webcaster) {
            var webcasterChannel;
            try { webcasterChannel = decodeURIComponent(webcaster[1]); } catch (error) { return null; }
            if (/^[a-z0-9_\-/]+$/i.test(webcasterChannel)) {
                return {type:'embedded', url:prepareWcaster('https://www.webcaster.pro/iframe/feed/start/' + webcasterChannel)};
            }
        }
        var match = new RegExp(String.fromCharCode(94,104,116,116,112,115,58,92,47,92,47,111,110,104,111,99,107,101,121,92,46,116,118,92,47,110,112,95,40,63,58,115,116,114,101,97,109,52,48,48,124,119,101,98,99,97,115,116,101,114,41,92,46,112,104,112,92,63,99,104,97,110,110,101,108,61,40,46,43,41,36),"i").exec(url);
        if (!match) { return null; }
        var channel = match[1];
        if (/^(?:%2f%2f|https?%3a)/i.test(channel)) {
            try { channel = decodeURIComponent(channel); } catch (error) { return null; }
        }
        if (!/^(https?:)?\/\//i.test(channel)) { return null; }
        var target = absolute(channel, base);
        if (!target || new RegExp(String.fromCharCode(94,104,116,116,112,115,63,58,92,47,92,47,40,119,119,119,92,46,41,63,111,110,104,111,99,107,101,121,92,46,116,118,40,63,58,91,47,58,93,124,36,41),"i").test(target)) { return null; }
        return {type:/\.(m3u8|mp4|mpd)(\?|$)/i.test(target) ? 'direct' : 'embedded', url:target};
    }
    function khlTrialSource(league, label, url) {
        if (!khlTrial || !/^(?:KHL|КХЛ)$/i.test(league) || !/^mtchor$/i.test(label)) { return false; }
        var target = playerFromLink(url);
        return !!target && target.type === 'embedded' && /^https:\/\/matchora\.st\/embed\/channel\/\d+\/?$/i.test(target.url);
    }
    function hasDirectAdapter(url) {
        return /^https:\/\/(?:wikisport\.info|xstream\.st|matchora\.to)\//i.test(url);
    }
    function decodeStreamValue(value) {
        return (value || '')
            .replace(/\\u([0-9a-f]{4})/gi, function (_, hex) { return String.fromCharCode(parseInt(hex, 16)); })
            .replace(/\\x([0-9a-f]{2})/gi, function (_, hex) { return String.fromCharCode(parseInt(hex, 16)); })
            .replace(/\\\//g, '/')
            .replace(/\\"/g, '"')
            .replace(/&amp;/gi, '&');
    }
    function directStreamFromHtml(html, origin) {
        var candidates = [];
        var normalized = decodeStreamValue(html || '');
        var pattern = /(?:https?:)?\/\/[^\"'<>\\\s]+\.(?:m3u8|mp4|mpd)(?:\?[^\"'<>\\\s]*)?/ig;
        var match;
        while ((match = pattern.exec(normalized))) {
            var candidate = absolute(match[0], origin);
            if (candidate && candidates.indexOf(candidate) < 0) { candidates.push(candidate); }
        }
        var relativePattern = /(?:[\"'(=\s])((?:\/|\.\/)[^\"'<>\\\s]+\.(?:m3u8|mp4|mpd)(?:\?[^\"'<>\\\s]*)?)/ig;
        while ((match = relativePattern.exec(normalized))) {
            var relativeCandidate = absolute(match[1], origin);
            if (relativeCandidate && candidates.indexOf(relativeCandidate) < 0) { candidates.push(relativeCandidate); }
        }
        for (var index = 0; index < candidates.length; index += 1) {
            if (/\.m3u8(?:\?|$)/i.test(candidates[index])) { return {type:'direct', url:candidates[index]}; }
        }
        if (candidates.length) { return {type:'direct', url:candidates[0]}; }
        return null;
    }
    function prepareWcaster(url) {
        if (!/^https:\/\/(?:www\.)?webcaster\.pro\/iframe\/feed\/start\//i.test(url)) { return url; }
        var parts = url.split('?');
        var query = parts.length > 1 ? parts.slice(1).join('?') : '';
        var values = [];
        query.split('&').forEach(function (item) {
            if (!item || /^(?:width|height|iframe_width|iframe_height|autostart|muted|autostart_with_sound)=/i.test(item)) { return; }
            values.push(item);
        });
        var width = Math.max(1, Math.round(root.innerWidth || document.documentElement.clientWidth || 1280));
        var height = Math.max(1, Math.round(root.innerHeight || document.documentElement.clientHeight || 720));
        values.push('width=' + width, 'height=' + height, 'iframe_width=' + width, 'iframe_height=' + height, 'autostart=1', 'autostart_with_sound=true', 'muted=0');
        return url.replace(/^https:\/\/(?:www\.)?webcaster\.pro/i, 'https://www.webcaster.pro').split('?')[0] + '?' + values.join('&');
    }
    function resolveProvider(html, origin) {
        if (/^https:\/\/matchora\.to\//i.test(origin)) {
            var matchoraStream = directStreamFromHtml(html, origin);
            if (matchoraStream) { return matchoraStream; }
            try {
                return resolvePlayer(html, origin);
            } catch (error) {
                throw new Error('Matchora не отдал прямой HLS-поток и не показал вложенный плеер. Поток создаётся скриптом или защищён авторизацией.');
            }
        }
        if (/^https:\/\/xstream\.st\//i.test(origin)) {
            var match = /\bconst\s+streamUrls\s*=\s*(\[[^\r\n;]{1,20000}\])\s*;/.exec(html);
            if (match) {
                var urls = JSON.parse(match[1]);
                for (var index = 0; index < urls.length; index += 1) {
                    if (typeof urls[index] !== 'string') { continue; }
                    var mediaUrl = absolute(urls[index], origin);
                    if (/^https:\/\/.+\.m3u8(?:\?|$)/i.test(mediaUrl)) { return {type:'direct', url:mediaUrl}; }
                }
            }
        }
        if (/^https:\/\/wikisport\.info\//i.test(origin)) {
            var target = resolvePlayer(html, origin);
            if (/^https:\/\/xstream\.st\//i.test(target.url)) { return target; }
        }
        throw new Error('Прямой поток freestr не найден. Выберите VK Live или другой источник.');
    }
    function resolvePlayer(html, origin) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var media = doc.querySelector('video[src], video source[src]');
        var mediaUrl = media && absolute(media.getAttribute('src'), origin);
        if (mediaUrl && /\.(m3u8|mp4|mpd)(\?|$)/i.test(mediaUrl)) { return {type:'direct', url:mediaUrl}; }
        var frames = doc.querySelectorAll('iframe[src]');
        for (var frameIndex = 0; frameIndex < frames.length; frameIndex += 1) {
            var frame = frames[frameIndex];
            var url = absolute(frame.getAttribute('src'), origin);
            var width = parseInt(frame.getAttribute('width'), 10);
            var height = parseInt(frame.getAttribute('height'), 10);
            var fullscreen = frame.hasAttribute('allowfullscreen') || frame.hasAttribute('webkitallowfullscreen') || frame.hasAttribute('mozallowfullscreen');
            if (!url || new RegExp(String.fromCharCode(94,104,116,116,112,115,63,58,92,47,92,47,40,119,119,119,92,46,41,63,111,110,104,111,99,107,101,121,92,46,116,118,40,63,58,91,47,58,93,124,36,41),"i").test(url)) { continue; }
            if (frame.hasAttribute('hidden') || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(frame.getAttribute('style') || '')) { continue; }
            if ((width >= 300 && height >= 200) || (fullscreen && !(width < 100 || height < 100)) || (isNaN(width) && isNaN(height))) { return {type:'embedded', url:prepareWcaster(url)}; }
        }
        throw new Error('В странице источника не найден поддерживаемый плеер. Выберите другой источник.');
    }
    function prioritizeSourceGroups(sources) {
        var russian = [], other = [], rest = [];
        for (var index = 0; index < sources.length; index += 1) {
            var source = sources[index];
            var group = source.group || 'Other';
            (group === 'Russian' ? russian : group === 'Other' ? other : rest).push(source);
        }
        return russian.concat(other, rest);
    }
    function parseSchedule(html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        if (!doc.querySelector('#gametable')) { throw new Error('Сайт не вернул расписание. Возможно, требуется проверка доступа или изменился формат.'); }
        var rows = doc.querySelectorAll('#gametable tr.game');
        var games = [];
        var leagueSections = [];
        for (var rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
            var row = rows[rowIndex];
            var cells = row.querySelectorAll('td');
            if (cells.length < 2) { continue; }
            var titleCell = cells[1].cloneNode(true);
            var extra = titleCell.querySelector('.gamelinks');
            if (extra) { extra.parentNode.removeChild(extra); }
            var section = row.parentNode;
            var leagueKey = leagueSections.indexOf(section);
            if (leagueKey < 0) { leagueKey = leagueSections.length; leagueSections.push(section); }
            var leagueNode = section.querySelector('tr:not(.game) b');
            var league = leagueNode ? clean(leagueNode.textContent) : 'Хоккей';
            var linksBox = row.querySelector('.gamelinks');
            var sources = [];
            var sourceGroup = 'Other';
            var linkNodes = linksBox ? linksBox.childNodes : [];
            for (var linkIndex = 0; linkIndex < linkNodes.length; linkIndex += 1) {
                var linkNode = linkNodes[linkIndex];
                if (linkNode.nodeType === 3) {
                    var groupMatch = /(?:^|\s)(home feed|away feed|russian|slovenian|croatian|finnish|swedish|czech|german|french|english|slovak|ukrainian|polish)\s*:/i.exec(clean(linkNode.textContent));
                    if (groupMatch) { sourceGroup = sourceGroupLabel(groupMatch[1]); }
                    continue;
                }
                if (linkNode.nodeType !== 1 || linkNode.tagName.toLowerCase() !== 'a') { continue; }
                var rawLink = clean(linkNode.getAttribute('href'));
                var url = absolute(rawLink);
                var regularLink = url && (url.indexOf(base) === 0 || /^https:\/\/sportplus\.watch\/hockey\//i.test(url)) && !requiresServer(url);
                if (phoneSourceTrial && url && rawLink && !/^[#?]|^(?!https?:)[a-z][a-z0-9+.-]*:/i.test(rawLink)) {
                    var testLabel = clean(linkNode.textContent);
                    if (testLabel) {
                        var testTarget = mobileTrialTarget(testLabel, url);
                        var testListedOnly = !regularLink || (mobilePlayerOverrides.test(testLabel) && !testTarget);
                        var testDetail = clean(linkNode.getAttribute('title'));
                        sources.push({url:url, label:testLabel, detail:testDetail, group:sourceGroup,
                            normalVisible:normallyVisibleSource(regularLink, testLabel, testLabel + ' ' + testDetail + ' ' + url),
                            testTarget:testTarget, testListedOnly:testListedOnly});
                    }
                    continue;
                }
                if (!phoneSourceTrial && regularLink) {
                    var label = clean(linkNode.textContent);
                    var detail = clean(linkNode.getAttribute('title'));
                    var trial = khlTrialSource(league, label, url);
                    var identity = label + ' ' + detail + ' ' + url;
                    if (!allowReedstr && reedstrSource.test(identity)) { continue; }
                    if (trial || normallyVisibleSource(regularLink, label, identity)) {
                        sources.push({url:url, label:trial ? 'Matchora · тест MSX' : label, detail:detail, group:sourceGroup});
                    }
                }
            }
            games.push({title:clean(titleCell.textContent), time:clean(cells[0].textContent), league:league, leagueKey:leagueKey, sources:prioritizeSourceGroups(sources)});
        }
        return games;
    }
    // XMLHttpRequest also works on older LG/Samsung engines without fetch/Promise.
    function requestText(url, callback, origin, validateSchedule) {
        var xhr = new XMLHttpRequest();
        var finished = false;
        function finish(error, html) {
            if (finished) { return; }
            finished = true;
            callback(error, html, origin);
        }
        xhr.open('GET', url, true);
        xhr.timeout = 15000;
        xhr.onload = function () {
            if (xhr.status < 200 || xhr.status >= 300) { finish(new Error('Сервер вернул HTTP ' + xhr.status + '.')); return; }
            var html = xhr.responseText;
            if (validateSchedule && !/id\s*=\s*['\"]gametable['\"]/i.test(html)) { finish(new Error('Сервер не вернул расписание')); return; }
            finish(null, html);
        };
        xhr.onerror = function () { finish(new Error('Не удалось соединиться с сервером расписания.')); };
        xhr.ontimeout = function () { finish(new Error('Сервер расписания не ответил за 15 секунд.')); };
        try { xhr.send(); } catch (error) { finish(error); }
        return function () { finished = true; xhr.abort(); };
    }
    function requestGoogleSchedule(callback) {
        var name = 'hockeySchedule_' + Date.now() + '_' + (++scheduleRequestId);
        var script = document.createElement('script');
        var finished = false;
        var cancelBackup, backupTimer, deadline;
        var primaryFailed = false;
        var backupStarted = false;
        var backupError = null;
        function cleanup() {
            clearTimeout(backupTimer);
            clearTimeout(deadline);
            script.onerror = null;
            if (script.parentNode) { script.parentNode.removeChild(script); }
            delete root[name];
        }
        function finish(error, html, origin) {
            if (finished) { return; }
            finished = true;
            cleanup();
            if (cancelBackup && origin !== 'snapshot') { cancelBackup(); }
            callback(error, html, origin);
        }
        function backup() {
            if (finished || backupStarted) { return; }
            backupStarted = true;
            cancelBackup = requestText('data/schedule.html?_=' + Date.now(), function (error, html) {
                backupError = error;
                if (!error || primaryFailed) { finish(error, html, 'snapshot'); }
            }, 'snapshot', true);
        }
        function failPrimary() {
            if (finished) { return; }
            primaryFailed = true;
            if (backupError) { finish(backupError, null, 'snapshot'); }
            else { backup(); }
        }
        root[name] = function (result) {
            if (finished || primaryFailed) { return; }
            if (!result || result.ok !== true || typeof result.html !== 'string' ||
                !/id\s*=\s*['"]gametable['"]/i.test(result.html)) { failPrimary(); return; }
            finish(null, result.html, 'google');
        };
        script.async = true;
        script.src = googleSchedule + '?callback=' + name + '&_=' + Date.now();
        script.onerror = failPrimary;
        // A slow primary must not add its entire timeout to the snapshot request.
        backupTimer = setTimeout(backup, 5000);
        deadline = setTimeout(failPrimary, 20000);
        try { document.head.appendChild(script); } catch (error) { failPrimary(); }
        return function () {
            if (finished) { return; }
            finished = true;
            cleanup();
            if (cancelBackup) { cancelBackup(); }
        };
    }
    function downloadText(url, referer, callback) {
        if (githubPages || !root.tizen || !tizen.download || !tizen.filesystem) {
            // GitHub Pages cannot run a proxy. It publishes a UTF-8 schedule
            // snapshot, refreshed by GitHub Actions every ten minutes.
            if (githubPages) {
                if (!new RegExp(String.fromCharCode(94,104,116,116,112,115,58,92,47,92,47,111,110,104,111,99,107,101,121,92,46,116,118,92,47,115,99,104,101,100,117,108,101,95,116,97,98,108,101,92,46,112,104,112),"i").test(url)) {
                    callback(new Error('Этот источник требует серверный разбор и временно недоступен в версии GitHub Pages.'));
                    return function () {};
                }
                return requestGoogleSchedule(callback);
            }
            var endpoint = new RegExp(String.fromCharCode(94,104,116,116,112,115,58,92,47,92,47,111,110,104,111,99,107,101,121,92,46,116,118,92,47,115,99,104,101,100,117,108,101,95,116,97,98,108,101,92,46,112,104,112),"i").test(url)
                ? '/api/schedule?_=' + Date.now()
                : '/api/proxy?url=' + encodeURIComponent(url) + '&referer=' + encodeURIComponent(referer || base);
            return requestText(endpoint, callback);
        }
        var finished = false;
        var downloadId;
        var filePath;
        function removeFile() {
            if (!filePath) { return; }
            tizen.filesystem.resolve(filePath, function (file) {
                if (file.parent) { file.parent.deleteFile(file.fullPath, function () {}, function () {}); }
            }, function () {}, 'rw');
        }
        function finish(error, text) {
            if (finished) { return; }
            finished = true;
            clearTimeout(timeout);
            removeFile();
            callback(error, text);
        }
        var timeout = setTimeout(function () {
            finish(new Error('Сайт не ответил за 25 секунд. Повторите загрузку.'));
            if (downloadId !== undefined) { try { tizen.download.cancel(downloadId); } catch (error) {} }
        }, 25000);
        try {
            var request = new tizen.DownloadRequest(url, 'downloads', 'hockey-live-' + Date.now() + '-' + Math.floor(Math.random() * 100000) + '.html', 'ALL', {Referer:referer || base, 'Cache-Control':'no-cache'});
            downloadId = tizen.download.start(request, {
                onprogress:function (identifier, received) {
                    if (received > 3000000) {
                        finish(new Error('Ответ сайта слишком большой.'));
                        try { tizen.download.cancel(identifier); } catch (error) {}
                    }
                },
                oncompleted:function (identifier, path) {
                    filePath = path;
                    if (finished) { removeFile(); return; }
                    tizen.filesystem.resolve(path, function (file) {
                        if (file.fileSize > 3000000) { finish(new Error('Ответ сайта слишком большой.')); return; }
                        if (url.indexOf(base + 'schedule_table.php') === 0) {
                            file.openStream('r', function (stream) {
                                try {
                                    var text = decodeSchedule(stream.readBytes(file.fileSize));
                                    stream.close(); finish(null, text);
                                } catch (error) {
                                    try { stream.close(); } catch (closeError) {}
                                    finish(error);
                                }
                            }, function (error) { finish(error); });
                        } else {
                            file.readAsText(function (text) { finish(null, text); }, function (error) { finish(error); }, 'UTF-8');
                        }
                    }, function (error) { finish(error); }, 'r');
                },
                onfailed:function (identifier, error) { finish(error); },
                oncanceled:function () { finish(new Error('Загрузка отменена.')); }
            });
        } catch (error) { finish(error); }
        return function () {
            if (finished) { return; }
            finished = true;
            clearTimeout(timeout);
            removeFile();
            if (downloadId !== undefined) { try { tizen.download.cancel(downloadId); } catch (error) {} }
        };
    }
    root.HockeyData = {base:base, absolute:absolute, parseSchedule:parseSchedule, localTime:localTime, timezoneLabel:timezoneLabel, downloadText:downloadText, decodeSchedule:decodeSchedule, resolvePlayer:resolvePlayer, playerFromLink:playerFromLink, hasDirectAdapter:hasDirectAdapter, khlTrialSource:khlTrialSource, resolveProvider:resolveProvider, prepareWcaster:prepareWcaster, isMobile:allowReedstr, isTelevision:isTelevision, isAndroid:isAndroid, isAndroidRemote:isAndroidRemote, developerModeAvailable:developerModeAvailable, phoneSourceTrial:phoneSourceTrial, promoteAndroidRemote:function () {
        if (!isAndroid || isAndroidRemote) { return false; }
        isAndroidRemote = true;
        isTelevision = true;
        developerModeAvailable = true;
        allowReedstr = false;
        root.HockeyData.isAndroidRemote = root.HockeyData.isTelevision = root.HockeyData.developerModeAvailable = true;
        root.HockeyData.isMobile = false;
        return true;
    }, setPhoneSourceTrial:function (enabled) {
        phoneSourceTrial = developerModeAvailable && !!enabled;
        root.HockeyData.phoneSourceTrial = phoneSourceTrial;
    }};
}(window));
