(function () {
    'use strict';
    var games = [];
    var historyGuard = false;
    var selectedGame = null;
    var playbackGame = null;
    var selectedSource = null;
    var sourcesOnly = true;
    var scheduleClockAnchor = 0;
    var lastScheduleClock = 0;
    var liveLeadMs = 30 * 60 * 1000;
    var filterTapCount = 0;
    var lastFilterTapAt = 0;
    var firstFilterTapAt = 0;
    var activeLeagueKey = null;
    var busy = false;
    var scheduleUpdateLabel = '';
    var lastScheduleHtml = null;
    var androidTouchSeen = false;
    var androidHistoryReady = false;
    var androidHistoryDepth = 0;
    var androidHistoryTarget = null;
    var handlingAndroidPop = false;
    var playing = false;
    var nativePlayer = false;
    var nativeVideo = null;
    var generation = 0;
    var hideTimer;
    var savedFocus;
    var sourceFocus;
    var savedSourceScrollTop = 0;
    var savedListScrollTop = 0;
    var savedMatchPageTop = 0;
    var savedMatchLeagueKey = null;
    var lastMatchFocus = null;
    var lastSelectedGame = null;
    var cancelSource;
    var embeddedFocusTimer;
    var playerInputTimer;
    var playerInput = false;
    var normalToggleLabel = element('togglePlayer').textContent;
    var lastBackAt = 0;
    var lastAndroidBackDown = -Infinity;
    var androidTileExitPending = false;
    var playerMenuOpened = false;
    var playerMenuHiddenManually = false;
    var embeddedAutoSoundTimer;
    var wcasterActive = false;
    var touchWcaster = false;
    var wcasterAutoSoundTimer;
    var embeddedSoundActive = false;
    var hlsSoundGuideAvailable = false;
    var hlsSoundGuideActive = false;
    var vkPlayer;
    var youtubePlayer;
    var soundButton = document.createElement('button');
    soundButton.id = 'unmutePlayer';
    soundButton.textContent = 'Включить звук';
    soundButton.className = 'hidden';
    element('playerbar').insertBefore(soundButton, element('playerStatus'));
    soundButton.onclick = function () {
        if (youtubePlayer) { youtubePlayer.sound(); element('playerStatus').textContent = 'Команда включения звука отправлена в YouTube.'; showPlayerBar(); return; }
        if (vkPlayer) { vkPlayer.unmute(); showPlayerBar(); return; }
        if (nativePlayer && window.webapis && webapis.avplay) {
            enableNativeAudio();
            element('playerStatus').textContent = 'Громкость AVPlay установлена на 100%.';
            showPlayerBar(); return;
        }
        if (nativeVideo) {
            nativeVideo.muted = false;
            nativeVideo.volume = 1;
            playVideo(nativeVideo, function () {
                element('playerStatus').textContent = 'Звук включён.';
            }, function () {
                element('playerStatus').textContent = 'Браузер не разрешил автоматический запуск звука.';
            });
            showPlayerBar(); return;
        }
        if (embeddedSoundActive) {
            clearTimeout(wcasterAutoSoundTimer);
            tryEmbeddedSound();
            element('playerStatus').textContent = 'Команда включения звука отправлена в плеер.';
            showPlayerBar();
        }
    };
    function playVideo(video, success, failure) {
        try {
            var result = video.play();
            if (result && typeof result.then === 'function') { result.then(success || function () {}, failure || function () {}); }
            else if (success) { success(); }
        } catch (error) { if (failure) { failure(error); } }
    }
    function scheduleStatus(html, origin) {
        if (origin !== 'snapshot') { return 'Обновлено ' + new Date().toLocaleTimeString(); }
        var stamp = /hockey-live-schedule-updated:([^\s<]+)/.exec(html);
        var updated = stamp && new Date(stamp[1]);
        if (!updated || isNaN(updated.getTime())) { return 'Копия с GitHub, дата неизвестна'; }
        return 'Расписание от ' + updated.toLocaleString() +
            (Date.now() - updated.getTime() > 1800000 ? ' · Копия могла устареть' : '');
    }
    function tryEmbeddedSound() {
        var frame = element('webplayer');
        if (!frame || !frame.contentWindow) { return; }
        var messages = [
            {type:'play'},
            {command:'play'},
            {method:'play'},
            {event:'play'},
            {type:'unmute'},
            {command:'unmute'},
            {method:'unmute'},
            {type:'setMuted', muted:false},
            {command:'setMuted', muted:false},
            {method:'setMuted', muted:false},
            {type:'volume', volume:1},
            {command:'volume', volume:1},
            {method:'volume', volume:1},
            {type:'setVolume', volume:1},
            {command:'setVolume', volume:1},
            {event:'unmute'}
        ];
        for (var index = 0; index < messages.length; index += 1) {
            try { frame.contentWindow.postMessage(messages[index], '*'); } catch (error) {}
        }
    }
    function navigatePlayerFrame(frame, url) {
        if (HockeyData.isAndroidRemote) {
            // Avoid adding an iframe navigation in front of the MSX page's Back entry.
            try {
                frame.contentWindow.location.replace(url);
                return;
            } catch (error) {}
        }
        frame.src = url;
    }
    function keepPlaybackFocus() {
        if (!playing || !embeddedSoundActive || touchWcaster || playerInput) { return; }
        var active = document.activeElement;
        if (HockeyData.isAndroidRemote) {
            if (!active || active === document.body || !element('playerbar').contains(active)) { element('closePlayer').focus(); }
        } else if (active === element('webplayer')) { element('hidePlayerMenu').focus(); }
    }
    function exitPlayerInput(restore) {
        clearTimeout(playerInputTimer);
        if (!playerInput) { return; }
        playerInput = false;
        var wasSoundGuide = hlsSoundGuideActive;
        hlsSoundGuideActive = false;
        var hint = element('hlsSoundHint');
        if (hint) { hint.className = 'hidden'; }
        if (restore && playing) {
            showPlayerBar(true);
            element(wasSoundGuide ? 'closePlayer' : 'togglePlayer').focus();
        }
    }
    function enterPlayerInput(soundGuide) {
        var frame = element('webplayer');
        if (!playing || !embeddedSoundActive || touchWcaster || playerInput || frame.className === 'hidden') { return; }
        playerInput = true;
        clearInterval(embeddedAutoSoundTimer);
        clearTimeout(wcasterAutoSoundTimer);
        hidePlayerBar(false);
        element('playerTouchGuard').className = 'hidden';
        var hint = element('hlsSoundHint');
        hlsSoundGuideActive = !!(soundGuide && hint);
        if (hlsSoundGuideActive) { hint.className = ''; }
        playerInputTimer = setTimeout(function () { exitPlayerInput(true); }, hlsSoundGuideActive ? 5000 : 15000);
        try { if (frame.contentWindow) { frame.contentWindow.focus(); } } catch (error) {}
        try { frame.focus(); } catch (error) {}
    }
    function enableNativeAudio() {
        if (!window.webapis || !webapis.avplay) { return; }
        try { if (typeof webapis.avplay.setMute === 'function') { webapis.avplay.setMute(false); } } catch (error) {}
        try { webapis.avplay.setVolume(100); } catch (error) {}
        try {
            if (typeof webapis.avplay.getTotalTrackInfo !== 'function' || typeof webapis.avplay.setSelectTrack !== 'function') { return; }
            var tracks = webapis.avplay.getTotalTrackInfo() || [];
            for (var trackIndex = 0; trackIndex < tracks.length; trackIndex += 1) {
                var track = tracks[trackIndex] || {};
                if (String(track.type || '').toUpperCase() === 'AUDIO') {
                    webapis.avplay.setSelectTrack('AUDIO', Number(track.index));
                    break;
                }
            }
        } catch (error) {}
    }
    function releaseFrame() {
        var oldFrame = element('webplayer');
        var freshFrame = oldFrame.cloneNode(false);
        freshFrame.className = 'hidden';
        freshFrame.style.cssText = '';
        freshFrame.src = 'about:blank';
        oldFrame.parentNode.replaceChild(freshFrame, oldFrame);
    }
    function restoreSourceFocus() {
        if (sourceFocus && document.body.contains(sourceFocus)) { sourceFocus.focus(); }
        else { focusFirst(); }
    }
    function element(identifier) { return document.getElementById(identifier); }
    function status(text) { element('status').textContent = text; }
    var modalConfirmAction = null;
    var remoteDiagnostic = null;
    var remoteDiagnosticOffered = false;
    function showModal(title, text, canExit, confirmAction, useExitLabels) {
        modalConfirmAction = confirmAction || null;
        savedFocus = document.activeElement;
        element('modalTitle').textContent = title;
        element('modalText').textContent = text;
        element('dismiss').textContent = modalConfirmAction && !useExitLabels ? 'Нет' : 'Понятно';
        element('exit').textContent = modalConfirmAction && !useExitLabels ? 'Да' : 'Выйти';
        element('exit').className = canExit || modalConfirmAction ? '' : 'hidden';
        element('modal').className = '';
        syncAndroidMsxHistory();
        element('dismiss').focus();
    }
    function dismiss() {
        remoteDiagnostic = null;
        remoteDiagnosticOffered = false;
        modalConfirmAction = null;
        element('modal').className = 'hidden';
        syncAndroidMsxHistory();
        if (savedFocus && document.body.contains(savedFocus)) { savedFocus.focus(); }
    }
    function addCard(meta, title, action, container) {
        var button = document.createElement('button');
        button.className = 'card';
        var label = document.createElement('span');
        label.className = 'meta'; label.textContent = meta;
        var name = document.createElement('span');
        name.className = 'title'; name.textContent = title;
        button.appendChild(label); button.appendChild(name);
        button.onclick = action;
        (container || element('list')).appendChild(button);
        return button;
    }
    function scheduledStart(time, anchor) {
        var match = /^(\d{1,2}):(\d{2})$/.exec(time);
        if (!match || +match[1] > 23 || +match[2] > 59) { return NaN; }
        // The feed publishes UTC hours without dates. Resolve adjacent days relative to
        // the fetch time, allowing eight hours of already-started games in this slate.
        var day = 86400000;
        var start = Math.floor(anchor / day) * day + (+match[1] * 60 + +match[2]) * 60000;
        if (start < anchor - 8 * 3600000) { start += day; }
        if (start >= anchor + 16 * 3600000) { start -= day; }
        return start;
    }
    function passesScheduleFilter(game) {
        if (HockeyData.phoneSourceTrial) { return game.sources.length > 0; }
        if (!sourcesOnly) { return true; }
        var now = Date.now();
        return game.sources.length > 0 && scheduledStart(game.time, scheduleClockAnchor || now) <= now + liveLeadMs;
    }
    function refreshLiveWindow(now) {
        var previous = lastScheduleClock;
        lastScheduleClock = now;
        if (!previous || !sourcesOnly || HockeyData.phoneSourceTrial || playing || busy) { return; }
        var anchor = scheduleClockAnchor || now;
        if (!games.some(function (game) {
            var reveal = scheduledStart(game.time, anchor) - liveLeadMs;
            return game.sources.length > 0 && reveal > previous && reveal <= now;
        })) { return; }
        if (selectedGame) { renderLeagueMenu(); return; }
        var active = document.activeElement;
        var focusedGame = active && active.gameRef;
        var leagueKey = active && active.classList && active.classList.contains('league-button') ? active.getAttribute('data-league-key') : null;
        var scroll = element('list').scrollTop;
        render();
        element('list').scrollTop = scroll;
        if (focusedGame) { focusGame(focusedGame); }
        else if (leagueKey !== null) {
            var buttons = element('leagueButtons').querySelectorAll('button');
            for (var index = 0; index < buttons.length; index += 1) {
                if (buttons[index].getAttribute('data-league-key') === leagueKey) { buttons[index].focus(); break; }
            }
        }
    }
    function visibleScheduleGames() {
        return games.filter(function (game) {
            return passesScheduleFilter(game) && (activeLeagueKey === null || String(game.leagueKey) === String(activeLeagueKey));
        });
    }
    function visibleScheduleStatus(count, updateLabel) {
        var last = count % 10, lastTwo = count % 100;
        var unit = last === 1 && lastTwo !== 11 ? 'матч'
            : last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? 'матча' : 'матчей';
        return count + ' ' + unit + (updateLabel ? ' · ' + updateLabel : '');
    }
    function renderLeagueMenu() {
        var leagueButtons = element('leagueButtons');
        var scrollLeft = leagueButtons.scrollLeft;
        var selectedLeague = selectedGame ? selectedGame.leagueKey : activeLeagueKey;
        var seen = {};
        leagueButtons.textContent = '';
        var allButton = document.createElement('button');
        allButton.className = 'league-button' + (selectedLeague === null ? ' active' : '');
        allButton.setAttribute('data-league-key', '');
        allButton.textContent = 'Все матчи';
        allButton.onclick = function () {
            if (selectedGame) { returnToMatchList(true); return; }
            activeLeagueKey = null; element('list').scrollTop = 0; render(); focusFirst();
        };
        leagueButtons.appendChild(allButton);
        games.forEach(function (game) {
            if (!passesScheduleFilter(game) || seen[game.leagueKey]) { return; }
            seen[game.leagueKey] = true;
            var leagueButton = document.createElement('button');
            leagueButton.className = 'league-button' + (String(game.leagueKey) === String(selectedLeague) ? ' active' : '');
            leagueButton.setAttribute('data-league-key', game.leagueKey);
            leagueButton.textContent = game.league;
            leagueButton.onclick = function () {
                selectedGame = null;
                activeLeagueKey = game.leagueKey;
                render();
                focusLeagueSection(game.leagueKey);
            };
            leagueButtons.appendChild(leagueButton);
        });
        leagueButtons.scrollLeft = scrollLeft;
    }
    function sourceCountText(count) {
        var last = count % 10, lastTwo = count % 100;
        var unit = last === 1 && lastTwo !== 11 ? 'источник'
            : last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? 'источника' : 'источников';
        return count + ' ' + unit;
    }
    function matchSourcesMeta(game, inTest) {
        var time = HockeyData.localTime(game.time);
        var count = sourceCountText(game.sources.length);
        var meta = time + ' · ' + count;
        if (inTest && game.sources.length) {
            var labels = [];
            game.sources.forEach(function (source) {
                var label = source.label;
                if (label && labels.indexOf(label) < 0) { labels.push(label); }
            });
            if (labels.length) { meta += ' · (' + labels.join(', ') + ')'; }
        }
        return meta;
    }
    function addTestSourceMarker(button, source, label) {
        var marker = document.createElement('span');
        marker.className = 'source-test-marker ' + (source.normalVisible ? 'visible-in-normal' : 'hidden-in-normal');
        marker.textContent = source.normalVisible ? '\u2713' : '\u2715';
        marker.setAttribute('aria-hidden', 'true');
        button.appendChild(marker);
        var title = document.createElement('span');
        title.textContent = label;
        button.appendChild(title);
        button.setAttribute('aria-label', label + (source.normalVisible ? ', виден в обычном режиме' : ', скрыт в обычном режиме'));
    }
    function render() {
        syncAndroidMsxHistory();
        var list = element('list');
        var sourceList = element('sourceList');
        element('refresh').textContent = selectedGame ? 'Назад' : 'Обновить';
        var filter = element('filter');
        filter.className = selectedGame || HockeyData.phoneSourceTrial ? 'hidden' : '';
        filter.textContent = sourcesOnly ? 'Расписание' : 'В эфире';
        list.textContent = '';
        sourceList.textContent = '';
        list.className = selectedGame ? 'hidden' : 'league-list';
        var sourcePanel = element('sourcePanel');
        var scheduleArea = list.parentNode;
        var layout = element('leagueNav').parentNode;
        // A retained MSX document may still put the source panel beside the schedule.
        if (sourcePanel.parentNode !== scheduleArea) {
            sourcePanel.textContent = '';
            sourcePanel.appendChild(sourceList);
            scheduleArea.appendChild(sourcePanel);
        }
        layout.className = selectedGame ? 'tv-layout match-view' : 'tv-layout schedule-view';
        sourcePanel.className = selectedGame ? '' : 'hidden';
        if (selectedGame) {
            element('featuredKicker').textContent = '● LIVE · ' + selectedGame.league;
            element('heading').textContent = selectedGame.title;
            var matchTime = HockeyData.localTime(selectedGame.time);
            status(matchTime + ' · ' + (selectedGame.sources.length ? 'Выберите источник · ' + sourceCountText(selectedGame.sources.length) : 'Нет источников'));
            var currentSourceGroup = '';
            selectedGame.sources.forEach(function (source, index) {
                var sourceGroup = source.group || 'Other';
                if (sourceGroup !== currentSourceGroup) {
                    var groupHeading = document.createElement('h3');
                    groupHeading.className = 'source-group-title';
                    groupHeading.textContent = sourceGroup;
                    sourceList.appendChild(groupHeading);
                    currentSourceGroup = sourceGroup;
                }
                var sourceButton = document.createElement('button');
                sourceButton.className = 'source card' + (index === 0 ? ' primary' : '');
                sourceButton.sourceRef = source;
                var sourceLabel = source.label || 'Источник ' + (index + 1);
                if (HockeyData.phoneSourceTrial) { addTestSourceMarker(sourceButton, source, sourceLabel); }
                else { sourceButton.textContent = (index === 0 ? '▶ ' : '') + sourceLabel; }
                sourceButton.onclick = function () { play(source); };
                sourceList.appendChild(sourceButton);
            });
            renderLeagueMenu();
        } else {
            element('featuredKicker').textContent = 'ХОККЕЙ НА БОЛЬШОМ ЭКРАНЕ';
            element('heading').textContent = 'Расписание матчей';
            var groups = [];
            var visibleGames = visibleScheduleGames();
            visibleGames.forEach(function (game) {
                var group = null;
                for (var groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
                    if (groups[groupIndex].key === game.leagueKey) { group = groups[groupIndex]; break; }
                }
                if (!group) { group = {key:game.leagueKey, title:game.league, games:[]}; groups.push(group); }
                group.games.push(game);
            });
            status(visibleScheduleStatus(visibleGames.length, scheduleUpdateLabel));
            renderLeagueMenu();
            groups.forEach(function (group, groupIndex) {
                var section = document.createElement('section');
                section.className = 'league-section';
                section.setAttribute('data-league-key', group.key);
                var heading = document.createElement('h2');
                heading.id = 'league-' + groupIndex;
                heading.className = 'league-heading';
                heading.textContent = group.title;
                var count = document.createElement('span');
                count.textContent = 'Матчей: ' + group.games.length;
                heading.appendChild(count);
                section.setAttribute('aria-labelledby', heading.id);
                section.appendChild(heading);
                var cards = document.createElement('div');
                cards.className = 'league-games';
                section.appendChild(cards);
                list.appendChild(section);
                group.games.forEach(function (game) {
                    var gameButton = addCard(matchSourcesMeta(game, HockeyData.phoneSourceTrial), game.title, function () {
                        savedListScrollTop = list.scrollTop;
                        savedMatchPageTop = window.pageYOffset || 0;
                        savedMatchLeagueKey = activeLeagueKey;
                        lastSelectedGame = game;
                        selectedGame = game; render(); focusFirst();
                    }, cards);
                    gameButton.className += ' match-card';
                    if (game === lastSelectedGame) {
                        gameButton.className += ' match-returned';
                        gameButton.setAttribute('aria-current', 'true');
                    }
                    gameButton.gameRef = game;
                });
            });
        }
        if (!list.children.length && !selectedGame) {
            var empty = document.createElement('p'); empty.className = 'empty';
            empty.textContent = 'Нет матчей для выбранного фильтра.';
            list.appendChild(empty);
        }
        if (selectedGame && !sourceList.children.length) {
            var noSources = document.createElement('p'); noSources.className = 'empty';
            noSources.textContent = 'Источники ещё не опубликованы.';
            sourceList.appendChild(noSources);
        }
    }
    function focusSource(source, scrollTop) {
        if (!source) { return false; }
        var list = element('sourceList');
        var buttons = list.querySelectorAll('button');
        for (var index = 0; index < buttons.length; index += 1) {
            var button = buttons[index];
            var ref = button.sourceRef;
            if (!ref || (ref !== source && (!source.url || ref.url !== source.url || ref.label !== source.label || ref.group !== source.group))) { continue; }
            try { button.focus({preventScroll:true}); } catch (error) { button.focus(); }
            list.scrollTop = scrollTop;
            if (button.getBoundingClientRect && list.getBoundingClientRect && button.scrollIntoView) {
                var item = button.getBoundingClientRect(), view = list.getBoundingClientRect();
                if (item.top < view.top || item.bottom > view.bottom) {
                    try { button.scrollIntoView({block:'nearest'}); } catch (error) { button.scrollIntoView(false); }
                }
            }
            return true;
        }
        return false;
    }
    function focusFirst() {
        var first = selectedGame ? element('sourceList').querySelector('button') : element('list').querySelector('button');
        (first || element('leagueButtons').querySelector('button') || element('refresh')).focus();
    }
    function focusGame(game) {
        var list = element('list');
        var cards = list.querySelectorAll('.card');
        for (var index = 0; index < cards.length; index += 1) {
            if (cards[index].gameRef === game) {
                var card = cards[index];
                try { card.focus({preventScroll:true}); } catch (error) { card.focus(); }
                var itemRect = card.getBoundingClientRect(), listRect = list.getBoundingClientRect();
                if (itemRect.top < listRect.top || itemRect.bottom > listRect.bottom) {
                    var viewport = listRect.bottom - listRect.top;
                    list.scrollTop += (itemRect.top - listRect.top - Math.max(0, (viewport - (itemRect.bottom - itemRect.top)) / 2)) / androidTvScale;
                }
                itemRect = card.getBoundingClientRect();
                var viewHeight = window.innerHeight || document.documentElement.clientHeight;
                if ((itemRect.top < 0 || itemRect.bottom > viewHeight) && typeof card.scrollIntoView === 'function') {
                    try { card.scrollIntoView({block:'nearest', inline:'nearest'}); } catch (error) { card.scrollIntoView(false); }
                }
                lastMatchFocus = card;
                return;
            }
        }
        focusFirst();
    }
    function focusLeagueSection(key) {
        var sections = element('list').querySelectorAll('.league-section');
        for (var index = 0; index < sections.length; index += 1) {
            if (String(sections[index].getAttribute('data-league-key')) !== String(key)) { continue; }
            element('list').scrollTop = Math.max(0, sections[index].offsetTop - 8);
            var firstCard = sections[index].querySelector('.card');
            (firstCard || element('leagueButtons').querySelector('button')).focus();
            return;
        }
        focusFirst();
    }
    function load() {
        if (busy || playing) { return; }
        busy = true; status('Загрузка актуального расписания…');
        HockeyData.downloadText(HockeyData.base + 'schedule_table.php?_=' + Date.now(), HockeyData.base, function (error, html, origin) {
            busy = false;
            if (error) { status('Не удалось обновить: ' + (error.message || error.name)); return; }
            try { games = HockeyData.parseSchedule(html); }
            catch (parseError) { status(parseError.message); return; }
            lastScheduleHtml = html;
            var stamp = origin === 'snapshot' && /hockey-live-schedule-updated:([^\s<]+)/.exec(html);
            scheduleClockAnchor = stamp && Date.parse(stamp[1]) || Date.now();
            lastScheduleClock = Date.now();
            selectedGame = null; playbackGame = null; activeLeagueKey = null;
            lastSelectedGame = null; lastMatchFocus = null; savedMatchLeagueKey = null; savedListScrollTop = 0; savedMatchPageTop = 0;
            scheduleUpdateLabel = scheduleStatus(html, origin);
            render(); focusFirst();
        });
    }
    function hidePlayerBar(manual) {
        clearTimeout(hideTimer);
        if (touchWcaster) { return; }
        if (manual) { playerMenuHiddenManually = true; }
        element('playerbar').className = 'dim';
        element('playerTouchGuard').className = '';
        playerMenuOpened = false;
    }
    function showPlayerBar(force) {
        if (touchWcaster) {
            clearTimeout(hideTimer);
            element('playerbar').className = 'wcaster-mobile';
            element('playerTouchGuard').className = 'hidden';
            return;
        }
        if (playerInput) { return; }
        if (playerMenuHiddenManually && force !== true) { return; }
        if (force === true) { playerMenuHiddenManually = false; }
        element('playerbar').className = '';
        element('playerTouchGuard').className = '';
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () {
            if (playing) {
                hidePlayerBar(false);
            }
        }, 3500);
    }
    function stop() {
        generation += 1; playing = false; clearTimeout(hideTimer);
        clearInterval(embeddedFocusTimer);
        exitPlayerInput(false);
        element('togglePlayer').textContent = normalToggleLabel;
        wcasterActive = false;
        touchWcaster = false;
        embeddedSoundActive = false;
        hlsSoundGuideAvailable = false;
        clearTimeout(wcasterAutoSoundTimer);
        clearInterval(embeddedAutoSoundTimer);
        embeddedAutoSoundTimer = null;
        playerMenuOpened = false;
        playerMenuHiddenManually = false;
        if (vkPlayer) { vkPlayer.destroy(); vkPlayer = null; }
        if (youtubePlayer) { youtubePlayer.destroy(); youtubePlayer = null; }
        soundButton.className = 'hidden';
        element('playback').className = 'hidden';
        if (window.hockeyAnalyticsActivity) { window.hockeyAnalyticsActivity('player_close'); }
        element('app').className = '';
        restoreSourceFocus();
        if (cancelSource) { cancelSource(); cancelSource = null; }
        releaseFrame();
        if (nativePlayer) {
            if (window.webapis && webapis.avplay) {
                try { webapis.avplay.stop(); } catch (error) {}
                try { webapis.avplay.close(); } catch (error) {}
            }
        }
        if (nativeVideo) {
            try { nativeVideo.pause(); nativeVideo.removeAttribute('src'); nativeVideo.load(); } catch (error) {}
            nativeVideo.className = 'hidden';
            nativeVideo = null;
        }
        nativePlayer = false;
    }
    function embedded(url) {
        nativePlayer = false;
        embeddedSoundActive = true;
        clearInterval(embeddedFocusTimer);
        embeddedFocusTimer = setInterval(keepPlaybackFocus, 250);
        var youtube = HockeyYouTube.parse(url);
        if (youtube) {
            showPlayerBar();
            element('playerbar').className = '';
            element('webplayer').className = 'youtube-player';
            element('webplayer').style.cssText = 'top:0;left:0;width:100vw;height:100vh;';
            soundButton.className = '';
            try { youtubePlayer = HockeyYouTube.connect(element('webplayer'), youtube, back, navigatePlayerFrame, keepPlaybackFocus); }
            catch (error) { playerError(error.message); }
            keepPlaybackFocus();
            return;
        }
        var isVK = HockeyVK.isVK(url);
        if (isVK) { url = HockeyVK.prepare(url); }
        var isWcaster = /webcaster\.pro\/iframe\/feed\/start\//i.test(url);
        var isHlsSoundGuide = HockeyData.isAndroidRemote && /^https:\/\/(?:www\.)?hls\.st(?:\:443)?\//i.test(url);
        var guideToken = generation;
        var guideShown = false;
        hlsSoundGuideAvailable = isHlsSoundGuide;
        wcasterActive = isWcaster;
        touchWcaster = !!HockeyData.isMobile && /^https:\/\/(?:www\.)?webcaster\.pro\/iframe\/feed\/start\//i.test(url);
        if (touchWcaster) {
            clearInterval(embeddedFocusTimer);
            element('webplayer').className = '';
            element('webplayer').style.cssText = '';
            element('webplayer').onload = null;
            soundButton.className = 'hidden';
            element('playerStatus').textContent = 'Нет звука? Нажми динамик прямо в видео.';
            showPlayerBar(true);
            element('webplayer').src = url;
            return;
        }
        if (!isVK) { element('togglePlayer').textContent = "Пуск в плеере"; }
        element('webplayer').className = '';
        element('webplayer').style.cssText = '';
        element('webplayer').onload = function () {
            if (playerInput || !playing || guideToken !== generation) { return; }
            if (isHlsSoundGuide) {
                try { if (element('webplayer').contentWindow.location.href === 'about:blank') { return; } } catch (error) {}
                if (!guideShown) { guideShown = true; enterPlayerInput(true); }
                return;
            }
            tryEmbeddedSound();
            clearInterval(embeddedAutoSoundTimer);
            var soundAttempts = 0;
            embeddedAutoSoundTimer = setInterval(function () {
                if (!playing || ++soundAttempts > 8) {
                    clearInterval(embeddedAutoSoundTimer);
                    embeddedAutoSoundTimer = null;
                    return;
                }
                tryEmbeddedSound();
            }, 1000);
            if (isWcaster) {
                soundButton.className = '';
                clearTimeout(wcasterAutoSoundTimer);
                wcasterAutoSoundTimer = setTimeout(function () {
                    if (!playing || !wcasterActive) { return; }
                    try {
                        tryEmbeddedSound();
                        element('playerStatus').textContent = 'Wcaster: отправлена команда запуска со звуком.';
                    } catch (error) {}
                }, 3000);
            }
            keepPlaybackFocus();
        };
        navigatePlayerFrame(element('webplayer'), url);
        keepPlaybackFocus();
        if (isVK) {
            soundButton.className = '';
            vkPlayer = HockeyVK.connect(element('webplayer'), function (message) {
                element('playerStatus').textContent = message; showPlayerBar();
            });
            vkPlayer.unmute(); element('hidePlayerMenu').focus();
        } else {
            soundButton.className = isHlsSoundGuide ? 'hidden' : '';
        }
        element('playerStatus').textContent = isVK ? 'VK Live: отправлена команда включения звука.' : isWcaster ? 'Wcaster: полноэкранный режим. Отправлена команда запуска со звуком.' : 'Плеер источника внутри приложения. Для некоторых источников может потребоваться кнопка включения звука.';
        showPlayerBar();
    }
    function playerError(message) {
        hlsSoundGuideAvailable = false;
        touchWcaster = false;
        exitPlayerInput(false);
        element('togglePlayer').textContent = normalToggleLabel;
        navigatePlayerFrame(element('webplayer'), 'about:blank');
        element('webplayer').className = 'hidden';
        element('playerStatus').textContent = message;
        showPlayerBar(); clearTimeout(hideTimer);
        element('closePlayer').focus();
    }
    function direct(url, token) {
        if (!window.webapis || !webapis.avplay) {
            nativePlayer = false;
            nativeVideo = element('nativeVideo');
            nativeVideo.className = '';
            nativeVideo.muted = false;
            nativeVideo.volume = 1;
            nativeVideo.src = url;
            nativeVideo.onloadedmetadata = function () {
                if (token !== generation) { return; }
                playVideo(nativeVideo, function () {
                    element('playerStatus').textContent = 'Прямой поток · звук включён.';
                    showPlayerBar();
                }, function () {
                    element('playerStatus').textContent = 'Нажмите OK или «Включить звук» для запуска потока.';
                    soundButton.className = '';
                    soundButton.focus();
                });
            };
            nativeVideo.onerror = function () {
                if (token === generation) { playerError('Браузер не смог воспроизвести прямой поток. Выберите другой источник.'); }
            };
            element('webplayer').className = 'hidden';
            soundButton.className = '';
            showPlayerBar();
            return;
        }
        try {
            nativePlayer = true;
            nativeVideo = null;
            element('webplayer').className = 'hidden';
            soundButton.className = '';
            webapis.avplay.open(url);
            webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
            enableNativeAudio();
            webapis.avplay.setListener({onerror:function () {
                if (token !== generation) { return; }
                element('playerStatus').textContent = 'Ошибка видео. Нажмите Назад и выберите другой источник.';
                showPlayerBar();
            }, onstreamcompleted:function () { if (token === generation) { stop(); focusFirst(); } }});
            webapis.avplay.prepareAsync(function () {
                if (token !== generation) { return; }
                enableNativeAudio();
                webapis.avplay.play(); element('playerStatus').textContent = 'Прямой поток · звук включён · Play/Pause или кнопка Пауза / Старт'; showPlayerBar();
            }, function () {
                if (token !== generation) { return; }
                try { webapis.avplay.close(); } catch (error) {}
                nativePlayer = false;
                playerError('Не удалось воспроизвести прямой поток. Выберите другой источник.');
            });
        } catch (error) {
            try { webapis.avplay.close(); } catch (closeError) {}
            nativePlayer = false;
            playerError('Не удалось открыть прямой поток. Выберите другой источник.');
        }
    }
    function openTarget(target, token, depth, referer) {
        if (token !== generation || !playing) { return; }
        if (target.type === 'direct') { direct(target.url, token); return; }
        if (!HockeyData.hasDirectAdapter(target.url)) { embedded(target.url); return; }
        if (depth >= 2) { playerError('Слишком много переходов источника. Выберите другой источник.'); return; }
        element('playerStatus').textContent = 'Получение прямого потока без запуска веб-плеера…';
        showPlayerBar(); clearTimeout(hideTimer);
        cancelSource = HockeyData.downloadText(target.url, referer || HockeyData.base, function (error, html) {
            if (token !== generation || !playing) { return; }
            if (error) { playerError('Не удалось получить прямой поток: ' + (error.message || error.name)); return; }
            try { openTarget(HockeyData.resolveProvider(html, target.url), token, depth + 1, target.url); }
            catch (resolveError) { playerError(resolveError.message); }
        });
    }
    function play(source) {
        if (!playing) {
            sourceFocus = document.activeElement;
            playbackGame = selectedGame;
            savedSourceScrollTop = element('sourceList').scrollTop || 0;
        }
        stop(); selectedSource = source; playing = true; playerMenuOpened = false;
        syncAndroidMsxHistory();
        var token = generation;
        element('app').className = 'hidden';
        element('playback').className = window.tizen ? '' : 'msx-playback';
        if (window.hockeyAnalyticsActivity) { window.hockeyAnalyticsActivity('player_open'); }
        element('webplayer').className = 'hidden';
        element('playerTitle').textContent = selectedGame.title + ' · ' + source.label;
        element('playerStatus').textContent = 'Подключение к источнику…';
        element('hidePlayerMenu').focus(); showPlayerBar();
        if (source.testListedOnly) {
            playerError('Источник есть в расписании, но его плеер не поддерживается внутри MSX.');
            return;
        }
        if (/\.(m3u8|mp4|mpd)(\?|$)/i.test(source.url)) { direct(source.url, token); return; }
        var quickTarget = source.testTarget || HockeyData.playerFromLink(source.url);
        if (quickTarget) {
            openTarget(quickTarget, token, 0, HockeyData.base);
            return;
        }
        cancelSource = HockeyData.downloadText(source.url, HockeyData.base, function (error, html) {
            if (token !== generation || !playing) { return; }
            if (error) { playerError('Не удалось получить плеер: ' + (error.message || error.name)); return; }
            try {
                var target = HockeyData.resolvePlayer(html, source.url);
                openTarget(target, token, 0, source.url);
            } catch (resolveError) { playerError(resolveError.message); }
        });
    }
    function toggle(command) {
        if (youtubePlayer) { youtubePlayer.toggle(command); return; }
        showPlayerBar();
        if (vkPlayer) { vkPlayer.toggle(command); return; }
        if (nativeVideo) {
            if (nativeVideo.paused) { playVideo(nativeVideo); }
            else { nativeVideo.pause(); }
            return;
        }
        if (!nativePlayer) {
            if (embeddedSoundActive) {
                enterPlayerInput(hlsSoundGuideAvailable);
                return;
            }
            element('playerStatus').textContent = 'Этот источник использует собственный плеер. Play/Pause приложения доступен только для прямых потоков.';
            return;
        }
        try {
            if (webapis.avplay.getState() === 'PLAYING' && command !== 415) { webapis.avplay.pause(); }
            else if (webapis.avplay.getState() === 'PAUSED' && command !== 19) { webapis.avplay.play(); }
        } catch (error) { element('playerStatus').textContent = 'Плеер ещё не готов.'; }
    }
    function returnToSources() {
        var gameToRestore = selectedGame || playbackGame;
        var sourceToRestore = selectedSource;
        stop();
        if (!gameToRestore) {
            focusFirst();
            return;
        }
        selectedGame = gameToRestore;
        playbackGame = null;
        activeLeagueKey = null;
        render();
        if (!focusSource(sourceToRestore, savedSourceScrollTop)) { focusFirst(); }
    }
    function returnToMatchList(allLeagues) {
        var match = selectedGame || lastSelectedGame;
        selectedGame = null; playbackGame = null;
        activeLeagueKey = allLeagues ? null : savedMatchLeagueKey;
        render();
        element('list').scrollTop = savedListScrollTop;
        if (typeof window.scrollTo === 'function') { window.scrollTo(0, savedMatchPageTop); }
        focusGame(match);
    }
    function back() {
        // Samsung can deliver one Back press through both the iframe bridge
        // and the application-level tizenhwkey/keydown handlers. Treat the
        // duplicate delivery as one press so we stop at the source list.
        var now = Date.now();
        if (now - lastBackAt < 250) { return; }
        lastBackAt = now;
        if (element('modal').className !== 'hidden') { dismiss(); return; }
        if (playing) {
            if (playerInput && !launchedFromMsxAndroid()) { exitPlayerInput(true); return; }
            returnToSources();
            return;
        }
        if (selectedGame) {
            returnToMatchList(false);
            return;
        }
        if (document.activeElement && document.activeElement.gameRef) {
            var currentMatch = document.activeElement;
            var currentMatchSection = currentMatch.parentNode && currentMatch.parentNode.parentNode;
            var currentMatchLeagueKey = currentMatchSection && currentMatchSection.getAttribute('data-league-key');
            var currentMatchLeagueButton = element('leagueButtons').querySelector('.league-button[data-league-key="' + currentMatchLeagueKey + '"]');
            if (currentMatchLeagueButton) {
                currentMatchLeagueButton.focus();
                return;
            }
        }
        if (activeLeagueKey !== null) {
            var leagueToRestore = activeLeagueKey;
            activeLeagueKey = null;
            render();
            var leagueButtonToRestore = element('leagueButtons').querySelector('.league-button[data-league-key="' + leagueToRestore + '"]');
            if (leagueButtonToRestore) { leagueButtonToRestore.focus(); }
            else { focusFirst(); }
            return;
        }
        showModal('Выйти из hockey.live?', 'Вы можете вернуться к расписанию или закрыть приложение.', true);
    }
    function move(key) {
        var scope = element('modal').className !== 'hidden' ? element('modal') : playing ? element('playerbar') : element('app');
        var buttons = [];
        var current = document.activeElement;
        if (!current || current.tagName !== 'BUTTON' || !scope.contains(current)) { focusFirst(); return; }

        var toolbar = element('toolbar');
        if (!playing && toolbar && toolbar.contains(current)) {
            var toolbarButtons = Array.prototype.filter.call(toolbar.querySelectorAll('button'), function (button) { return button.offsetWidth > 0 && button.offsetHeight > 0; });
            if (key === 37) {
                var toolbarIndex = toolbarButtons.indexOf(current);
                if (toolbarIndex > 0) {
                    toolbarButtons[toolbarIndex - 1].focus();
                    return;
                }
                var toolbarLeague = element('leagueButtons').querySelector('.league-button[data-league-key="' + (activeLeagueKey === null ? '' : activeLeagueKey) + '"]') || element('leagueButtons').querySelector('.league-button');
                if (toolbarLeague) { toolbarLeague.focus(); return; }
            }
            if (key === 40) {
                var toolbarDown = selectedGame ? element('sourceList').querySelector('.source') : element('list').querySelector('.match-card');
                if (toolbarDown) { toolbarDown.focus(); return; }
            }
            buttons = toolbarButtons;
        }

        // Keep directional navigation inside the active menu. The previous
        // global geometry search could jump from a league/source column to a
        // visually nearby card belonging to another league.
        if (!playing && current.classList && current.classList.contains('league-button')) {
            if (key === 39 && !selectedGame) {
                var leagueToolbarButton = element('toolbar').querySelector('button');
                if (leagueToolbarButton) { leagueToolbarButton.focus(); return; }
            }
            buttons = Array.prototype.filter.call(element('leagueButtons').querySelectorAll('.league-button'), function (button) { return button.offsetWidth > 0 && button.offsetHeight > 0; });
        } else if (!selectedGame && !playing && current.gameRef) {
            if (key === 38) {
                var scheduleList = element('list');
                var topMatch = scheduleList.querySelector('.match-card');
                if (current === topMatch) {
                    element('refresh').focus();
                    return;
                }
            }
            buttons = Array.prototype.filter.call(element('list').querySelectorAll('.match-card'), function (button) { return button.offsetWidth > 0 && button.offsetHeight > 0; });
        } else if (selectedGame && current.classList && current.classList.contains('source')) {
            if (key === 38 && current === element('sourceList').querySelector('.source')) {
                element('refresh').focus(); return;
            }
            buttons = Array.prototype.filter.call(element('sourceList').querySelectorAll('.source'), function (button) { return button.offsetWidth > 0 && button.offsetHeight > 0; });
        }

        if (selectedGame && key === 37 && current.classList && current.classList.contains('source')) {
            var selectedLeagueButton = element('leagueButtons').querySelector('.league-button[data-league-key="' + selectedGame.leagueKey + '"]');
            selectedLeagueButton = selectedLeagueButton || element('leagueButtons').querySelector('.league-button');
            if (selectedLeagueButton) { selectedLeagueButton.focus(); return; }
        }

        if (selectedGame && key === 39 && current.classList && current.classList.contains('league-button')) {
            var firstSource = element('sourceList').querySelector('.source');
            if (firstSource) { firstSource.focus(); return; }
        }

        if (!selectedGame && key === 39 && current.gameRef) {
            var currentSection = current.parentNode && current.parentNode.parentNode;
            var sameLeagueCards = currentSection && currentSection.querySelectorAll('.match-card');
            if (!sameLeagueCards || sameLeagueCards.length < 2) { return; }
            var currentBox = current.getBoundingClientRect();
            var rightCard = null;
            var rightScore = Infinity;
            Array.prototype.forEach.call(sameLeagueCards, function (candidateCard) {
                if (candidateCard === current) { return; }
                var candidateBox = candidateCard.getBoundingClientRect();
                var horizontalGap = candidateBox.left - currentBox.right;
                if (horizontalGap <= 2) { return; }
                var verticalGap = Math.abs((candidateBox.top + candidateBox.bottom - currentBox.top - currentBox.bottom) / 2);
                var score = horizontalGap + verticalGap * 3;
                if (score < rightScore) { rightScore = score; rightCard = candidateCard; }
            });
            if (rightCard) {
                rightCard.focus();
                lastMatchFocus = rightCard;
                return;
            }
            return;
        }

        if (key === 39 && current.classList && current.classList.contains('league-button')) {
            var selectedKey = current.getAttribute('data-league-key');
            var remembered = document.body.contains(lastMatchFocus) ? lastMatchFocus : null;
            if (remembered && selectedKey && remembered.parentNode.parentNode.getAttribute('data-league-key') !== selectedKey) {
                remembered = null;
            }
            if (!remembered && lastSelectedGame && (!selectedKey || String(lastSelectedGame.leagueKey) === String(selectedKey))) {
                var selectedSection = element('list').querySelector('.league-section[data-league-key="' + lastSelectedGame.leagueKey + '"]');
                remembered = selectedSection && Array.prototype.filter.call(selectedSection.querySelectorAll('.match-card'), function (card) { return card.gameRef === lastSelectedGame; })[0];
            }
            if (!remembered) {
                if (selectedKey) {
                    var matchingSection = element('list').querySelector('.league-section[data-league-key="' + selectedKey + '"]');
                    remembered = matchingSection && matchingSection.querySelector('.match-card');
                } else {
                    remembered = element('list').querySelector('.match-card');
                }
            }
            if (remembered) {
                remembered.focus();
                lastMatchFocus = remembered;
                element('list').scrollTop = Math.max(0, remembered.parentNode.parentNode.offsetTop - 8);
                return;
            }
            return;
        }
        if (!buttons.length) { buttons = Array.prototype.filter.call(scope.querySelectorAll('button'), function (button) { return button.offsetWidth > 0 && button.offsetHeight > 0; }); }
        var box = current.getBoundingClientRect();
        var best = null; var score = Infinity;
        buttons.forEach(function (button) {
            if (button === current) { return; }
            var candidate = button.getBoundingClientRect();
            var horizontal = (candidate.left + candidate.right - box.left - box.right) / 2;
            var vertical = (candidate.top + candidate.bottom - box.top - box.bottom) / 2;
            var main = key === 37 ? -horizontal : key === 39 ? horizontal : key === 38 ? -vertical : vertical;
            var cross = key === 37 || key === 39 ? Math.abs(vertical) : Math.abs(horizontal);
            if (main > 2 && main + cross * 3 < score) { score = main + cross * 3; best = button; }
        });
        if (best) {
            best.focus();
            if (best.gameRef) { lastMatchFocus = best; }
            if (best.parentNode.className === 'league-games') {
                var groupHeading = best.parentNode.parentNode.querySelector('h2');
                var firstCard = best.parentNode.querySelector('button');
                if (best.offsetTop === firstCard.offsetTop && groupHeading.getBoundingClientRect().top < element('list').getBoundingClientRect().top) {
                    element('list').scrollTop -= element('list').getBoundingClientRect().top - groupHeading.getBoundingClientRect().top + 8;
                }
            }
        }
    }
    element('refresh').onclick = function () {
        if (selectedGame) { returnToMatchList(false); }
        else { load(); }
    };
    function enterTestOnRapidFilterTap(now) {
        if (!HockeyData.developerModeAvailable || HockeyData.phoneSourceTrial) { return false; }
        var maxGap = HockeyData.isTelevision ? 1100 : 700;
        var maxSequence = HockeyData.isTelevision ? 4000 : 2600;
        if (!filterTapCount || now - lastFilterTapAt > maxGap || now - firstFilterTapAt > maxSequence) {
            filterTapCount = 0;
            firstFilterTapAt = now;
        }
        lastFilterTapAt = now;
        filterTapCount += 1;
        if (filterTapCount < 5) { return false; }
        filterTapCount = 0;
        return switchMobileTrial(true);
    }
    element('filter').onclick = function () {
        if (selectedGame) { return; }
        if (enterTestOnRapidFilterTap(Date.now())) { return; }
        sourcesOnly = !sourcesOnly; selectedGame = null; activeLeagueKey = null;
        element('list').scrollTop = 0; render();
        if (HockeyData.isTelevision) { element('filter').focus(); }
        else { focusFirst(); }
    };
    function updateRemoteDiagnostic() {
        element('modalText').textContent = 'Нажмите стрелку, затем один раз «Назад». Записи остаются только на экране.\n\n' +
            'Запуск из MSX: ' + (launchedFromMsxAndroid() ? 'да' : 'нет') + '; история: ' + (window.history ? window.history.length : 'нет') + '\n' +
            (remoteDiagnostic.length ? remoteDiagnostic.join(' | ') : 'Нет событий пульта');
    }
    function recordRemoteDiagnostic(label) {
        remoteDiagnostic.push(label);
        if (remoteDiagnostic.length > 8) { remoteDiagnostic.shift(); }
        updateRemoteDiagnostic();
    }
    element('help').onclick = function () {
        showModal('Контакты / Contact', 'Вопросы, ошибки, предложения и реклама:\nQuestions, bug reports, feedback and advertising:\n\nhockeylive.app@gmail.com');
        remoteDiagnosticOffered = HockeyData.isAndroidRemote || launchedFromMsxAndroid();
        if (remoteDiagnosticOffered) {
            element('exit').textContent = 'Проверка пульта';
            element('exit').className = '';
        }
    };
    element('dismiss').onclick = dismiss;
    element('exit').onclick = function () {
        if (remoteDiagnosticOffered) {
            remoteDiagnosticOffered = false;
            remoteDiagnostic = [];
            element('modalTitle').textContent = 'Диагностика пульта';
            element('exit').className = 'hidden';
            updateRemoteDiagnostic();
            element('dismiss').focus();
            return;
        }
        if (modalConfirmAction) {
            var action = modalConfirmAction;
            dismiss();
            action();
            return;
        }
        if (window.tizen) { tizen.application.getCurrentApplication().exit(); } else if (historyGuard) { historyGuard = false; history.go(-2); } else { dismiss(); } };
    element('hidePlayerMenu').onclick = function () { hidePlayerBar(true); };
    element('closePlayer').onclick = returnToSources;
    element('retryPlayer').onclick = function () { play(selectedSource); };
    element('togglePlayer').onclick = toggle;
    element('playerTouchGuard').onclick = function (event) {
        event.preventDefault();
        event.stopPropagation();
        playerMenuOpened = true;
        showPlayerBar(true);
        element('hidePlayerMenu').focus();
    };
    // Tizen delivers the hardware Back key at the application level even
    // when focus is inside a cross-origin iframe. Use it as the escape hatch
    // from the provider player back to the app's source list.
    if (window.tizen) {
        document.addEventListener('tizenhwkey', function (event) {
            if (event.keyName === 'back') {
                try { event.preventDefault(); } catch (error) {}
                back();
            }
        });
    }
    function launchedFromMsxAndroid() {
        return (HockeyData.isAndroid || HockeyData.isAndroidRemote) && /(?:^|[?&])from=msx(?:&|$)/.test(window.location.search || '');
    }
    function androidTvLayoutScale(width, height) {
        return width > height && height > 0 ? Math.min(1, width / 1920, height / 1080) : 1;
    }
    var androidTvScale = 1;
    function fitAndroidTvLayout() {
        var app = element('app');
        if (!HockeyData.isAndroidRemote || !app || !app.style || !window.innerWidth || !window.innerHeight) { return; }
        androidTvScale = androidTvLayoutScale(window.innerWidth, window.innerHeight);
        app.style.zoom = androidTvScale < 1 ? String(androidTvScale) : '';
        app.style.width = androidTvScale < 1 ? (window.innerWidth / androidTvScale) + 'px' : '';
        app.style.height = androidTvScale < 1 ? (window.innerHeight / androidTvScale) + 'px' : '';
    }
    window.addEventListener('resize', fitAndroidTvLayout);
    function androidScreenDepth() {
        return (selectedGame ? 1 : 0) + (playing ? 1 : 0) + (element('modal').className === 'hidden' ? 0 : 1);
    }
    function syncAndroidMsxHistory() {
        if (!androidHistoryReady || handlingAndroidPop || androidHistoryTarget !== null) { return; }
        var next = androidScreenDepth();
        try {
            if (next > androidHistoryDepth) {
                for (var depth = androidHistoryDepth + 1; depth <= next; depth += 1) {
                    window.history.pushState({hockeyLiveAndroid:depth}, '');
                }
                androidHistoryDepth = next;
            } else if (next < androidHistoryDepth) {
                androidHistoryTarget = next;
                window.history.go(next - androidHistoryDepth);
            }
        } catch (error) { androidHistoryTarget = null; }
    }
    function androidMsxRootBack() {
        var fromMsx = launchedFromMsxAndroid();
        return (HockeyData.isAndroidRemote || fromMsx) && androidScreenDepth() === 0 && (fromMsx || activeLeagueKey === null);
    }
    function setupAndroidMsxHistory() {
        if (!launchedFromMsxAndroid() || androidHistoryReady || !window.history || !window.history.pushState || !window.history.go) { return; }
        try {
            window.history.replaceState({hockeyLiveAndroid:0}, '');
            androidHistoryReady = true;
        } catch (error) { return; }
        window.addEventListener('popstate', function (event) {
            var target = event.state && event.state.hockeyLiveAndroid;
            if (remoteDiagnostic && typeof target === 'number') {
                recordRemoteDiagnostic('history ' + target);
                try { window.history.pushState({hockeyLiveAndroid:androidScreenDepth()}, ''); } catch (error) {}
                return;
            }
            if (typeof target !== 'number') { return; }
            androidHistoryDepth = target;
            androidHistoryTarget = null;
            handlingAndroidPop = true;
            try {
                while (androidScreenDepth() > target) {
                    if (element('modal').className !== 'hidden') { dismiss(); }
                    else if (playing) { returnToSources(); }
                    else if (selectedGame) { returnToMatchList(false); }
                    else { break; }
                }
                lastBackAt = Date.now();
            } finally { handlingAndroidPop = false; }
        });
        syncAndroidMsxHistory();
    }
    function recognizeAndroidRemoteKey(event, key) {
        if (key < 37 || key > 40 || event.isTrusted === false || androidTouchSeen || !HockeyData.promoteAndroidRemote ||
            !HockeyData.promoteAndroidRemote()) { return; }
        var classes = document.documentElement.classList;
        classes.remove('android-touch');
        classes.add('tv-ui');
        classes.add('android-tv');
        fitAndroidTvLayout();
        setupAndroidMsxHistory();
        // Refresh the sources for the new device profile without leaving or reloading the page.
        if (lastScheduleHtml !== null && !playing) {
            try {
                var refreshed = HockeyData.parseSchedule(lastScheduleHtml);
                for (var index = 0; index < Math.min(games.length, refreshed.length); index += 1) {
                    if (games[index].title === refreshed[index].title && games[index].time === refreshed[index].time) {
                        games[index].sources = refreshed[index].sources;
                    }
                }
            } catch (error) {}
        }
        setupMobileTrial();
    }
    document.addEventListener('touchstart', function () { androidTouchSeen = true; }, true);
    function exitAndroidMsxFromKey(event) {
        if (!launchedFromMsxAndroid()) { return; }
        event.preventDefault(); event.stopPropagation();
        if (androidTileExitPending || event.repeat) { return; }
        androidTileExitPending = true;
        var before = window.location.href;
        var menu = 'content:request:interaction:init@https://hockey-live.github.io/launcher/plugin.html';
        var tiles = 'https://msx.benzac.de/?start=' + encodeURIComponent(menu);
        if (window.history && typeof window.history.back === 'function' && window.history.length > 1) {
            setTimeout(function () {
                androidTileExitPending = false;
                if (window.location.href === before && !document.hidden) { window.location.replace(tiles); }
            }, 750);
            window.history.back();
        } else { window.location.replace(tiles); }
    }
    window.addEventListener('pageshow', function () { androidTileExitPending = false; });
    function isBackKey(event, key) {
        return key === 10009 || key === 461 || key === 27 || key === 8 || (key === 88 && launchedFromMsxAndroid() && HockeyData.isAndroidRemote) || event.key === 'BrowserBack' || event.key === 'GoBack' ||
            ((HockeyData.isAndroid || HockeyData.isAndroidRemote) && (key === 4 || key === 166 || /^(?:Back|Escape|NavigateBack)$/.test(event.key || '')));
    }
    function handleRemoteDiagnosticEvent(event, phase) {
        if (!remoteDiagnostic) { return false; }
        var code = event.keyCode || event.which || 0;
        var backLabel = /^(?:Back|Escape|BrowserBack|GoBack|NavigateBack)$/.test(event.key || '') ? '/' + event.key : '';
        recordRemoteDiagnostic(phase + ' ' + code + backLabel + (event.target === window ? ' (window)' : ''));
        if (code === 13) { return false; }
        event.preventDefault(); event.stopPropagation();
        return true;
    }
    function handleBackKeyDown(event) {
        if (HockeyData.isAndroidRemote || launchedFromMsxAndroid()) { lastAndroidBackDown = Date.now(); }
        if (androidMsxRootBack()) { exitAndroidMsxFromKey(event); return; }
        event.preventDefault(); event.stopPropagation();
        if (!event.repeat) { back(); }
    }
    window.addEventListener('keydown', function (event) {
        if (handleRemoteDiagnosticEvent(event, 'down')) { return; }
        if (launchedFromMsxAndroid() && event.target === window && isBackKey(event, event.keyCode || event.which)) { handleBackKeyDown(event); }
    }, true);
    document.addEventListener('keydown', function (event) {
        var key = event.keyCode || event.which;
        recognizeAndroidRemoteKey(event, key);
        if (isBackKey(event, key)) { handleBackKeyDown(event); return; }
        if (playerInput) { return; }
        if (playing && element('playerbar').className === 'dim' && (key === 13 || (key >= 37 && key <= 40))) {
            event.preventDefault();
            playerMenuOpened = true;
            showPlayerBar(true);
            element('hidePlayerMenu').focus();
            return;
        }
        if (playing && !youtubePlayer) { showPlayerBar(); }
        if (key >= 37 && key <= 40) { event.preventDefault(); move(key); }
        if (key === 13 && !event.repeat && document.activeElement && document.activeElement.tagName === 'BUTTON') { event.preventDefault(); document.activeElement.click(); }
        if (playing && (key === 10252 || key === 415 || key === 19)) { event.preventDefault(); toggle(key); }
    }, true);
    function handleAndroidBackKeyUp(event) {
        if ((!launchedFromMsxAndroid() && (!HockeyData.isAndroidRemote || !playing)) || !isBackKey(event, event.keyCode || event.which) ||
            Date.now() - lastAndroidBackDown < 800) { return; }
        if (androidMsxRootBack()) { exitAndroidMsxFromKey(event); return; }
        event.preventDefault(); event.stopPropagation();
        back();
    }
    document.addEventListener('keyup', handleAndroidBackKeyUp, true);
    window.addEventListener('keyup', function (event) {
        if (handleRemoteDiagnosticEvent(event, 'up')) { return; }
        if (event.target === window) { handleAndroidBackKeyUp(event); }
    }, true);
    // webOS may use history.back() instead of sending a key to the page.
    if (/webos|web0s|netcast/i.test(navigator.userAgent) && window.history && history.pushState) {
        try {
            if (!history.state || history.state.hockeyLive !== 'guard') {
                history.replaceState({hockeyLive:'base'}, '');
                history.pushState({hockeyLive:'guard'}, '');
            }
            historyGuard = true;
            window.addEventListener('popstate', function (event) {
                if (!historyGuard || !event.state || event.state.hockeyLive !== 'base') { return; }
                back();
                history.pushState({hockeyLive:'guard'}, '');
            });
        } catch (error) {}
    }
    // A provider can focus itself without a key press. Keep the remote on the app.
    window.addEventListener('blur', function () {
        setTimeout(keepPlaybackFocus, 0);
    });
    document.addEventListener('focusin', function (event) {
        if (event.target && event.target.gameRef) { lastMatchFocus = event.target; }
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden && playing) { stop(); } });
    window.addEventListener('unload', stop);
    if (window.tizen && tizen.tvinputdevice) {
        ['MediaPlayPause', 'MediaPlay', 'MediaPause'].forEach(function (key) { try { tizen.tvinputdevice.registerKey(key); } catch (error) {} });
    }
    function switchMobileTrial(enabled) {
        if (!HockeyData.developerModeAvailable || playing || !HockeyData.setPhoneSourceTrial) { return false; }
        var previousMode = HockeyData.phoneSourceTrial;
        HockeyData.setPhoneSourceTrial(enabled);
        if (lastScheduleHtml !== null) {
            try { games = HockeyData.parseSchedule(lastScheduleHtml); }
            catch (error) {
                HockeyData.setPhoneSourceTrial(previousMode);
                status(error.message);
                return true;
            }
        }
        sourcesOnly = true; selectedGame = null; playbackGame = null; activeLeagueKey = null;
        lastSelectedGame = null; lastMatchFocus = null; savedMatchLeagueKey = null; savedListScrollTop = 0; savedMatchPageTop = 0;
        element('list').scrollTop = 0;
        setupMobileTrial();
        render();
        element(enabled ? 'phoneTrial' : 'filter').focus();
        if (lastScheduleHtml === null) { load(); }
        return true;
    }
    function setupMobileTrial() {
        if (!HockeyData.developerModeAvailable) { return; }
        var button = element('phoneTrial');
        if (!button) { return; }
        button.className = HockeyData.phoneSourceTrial ? '' : 'hidden';
        element('filter').className = selectedGame || HockeyData.phoneSourceTrial ? 'hidden' : '';
        button.onclick = function () {
            if (!HockeyData.phoneSourceTrial || element('modal').className !== 'hidden') { return; }
            showModal('Выйти из режима разработчика?', 'Вернуться в нормальный режим?', false, function () { switchMobileTrial(false); });
        };
    }
    setupMobileTrial();
    setupAndroidMsxHistory();
    fitAndroidTvLayout();
    function clock() {
        var now = new Date();
        element('clock').textContent = ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
        refreshLiveWindow(now.getTime());
    }
    clock(); setInterval(clock, 30000);
    element('refresh').focus(); load();
}());
