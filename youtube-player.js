(function (root) {
    'use strict';
    function parse(url) {
        var anchor = document.createElement('a');
        anchor.href = url;
        if (!/^https?:$/.test(anchor.protocol) || !/^(?:www\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(anchor.hostname)) { return null; }
        var video = '';
        var channel = '';
        var parts = anchor.pathname.split('/');
        if (anchor.hostname === 'youtu.be') { video = parts[1]; }
        else if (parts[1] === 'embed' || parts[1] === 'live' || parts[1] === 'shorts') { video = parts[2]; }
        else if (parts[1] === 'channel') { channel = parts[2]; }
        var parameters = {};
        anchor.search.slice(1).split('&').forEach(function (pair) {
            var values = pair.split('=');
            try { parameters[values[0]] = decodeURIComponent(values.slice(1).join('=')); } catch (error) {}
        });
        if (anchor.pathname === '/watch') { video = parameters.v; }
        if (video === 'live_stream') { video = ''; channel = parameters.channel; }
        if (/^[A-Za-z0-9_-]{11}$/.test(video || '')) { return {video:video}; }
        if (/^UC[A-Za-z0-9_-]{22}$/.test(channel || '')) { return {channel:channel}; }
        return {invalid:true};
    }
    function connect(frame, target, onBack, navigateFrame, keepFocus, onPlaying) {
        if (target.invalid) { throw new Error('Не удалось определить видео YouTube.'); }
        var origin = 'https://www.youtube-nocookie.com';
        var session = Date.now().toString(36) + Math.random().toString(36).slice(2);
        var active = true;
        var automaticSound = true;
        var attempts = 0;
        var soundTimer;
        var state = -1;
        function send(message) {
            if (!active) { return; }
            message.id = session;
            message.channel = 'widget';
            frame.contentWindow.postMessage(JSON.stringify(message), origin);
        }
        function requestSound(play) {
            send({event:'command',func:'unMute',args:[]});
            send({event:'command',func:'setVolume',args:[100]});
            if (play) { send({event:'command',func:'playVideo',args:[]}); }
        }
        function stopAutomaticSound() {
            automaticSound = false;
            clearInterval(soundTimer);
        }
        function startSound() {
            if (!active || !automaticSound) { return; }
            // Register with the iframe so it sends readiness/volume events.
            send({event:'listening'});
            send({event:'command',func:'addEventListener',args:['onReady']});
            send({event:'command',func:'addEventListener',args:['onStateChange']});
            requestSound(state === -1 || state === 5);
        }
        function receive(event) {
            if (!active || event.source !== frame.contentWindow || event.origin !== origin || !event.data) { return; }
            var data = event.data;
            if (typeof data === 'string') { try { data = JSON.parse(data); } catch (error) { return; } }
            if (!data || typeof data !== 'object') { return; }
            if (data.event === 'onReady' && automaticSound) { requestSound(true); }
            if (data.event === 'onStateChange') {
                state = data.info;
                if (state === 1 && automaticSound) { requestSound(false); }
            }
            if ((data.event === 'infoDelivery' || data.event === 'initialDelivery') && data.info) {
                if (typeof data.info.playerState === 'number') { state = data.info.playerState; }
                // Initial volume can be unmuted before autoplay mutes the video.
                // Keep retrying through startup instead of trusting that snapshot.
                if (automaticSound && state === 1 && (data.info.muted === true || data.info.volume === 0)) { requestSound(false); }
            }
            if (state === 1 && onPlaying) { onPlaying(); onPlaying = null; }
        }
        window.addEventListener('message', receive);
        frame.onload = function () { startSound(); if (keepFocus) { keepFocus(); } };
        var query = target.video ? 'video_id=' + target.video : 'channel=' + target.channel;
        var embed = target.video ? target.video : 'live_stream';
        var pageOrigin = window.location && window.location.origin;
        if (/^https?:\/\//.test(pageOrigin || '')) { query += '&origin=' + encodeURIComponent(pageOrigin); }
        var url = 'https://www.youtube-nocookie.com/embed/' + embed + '?' + query + '&autoplay=1&playsinline=1&controls=1&rel=0&enablejsapi=1&mute=0';
        if (navigateFrame) { navigateFrame(frame, url); }
        else { frame.src = url; }
        soundTimer = setInterval(function () {
            if (++attempts > 40) { stopAutomaticSound(); return; }
            startSound();
        }, 500);
        startSound();
        return {
            sound:function () {
                requestSound(true);
            },
            toggle:function (command) {
                stopAutomaticSound();
                var pause = command === 19 || (command !== 415 && state === 1);
                send({event:'command',func:pause ? 'pauseVideo' : 'playVideo',args:[]});
            },
            destroy:function () { active = false; stopAutomaticSound(); frame.onload = null; window.removeEventListener('message',receive); }
        };
    }
    root.HockeyYouTube = {parse:parse,connect:connect};
}(window));
