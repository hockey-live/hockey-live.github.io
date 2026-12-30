/* MSX interaction plugin. The user's list is stored on the current device. */
(function () {
    'use strict';
    var KEY = 'hockey-live-launcher-v1';
    var HOME = 'https://hockey-live.github.io/launch.html';
    var ICON = 'https://hockey-live.github.io/launcher-icon.png';
    var ASSETS = 'https://hockey-live.github.io/launcher/';
    var entries = [], input = '', mode = 'home', error = '', secure = true;
    var pending = null;
    function cancelRequest() {
        var xhr = pending;
        pending = null;
        if (xhr) { xhr.abort(); }
    }
    function entryKey(action) {
        return String(action || '').replace(/^link:replace:/, 'link:').replace(/^(link:https?:\/\/[^/]+)\/$/i, '$1');
    }
    function request(id) { return 'content:request:interaction:' + id + '@' + ASSETS + 'plugin.html'; }
    function forkEntry(url) {
        if (!/^https?:\/\/browser\.appinfo\.su(?:\/|$)/i.test(url)) return null;
        return {name:'ForkPlayer Beta',action:'link:' + url,image:ASSETS + 'forkplayer.svg?v=2'};
    }
    function load() {
        try { var saved = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(saved)) entries = saved; } catch (e) { error = 'Не удалось прочитать список приложений.'; }
        entries = entries.map(function (entry) {
            if (entry.action === 'link:https://hockey-live.github.io/index.html?khl-test=matchora') delete entry.image;
            var fork = forkEntry(String(entry.action || '').replace(/^link:(?:replace:)?/, ''));
            if (fork) { entry.name=fork.name; entry.image=fork.image; }
            return entry;
        });
    }
    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(entries)); return true; }
        catch (e) { error = 'Не удалось сохранить список на устройстве.'; return false; }
    }
    function item(x, y, w, h, label, action, data) {
        return {type:'button', layout:[x,y,w,h].join(','), color:'msx-glass', label:label, action:action, data:data};
    }
    function home() {
        var defaults = [
            {name:'hockey.live', action:/Android/i.test((window.navigator || {}).userAgent || '') ? 'link:' + HOME + '?from=msx' : 'link:replace:' + HOME, image:ICON},
            forkEntry('http://browser.appinfo.su/'),
            {name:'Lampa MX', action:'link:http://lampa.mx/'}
        ];
        var pages = [], all = defaults.concat(entries.filter(function (entry) {
            return !/^link:(?:replace:)?https?:\/\/(?:browser\.appinfo\.su|lampa\.mx)\/?$/i.test(entry.action);
        })), i, p, j, e, tile;
        all.push({name:'Добавить',action:request('keyboard'),utility:'add'});
        if (entries.length) all.push({name:'Управление',action:request('manage'),utility:'manage'});
        for (i = 0; i < all.length; i += 8) {
            p = {items:[]};
            for (j = i; j < Math.min(i + 8, all.length); j++) {
                    e = all[j];
                    tile = item((j-i)%4*3, Math.floor((j-i)/4)*3, 3, 3, '', e.action, null);
                    tile.type='default'; tile.color='#16263c'; tile.round=true;
                    tile.image=e.image || ASSETS + (e.utility || (/^(?:lampa(?:\.mx)?$)/i.test(e.name) || /^link:(?:replace:)?http:\/\/lampa\.mx(?:\/|$)/i.test(e.action) ? 'lampa' : 'site')) + '.svg';
                    if (!e.image && /\/lampa\.svg$/.test(tile.image)) tile.image+='?v=2';
                    tile.imageFiller='fit'; tile.imageOverlay=0;
                    if (!e.image) { tile.title=e.utility ? e.name : (/^lampa(?:\.mx)?$/i.test(e.name) ? 'Lampa' : e.name); tile.alignment='center'; tile.truncation='title'; }
                    p.items.push(tile);
            }
            pages.push(p);
        }
        return {type:'pages',cache:false,headline:'Мои приложения',pages:pages};
    }
    function manage() {
        var pages=[], i, j, p;
        for(i=0;i<entries.length;i+=5){
            p={items:[]};
            for(j=i;j<Math.min(i+5,entries.length);j++){
                var row=item(0,j-i,12,1,entries[j].name,request('remove-'+j),null);
                row.type='control';row.extensionLabel='Удалить';row.separation=0.75;
                p.items.push(row);
            }
            p.items.push(item(0,5,12,1,'Назад к приложениям',request('init'),null));pages.push(p);
        }
        if(!pages.length) pages.push({items:[item(0,0,12,1,'Назад к приложениям',request('init'),null)]});
        return {type:'pages',cache:false,headline:'Управление приложениями',pages:pages};
    }
    function confirmRemove(index) {
        if(index<0 || index>=entries.length) return manage();
        return {type:'pages',cache:false,headline:'Удалить «'+entries[index].name+'» из меню?',pages:[{items:[
            item(0,2,6,1,'Отмена',request('manage'),null),
            item(6,2,6,1,'Удалить','interaction:commit',{op:'remove',index:index})
        ]}]};
    }
    function keyboard() {
        var chars='1234567890qwertyuiopasdfghjkl.zxcvbnm-:/', items=[], i;
        for (i=0;i<chars.length;i++) {
            var button=item(1+i%10,Math.floor(i/10),1,1,chars.charAt(i),'interaction:commit',{op:'char',value:chars.charAt(i)});
            if (/^[a-z0-9]$/.test(chars.charAt(i))) button.key=chars.charAt(i);
            else if (chars.charAt(i)==='.') button.key='period|decimal';
            else if (chars.charAt(i)==='-') button.key='dash|subtract';
            else if (chars.charAt(i)==='/') button.key='slash|divide';
            items.push(button);
        }
        items.push(item(0,4,3,1,secure ? '🔒 HTTPS' : '🔓 HTTP','interaction:commit',{op:'secure'}));
        var erase=item(3,4,3,1,'Стереть','interaction:commit',{op:'backspace'}); erase.key='delete'; items.push(erase);
        items.push(item(6,4,3,1,'Отмена','interaction:commit',{op:'cancel'}));
        items.push(item(9,4,3,1,'Добавить','interaction:commit',{op:'submit'}));
        return {type:'pages',cache:false,headline: error || ('Адрес: ' + (input || 'введите домен')),pages:[{items:items}]};
    }
    function refresh() { TVXInteractionPlugin.executeAction('reload:content'); }
    function storeEntry(entry) {
        var key = entryKey(entry.action);
        if (key === request('init') || key === 'link:' + HOME || key === 'link:' + HOME + '?from=msx' ||
            /^link:https?:\/\/(?:browser\.appinfo\.su|lampa\.mx)$/i.test(key) ||
            entries.some(function (item) { return entryKey(item.action) === key; })) {
            error='Это приложение уже есть в меню.'; refresh(); return;
        }
        entries.push(entry);
        if (!save()) { entries.pop(); refresh(); return; }
        input=''; error=''; mode='home';
        TVXInteractionPlugin.executeAction(request('init'));
    }
    function addTnvTrial() {
        // Public HLS linked by the broadcaster on https://tnv.ru/online/?ID=3609.
        storeEntry({name:'ТНВ · тест',action:'video:https://user91229.clients-cdnnow.ru/hls/user91229_1.m3u8'});
    }
    function add() {
        if (pending) { return; }
        var domain = input.trim().toLowerCase();
        if (domain === 'tnv') { addTnvTrial(); return; }
        if (domain === 'khl') {
            storeEntry({name:'KHL test',action:'link:https://hockey-live.github.io/index.html?khl-test=matchora'}); return;
        }
        if (!/^(?:https?:\/\/)?[a-z0-9.-]+(?::[0-9]+)?(?:\/[a-z0-9._\/-]*)?$/.test(domain)) { error='Введите корректный адрес'; refresh(); return; }
        var url = /^https?:\/\//.test(domain) ? domain : (secure ? 'https://' : 'http://') + domain;
        var fork = forkEntry(url);
        if (fork) {
            if (!/^https?:\/\//.test(domain)) fork.action='link:http://' + domain;
            storeEntry(fork);
            return;
        }
        if (/^http:\/\//.test(url)) {
            storeEntry({name:domain.replace(/^http:\/\//,'').split('/')[0],action:'link:' + url});
            return;
        }
        url = url.replace(/\/$/,'') + '/msx/start.json';
        error='Загрузка приложения…'; refresh();
        var xhr = new XMLHttpRequest(); xhr.open('GET',url,true); xhr.timeout=15000;
        pending=xhr;
        xhr.onload=function () {
            if (pending !== xhr) { return; }
            pending=null;
            var start, entry;
            try {
                if (xhr.status < 200 || xhr.status >= 300) throw new Error('HTTP '+xhr.status);
                start=JSON.parse(xhr.responseText);
                var action = start && start.action || start && start.parameter;
                if (typeof action !== 'string' || !/^(menu|content|link):/.test(action)) throw new Error('Неподдерживаемый плейлист');
                entry={name:String(start.name || domain).slice(0,60),action:action};
                if (start.launcher && typeof start.launcher.image === 'string' && /^https:\/\//.test(start.launcher.image)) entry.image=start.launcher.image;
                storeEntry(entry);
            } catch (e) { error='Не удалось добавить: '+e.message; refresh(); }
        };
        xhr.onerror=xhr.ontimeout=function(){
            if (pending !== xhr) { return; }
            pending=null; error='Не удалось загрузить. Проверьте адрес и протокол.'; refresh();
        };
        try { xhr.send(); } catch (e) { xhr.onerror(); }
    }
    function Handler() {
        this.init=function(){load();};
        this.ready=function(){};
        this.handleEvent=function(){};
        this.handleRequest=function(id,data,cb){
            if (id === 'init') { cancelRequest(); }
            if(id==='keyboard'){mode='input';cb(keyboard());}
            else if(id==='manage') cb(manage());
            else if(/^remove-\d+$/.test(id)) cb(confirmRemove(Number(id.slice(7))));
            else cb(id==='init' ? home() : null);
        };
        this.handleData=function(message){
            var d=message && message.data || {};
            if (d.op !== 'submit') { cancelRequest(); }
            if(d.op==='add'){mode='input';error='';}
            else if(d.op==='char'){if(input.length<180)input+=d.value;error='';}
            else if(d.op==='backspace'){input=input.slice(0,-1);error='';}
            else if(d.op==='secure'){secure=!secure;error='';}
            else if(d.op==='cancel'){mode='home';input='';error='';TVXInteractionPlugin.executeAction(request('init'));return;}
            else if(d.op==='remove' && d.index>=0 && d.index<entries.length){var removed=entries.splice(d.index,1);if(!save())entries.splice(d.index,0,removed[0]);TVXInteractionPlugin.executeAction(request('manage'));return;}
            else if(d.op==='submit'){add();return;}
            refresh();
        };
    }
    TVXPluginTools.onReady(function(){TVXInteractionPlugin.setupHandler(new Handler());TVXInteractionPlugin.init();});
}());
